import { z } from "zod";

/**
 * Single entry point for every AI call in the app (server-side only).
 *
 * Several API keys can be configured, for Groq and Gemini. A request tries them in order and, when a key
 * fails (bad key, quota or rate limit, outage), moves on to the next key or provider automatically.
 *
 * Where keys come from, in this order:
 *   1. The `ai_api_keys` database table (read with the server-only service role; never reaches the browser).
 *   2. Server environment variables: GROQ_API_KEYS / GEMINI_API_KEYS (comma or newline separated lists),
 *      or the single GROQ_API_KEY / GEMINI_API_KEY.
 * AI_PROVIDER=groq|gemini, if set, moves that provider's keys to the front. Never put keys in the repository.
 *
 * Models, per job (extract / explain / insights), in this order: the key row's own model_extract /
 * model_explain / model_insights columns (optional, changeable without a redeploy), then the
 * GEMINI_MODEL_* / GROQ_MODEL_* environment variables, then DEFAULT_MODELS below.
 */
export type AiProvider = "gemini" | "groq";
export type AiRole = "extract" | "explain" | "insights";
export type AiErrorCode = "not_configured" | "unsupported_pdf" | "rate_limited" | "auth" | "model_unavailable" | "bad_response" | "http";

export class AiError extends Error {
  constructor(public code: AiErrorCode, message: string, public status: number | null = null) {
    super(message);
    this.name = "AiError";
  }
}

type Candidate = { provider: AiProvider; key: string; label: string; models?: Partial<Record<AiRole, string>> | undefined };
const ROLES: AiRole[] = ["extract", "explain", "insights"];

// Model IDs change over time: confirm them in the provider console and override with GROQ_MODEL_EXTRACT etc.
const DEFAULT_MODELS: Record<AiProvider, Record<AiRole, string>> = {
  // "-latest" aliases follow Google's current Flash models, so they don't break when a version is retired.
  gemini: { extract: "gemini-flash-latest", explain: "gemini-flash-lite-latest", insights: "gemini-flash-latest" },
  groq: { extract: "openai/gpt-oss-120b", explain: "openai/gpt-oss-20b", insights: "openai/gpt-oss-120b" },
};
const PROVIDERS: AiProvider[] = ["groq", "gemini"];

const env = (name: string) => (typeof process !== "undefined" ? process.env[name]?.trim() || undefined : undefined);
const splitKeys = (v: string | undefined) => (v ?? "").split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);

/** The model for a job: the key's own setting, then the environment, then the built-in default. */
export const modelFor = (role: AiRole, provider: AiProvider, candidate?: Pick<Candidate, "models">) =>
  candidate?.models?.[role] ?? env(`${provider.toUpperCase()}_MODEL_${role.toUpperCase()}`) ?? DEFAULT_MODELS[provider][role];

// ---- key sources ----

function envCandidates(): Candidate[] {
  return PROVIDERS.flatMap(provider => {
    const up = provider.toUpperCase();
    const keys = [...new Set([...splitKeys(env(`${up}_API_KEYS`)), ...splitKeys(env(`${up}_API_KEY`))])];
    return keys.map((key, i) => ({ provider, key, label: `${provider} env #${i + 1}` }));
  });
}

type KeyRow = { provider: string; label: string | null; api_key: string; enabled: boolean | null } & Partial<Record<`model_${AiRole}`, string | null>>;
type KeyTable = { from(t: string): { select(c: string): { eq(c: string, v: boolean): { order(c: string, o: { ascending: boolean }): PromiseLike<{ data: KeyRow[] | null; error: unknown }> } } } };
const DB_TTL_MS = 60_000;
let dbCache: { at: number; rows: Candidate[] } | null = null;

/** Keys stored in the `ai_api_keys` table. A missing table or failed read just means "no database keys". */
async function dbCandidates(): Promise<Candidate[]> {
  if (dbCache && Date.now() - dbCache.at < DB_TTL_MS) return dbCache.rows;
  let rows: Candidate[] = [];
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as unknown as KeyTable).from("ai_api_keys").select("*").eq("enabled", true).order("priority", { ascending: true });
    if (error) throw error;
    rows = (data ?? []).filter(r => (r.provider === "groq" || r.provider === "gemini") && r.api_key.trim())
      .map((r, i) => {
        // model_* columns are optional: missing or empty means "use the default".
        const models = Object.fromEntries(ROLES.flatMap(role => { const m = r[`model_${role}`]; return typeof m === "string" && m.trim() ? [[role, m.trim()]] : []; })) as Partial<Record<AiRole, string>>;
        return { provider: r.provider as AiProvider, key: r.api_key.trim(), label: `${r.provider} db ${r.label?.trim() || `#${i + 1}`}`, models };
      });
  } catch {
    console.warn("[ai] could not read ai_api_keys; using environment keys only");
  }
  dbCache = { at: Date.now(), rows };
  return rows;
}

async function loadCandidates(): Promise<Candidate[]> {
  const preferred = env("AI_PROVIDER")?.toLowerCase();
  if (preferred && preferred !== "groq" && preferred !== "gemini") throw new AiError("not_configured", `AI_PROVIDER must be "gemini" or "groq", not "${preferred}".`);
  const seen = new Set<string>();
  const all = [...(await dbCandidates()), ...envCandidates()].filter(c => { const id = `${c.provider}:${c.key}`; if (seen.has(id)) return false; seen.add(id); return true; });
  return preferred ? [...all.filter(c => c.provider === preferred), ...all.filter(c => c.provider !== preferred)] : all;
}

/** Groq's chat API is text-only, so reading pages without a text layer (scans) needs at least one Gemini key. */
export async function aiSupportsPdf() { return (await loadCandidates()).some(c => c.provider === "gemini"); }

// ---- key health (per server instance) ----

/** Health is tracked per key and model: a key may work with one model and not another. */
const idOf = (c: Candidate, role: AiRole) => `${c.provider}:${c.key}:${modelFor(role, c.provider, c)}`;
const cooldownUntil = new Map<string, number>();
const strikes = new Map<string, number>();
let rotation = 0;

/** Test helper: forget cached keys and key health. */
export function resetAiState() { dbCache = null; cooldownUntil.clear(); strikes.clear(); rotation = 0; }

export const LONG_COOLDOWN_MS = 60 * 60_000;
function markOk(c: Candidate, role: AiRole) { strikes.delete(idOf(c, role)); cooldownUntil.delete(idOf(c, role)); }
/** How long a key + model sits out after a failure, so a broken key stops being tried first. */
export function cooldownFor(e: AiError, strike: number): number {
  if (e.code === "auth" || e.code === "model_unavailable") return LONG_COOLDOWN_MS;
  if (e.code === "rate_limited") return Math.min(60_000 * 2 ** (strike - 1), 15 * 60_000);
  if (e.code === "http") return Math.min(30_000 * 2 ** (strike - 1), 5 * 60_000);
  return 0;
}
function markFailed(c: Candidate, role: AiRole, e: AiError) {
  const id = idOf(c, role);
  const n = (strikes.get(id) ?? 0) + 1;
  strikes.set(id, n);
  const ms = cooldownFor(e, n);
  if (ms) cooldownUntil.set(id, Date.now() + ms);
}
const cooling = (c: Candidate, role: AiRole) => (cooldownUntil.get(idOf(c, role)) ?? 0) > Date.now();

/** Healthy keys first (rotating within the leading provider to spread quota), keys cooling down last. */
function plan(usable: Candidate[], role: AiRole, turn: number): Candidate[] {
  const healthy = usable.filter(c => !cooling(c, role));
  const resting = usable.filter(c => cooling(c, role)).sort((a, b) => (cooldownUntil.get(idOf(a, role)) ?? 0) - (cooldownUntil.get(idOf(b, role)) ?? 0));
  const lead = healthy[0]?.provider;
  const group = healthy.filter(c => c.provider === lead);
  const k = group.length ? turn % group.length : 0;
  return [...group.slice(k), ...group.slice(0, k), ...healthy.filter(c => c.provider !== lead), ...resting];
}

function pickError(errors: AiError[]): AiError {
  if (errors.every(e => e.code === "auth")) return errors[0]!;
  return errors.find(e => e.code === "rate_limited") ?? errors[errors.length - 1]!;
}

// ---- one request to one key ----

export type GenerateJsonOptions<T> = {
  role: AiRole;
  instructions: string;
  /** The user message: JSON or text the model should work from. Treated as untrusted data by the prompts. */
  text: string;
  /** Optional raw base64 of a PDF (Gemini only). */
  pdfBase64?: string | undefined;
  schema: z.ZodType<T>;
  schemaName: string;
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const REQUEST_TIMEOUT_MS = 90_000;

function jsonSchemaFor(schema: z.ZodType) {
  const { $schema: _omit, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

/** Models sometimes wrap JSON in a code fence even when told not to. */
export function parseModelJson(raw: string): unknown {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(trimmed);
}

async function post(url: string, headers: Record<string, string>, body: unknown, maxAttempts: number) {
  for (let attempt = 1; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
      if (attempt >= maxAttempts) throw new AiError("http", `AI request failed: ${error instanceof Error ? error.name : "network error"}`);
      await sleep(1000 * attempt);
      continue;
    }
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < maxAttempts) {
      const wait = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(wait) && res.headers.has("retry-after") ? Math.min(wait, 10) * 1000 : 1500 * attempt);
      continue;
    }
    return res;
  }
}

async function errorFrom(res: Response): Promise<AiError> {
  let detail = "";
  try { const j = await res.clone().json() as { error?: { message?: string } | string }; detail = typeof j.error === "string" ? j.error : j.error?.message ?? ""; } catch { /* ignore */ }
  const short = detail.slice(0, 200);
  if (res.status === 429) return new AiError("rate_limited", `AI provider rate limit reached. ${short}`.trim(), 429);
  if (res.status === 401 || res.status === 403) return new AiError("auth", `AI provider rejected the API key (HTTP ${res.status}).`, res.status);
  if (res.status === 404) return new AiError("model_unavailable", `Model not found or not available for this key (HTTP 404). ${short}`.trim(), 404);
  return new AiError("http", `AI provider error (HTTP ${res.status}). ${short}`.trim(), res.status);
}

const withSchemaInPrompt = (instructions: string, jsonSchema: unknown) =>
  `${instructions}\n\nReturn ONLY a JSON object (no markdown) that matches this JSON Schema:\n${JSON.stringify(jsonSchema)}`;

function callGemini<T>(c: Candidate, o: GenerateJsonOptions<T>, useSchema: boolean, attempts: number) {
  const jsonSchema = jsonSchemaFor(o.schema);
  const parts: unknown[] = [{ text: o.text }];
  if (o.pdfBase64) parts.push({ inlineData: { mimeType: "application/pdf", data: o.pdfBase64 } });
  return post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelFor(o.role, "gemini", c))}:generateContent`, { "x-goog-api-key": c.key }, {
    systemInstruction: { parts: [{ text: useSchema ? o.instructions : withSchemaInPrompt(o.instructions, jsonSchema) }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", ...(useSchema ? { responseJsonSchema: jsonSchema } : {}) },
  }, attempts);
}

function callGroq<T>(c: Candidate, o: GenerateJsonOptions<T>, useSchema: boolean, attempts: number) {
  const jsonSchema = jsonSchemaFor(o.schema);
  return post("https://api.groq.com/openai/v1/chat/completions", { authorization: `Bearer ${c.key}` }, {
    model: modelFor(o.role, "groq", c),
    temperature: 0,
    messages: [
      { role: "system", content: useSchema ? o.instructions : withSchemaInPrompt(o.instructions, jsonSchema) },
      { role: "user", content: o.text },
    ],
    // strict:false works on every model that supports json_schema; zod below is the real check.
    response_format: useSchema ? { type: "json_schema", json_schema: { name: o.schemaName, strict: false, schema: jsonSchema } } : { type: "json_object" },
  }, attempts);
}

function textFromResponse(provider: AiProvider, data: unknown): string {
  if (provider === "gemini") {
    const d = data as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
    const text = d.candidates?.[0]?.content?.parts?.map(p => p.text ?? "").join("") ?? "";
    if (!text) throw new AiError("bad_response", `AI returned no text${d.candidates?.[0]?.finishReason ? ` (${d.candidates[0].finishReason})` : ""}.`);
    return text;
  }
  const d = data as { choices?: { message?: { content?: string | null } }[] };
  const text = d.choices?.[0]?.message?.content ?? "";
  if (!text) throw new AiError("bad_response", "AI returned no text.");
  return text;
}

async function runOne<T>(c: Candidate, o: GenerateJsonOptions<T>, attempts: number): Promise<T> {
  const call = c.provider === "gemini" ? callGemini : callGroq;
  let res = await call(c, o, true, attempts);
  // Some models reject schema-constrained output: retry once in plain JSON mode with the schema in the prompt.
  if (res.status === 400) res = await call(c, o, false, attempts);
  if (!res.ok) throw await errorFrom(res);
  const text = textFromResponse(c.provider, await res.json());
  let parsed: unknown;
  try { parsed = parseModelJson(text); } catch { throw new AiError("bad_response", "AI returned text that is not valid JSON."); }
  const checked = o.schema.safeParse(parsed);
  if (!checked.success) throw new AiError("bad_response", "AI output did not match the expected shape.");
  return checked.data;
}

/** Calls the configured keys in order, failing over to the next on error, and returns zod-validated output. */
export async function generateJson<T>(o: GenerateJsonOptions<T>): Promise<T> {
  const all = await loadCandidates();
  if (all.length === 0) throw new AiError("not_configured", "No AI key found. Add one to the ai_api_keys table or set GROQ_API_KEY(S) / GEMINI_API_KEY(S) as a server secret.");
  const usable = all.filter(c => !o.pdfBase64 || c.provider === "gemini");
  if (usable.length === 0) throw new AiError("unsupported_pdf", "Reading PDF pages without a text layer needs a Gemini key.");
  const turn = rotation++;
  const tried = new Set<Candidate>();
  const errors: AiError[] = [];
  while (tried.size < usable.length) {
    // Re-plan before every attempt so a key another request (e.g. a parallel page) just found broken is skipped.
    const c = plan(usable.filter(x => !tried.has(x)), o.role, turn)[0]!;
    tried.add(c);
    const last = tried.size === usable.length;
    try {
      // Fail over at once while other keys remain; only the last key is worth retrying a rate limit on.
      const out = await runOne(c, o, last ? 3 : 1);
      markOk(c, o.role);
      return out;
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      errors.push(error);
      markFailed(c, o.role, error);
      // Provider messages never contain the key; cut them short anyway.
      console.warn("[ai] key failed", { key: c.label, model: modelFor(o.role, c.provider, c), code: error.code, status: error.status, reason: error.message.slice(0, 120), next: !last });
    }
  }
  throw pickError(errors);
}

/** User-facing wording for a failed request. Never includes provider details. */
export function aiErrorMessage(error: AiError): string {
  switch (error.code) {
    case "not_configured": return "AI analysis isn't set up on the server yet. Your PDF is saved; add an API key and try again.";
    case "unsupported_pdf": return "This PDF is a scan with no readable text, and none of the configured AI keys can read scans. Your PDF is saved.";
    case "rate_limited": return "The free AI quota is used up on every configured key for now. Your PDF is saved; try again in a few minutes.";
    case "auth": return "The AI provider rejected the server's API keys. Your PDF is saved; check the keys and try again.";
    case "model_unavailable": return "The analysis service is currently unavailable. Your PDF is saved; try again later.";
    default: return "The analysis service is currently unavailable. Your PDF is saved; try again later.";
  }
}
