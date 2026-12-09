import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { aiErrorMessage, AiError, aiSupportsPdf, generateJson, modelFor, parseModelJson, resetAiState } from "@/lib/ai.server";

// The key table, as the server-only Supabase client would return it.
let dbResult: { data: unknown[] | null; error: unknown } = { data: [], error: null };
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ order: () => Promise.resolve(dbResult) }) }) }) },
}));

const schema = z.object({ ok: z.boolean(), note: z.string().nullable() });
const opts = { role: "explain" as const, instructions: "Be brief.", text: "{\"x\":1}", schema, schemaName: "demo" };
const KEYS = ["AI_PROVIDER", "GROQ_API_KEY", "GROQ_API_KEYS", "GEMINI_API_KEY", "GEMINI_API_KEYS", "GROQ_MODEL_EXPLAIN"];
const geminiBody = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] });
const groqBody = (text: string) => ({ choices: [{ message: { content: text } }] });
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const GOOD = '{"ok":true,"note":null}';
const bearerOf = (call: unknown[]) => String(((call[1] as RequestInit).headers as Record<string, string>)["authorization"]);
const urlOf = (call: unknown[]) => String(call[0]);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { KEYS.forEach(k => delete process.env[k]); dbResult = { data: [], error: null }; resetAiState(); fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock); vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); KEYS.forEach(k => delete process.env[k]); });

describe("key sources", () => {
  it("fails clearly when no key exists anywhere", async () => { await expect(generateJson(opts)).rejects.toMatchObject({ code: "not_configured" }); });
  it("rejects an invalid AI_PROVIDER", async () => { process.env["AI_PROVIDER"] = "openai"; process.env["GROQ_API_KEY"] = "q"; await expect(generateJson(opts)).rejects.toMatchObject({ code: "not_configured" }); });
  it("reads comma/newline separated key lists and the single-key variable", async () => {
    process.env["GROQ_API_KEYS"] = "a1, a2\na3"; process.env["GROQ_API_KEY"] = "a4";
    fetchMock.mockImplementation(async () => reply({ error: {} }, 401));
    await generateJson(opts).catch(() => {});
    expect(fetchMock.mock.calls.map(bearerOf)).toEqual(["Bearer a1", "Bearer a2", "Bearer a3", "Bearer a4"]);
  });
  it("uses keys from the database table first, then environment keys, ignoring disabled/invalid rows", async () => {
    dbResult = { data: [{ provider: "groq", label: "main", api_key: " db-key ", enabled: true }, { provider: "other", label: "x", api_key: "bad", enabled: true }, { provider: "groq", label: "blank", api_key: "  ", enabled: true }], error: null };
    process.env["GROQ_API_KEY"] = "env-key";
    fetchMock.mockImplementation(async () => reply({ error: {} }, 401));
    await generateJson(opts).catch(() => {});
    expect(fetchMock.mock.calls.map(bearerOf)).toEqual(["Bearer db-key", "Bearer env-key"]);
  });
  it("falls back to environment keys when the table is missing", async () => {
    dbResult = { data: null, error: { message: "relation does not exist" } };
    process.env["GROQ_API_KEY"] = "env-key"; fetchMock.mockResolvedValueOnce(reply(groqBody(GOOD)));
    expect(await generateJson(opts)).toEqual({ ok: true, note: null });
  });
  it("AI_PROVIDER moves that provider's keys to the front; models can be overridden per provider", async () => {
    process.env["GROQ_API_KEY"] = "q"; process.env["GEMINI_API_KEY"] = "g"; process.env["AI_PROVIDER"] = "gemini";
    fetchMock.mockResolvedValueOnce(reply(geminiBody(GOOD)));
    await generateJson(opts);
    expect(urlOf(fetchMock.mock.calls[0]!)).toContain("generativelanguage.googleapis.com");
    process.env["GROQ_MODEL_EXPLAIN"] = "my-model"; expect(modelFor("explain", "groq")).toBe("my-model");
  });
  it("only a Gemini key can read scanned pages", async () => {
    process.env["GROQ_API_KEY"] = "q"; expect(await aiSupportsPdf()).toBe(false);
    resetAiState(); process.env["GEMINI_API_KEY"] = "g"; expect(await aiSupportsPdf()).toBe(true);
  });
});

describe("automatic failover", () => {
  it("moves to the next key when one is rejected, and remembers the bad key", async () => {
    process.env["GROQ_API_KEYS"] = "bad,good";
    fetchMock.mockImplementation(async (_u: unknown, init: RequestInit) => ((init.headers as Record<string, string>)["authorization"] === "Bearer bad" ? reply({ error: { message: "invalid" } }, 401) : reply(groqBody(GOOD))));
    expect(await generateJson(opts)).toEqual({ ok: true, note: null });
    expect(fetchMock.mock.calls.map(bearerOf)).toEqual(["Bearer bad", "Bearer good"]);
    fetchMock.mockClear();
    await generateJson(opts); await generateJson(opts);
    expect(fetchMock.mock.calls.map(bearerOf)).toEqual(["Bearer good", "Bearer good"]);
  });
  it("fails over on a rate limit immediately instead of waiting, even across providers", async () => {
    process.env["GROQ_API_KEY"] = "q"; process.env["GEMINI_API_KEY"] = "g";
    fetchMock.mockImplementation(async (url: string) => (String(url).includes("groq.com") ? reply({ error: { message: "quota" } }, 429, { "retry-after": "30" }) : reply(geminiBody(GOOD))));
    const started = Date.now();
    expect(await generateJson(opts)).toEqual({ ok: true, note: null });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("fails over on server errors and on output that does not match the schema", async () => {
    process.env["GROQ_API_KEYS"] = "a,b,c";
    fetchMock.mockResolvedValueOnce(reply({}, 503)).mockResolvedValueOnce(reply(groqBody('{"ok":"yes"}'))).mockResolvedValueOnce(reply(groqBody(GOOD)));
    expect(await generateJson(opts)).toEqual({ ok: true, note: null });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it("spreads load by rotating through healthy keys", async () => {
    process.env["GROQ_API_KEYS"] = "a,b"; fetchMock.mockImplementation(async () => reply(groqBody(GOOD)));
    for (let i = 0; i < 4; i++) await generateJson(opts);
    expect(fetchMock.mock.calls.map(bearerOf)).toEqual(["Bearer a", "Bearer b", "Bearer a", "Bearer b"]);
  });
  it("retries a rate limit only on the last remaining key", async () => {
    process.env["GROQ_API_KEY"] = "only";
    fetchMock.mockResolvedValueOnce(reply({ error: {} }, 429, { "retry-after": "0" })).mockResolvedValueOnce(reply(groqBody(GOOD)));
    expect(await generateJson(opts)).toEqual({ ok: true, note: null });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("reports rate limiting (not a generic error) when every key is out of quota, without provider text", async () => {
    process.env["GROQ_API_KEYS"] = "a,b"; process.env["GEMINI_API_KEY"] = "g";
    fetchMock.mockImplementation(async () => reply({ error: { message: "quota detail" } }, 429, { "retry-after": "0" }));
    const err = await generateJson(opts).catch(e => e as AiError);
    expect(err).toMatchObject({ code: "rate_limited", status: 429 });
    expect(aiErrorMessage(err as AiError)).not.toContain("quota detail");
  });
  it("reports an auth problem only when every key was rejected", async () => {
    process.env["GROQ_API_KEYS"] = "a,b"; fetchMock.mockImplementation(async () => reply({ error: { message: "invalid" } }, 401));
    await expect(generateJson(opts)).rejects.toMatchObject({ code: "auth" });
  });
  it("never writes API keys to the logs", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env["GROQ_API_KEYS"] = "secret-key-1,secret-key-2"; fetchMock.mockImplementation(async () => reply({ error: {} }, 401));
    await generateJson(opts).catch(() => {});
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-key");
  });
});

describe("requests", () => {
  it("Gemini: key in a header (never the URL), schema, inline PDF, and only Gemini keys receive a PDF", async () => {
    process.env["GROQ_API_KEY"] = "q"; process.env["GEMINI_API_KEY"] = "gem-key";
    fetchMock.mockResolvedValueOnce(reply(geminiBody(GOOD)));
    expect(await generateJson({ ...opts, pdfBase64: "QUJD" })).toEqual({ ok: true, note: null });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("generativelanguage.googleapis.com/v1beta/models/");
    expect(String(url)).not.toContain("gem-key");
    expect((init as RequestInit).headers).toMatchObject({ "x-goog-api-key": "gem-key" });
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.generationConfig.responseJsonSchema.properties.ok).toBeTruthy();
    expect(body.generationConfig.responseJsonSchema.$schema).toBeUndefined();
    expect(body.contents[0].parts[1].inlineData).toEqual({ mimeType: "application/pdf", data: "QUJD" });
  });
  it("refuses a PDF request when only Groq keys exist", async () => {
    process.env["GROQ_API_KEY"] = "q";
    await expect(generateJson({ ...opts, pdfBase64: "QUJD" })).rejects.toMatchObject({ code: "unsupported_pdf" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("Gemini retries once without the schema when the model rejects it (HTTP 400)", async () => {
    process.env["GEMINI_API_KEY"] = "g";
    fetchMock.mockResolvedValueOnce(reply({ error: { message: "bad schema" } }, 400)).mockResolvedValueOnce(reply(geminiBody('```json\n{"ok":false,"note":"x"}\n```')));
    expect(await generateJson(opts)).toEqual({ ok: false, note: "x" });
    const second = JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string);
    expect(second.generationConfig.responseJsonSchema).toBeUndefined();
    expect(second.systemInstruction.parts[0].text).toContain("JSON Schema");
  });
  it("Groq: OpenAI-compatible endpoint, bearer key, json_schema, then json_object when unsupported", async () => {
    process.env["GROQ_API_KEY"] = "groq-key";
    fetchMock.mockResolvedValueOnce(reply({ error: { message: "does not support response format json_schema" } }, 400)).mockResolvedValueOnce(reply(groqBody(GOOD)));
    await generateJson(opts);
    expect(urlOf(fetchMock.mock.calls[0]!)).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(bearerOf(fetchMock.mock.calls[0]!)).toBe("Bearer groq-key");
    expect(JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string).response_format.type).toBe("json_schema");
    expect(JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string).response_format).toEqual({ type: "json_object" });
  });
});

describe("parseModelJson", () => { it("strips code fences", () => { expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 }); }); });
