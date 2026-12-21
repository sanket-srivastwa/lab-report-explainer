import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { processReport } from "@/lib/process-report.functions";
import { processRecord } from "@/lib/process-record.functions";
import { useRef, useState } from "react";
import { ImmersiveShell } from "@/components/immersive-shell";
import { ArrowLeft, CheckCircle2, FileSearch, FileText, FileUp, Image as ImageIcon, Loader2, Lock, Stethoscope, UserX, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { sha256Hex } from "@/lib/upload-rules";
import { Input } from "@/components/ui/input";
import { ACCEPT, checkSelection, ConvertError, groupIntoReports, kindOf, MAX_REPORTS, toPdf } from "@/lib/file-convert";
import { detectRecord, setRecordType } from "@/lib/detect-record.functions";
import { TYPE_NAME, type Detection } from "@/lib/detect-record";
import { normalizeRecordType, RECORD_TYPES, type RecordType } from "@/lib/records";
import { deleteReport } from "@/lib/delete-report";
import { activeScope } from "@/lib/active-person";
import { PersonNote } from "@/components/person-picker";

export const Route = createFileRoute("/_authenticated/upload")({
  head: () => ({
    meta: [
      { title: "Upload report · AI Lab Report Explainer" },
      { name: "description", content: "Upload lab reports, prescriptions, imaging, endoscopy and biopsy reports." },
      { property: "og:title", content: "Upload report · AI Lab Report Explainer" },
      { property: "og:description", content: "Upload lab reports, prescriptions, imaging, endoscopy and biopsy reports." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UploadPage,
});

type Phase = "idle" | "preparing" | "ready" | "uploading" | "confirm";
const TYPE_HINT: Record<RecordType, string> = {
  lab_report: "Blood, urine or other test results with values",
  prescription: "Medicines a doctor prescribed",
  imaging: "X-ray, ultrasound, CT, MRI, echo, ECG",
  other: "Endoscopy, biopsy, discharge summary, doctor's note",
};

/** One report to upload: a PDF, a Word file, or photos joined together. */
type Item = {
  key: string; files: File[]; label: string;
  prepared: { bytes: Uint8Array; pages: number } | null; error: string | null;
  duplicate: { id: string; label: string; isLab: boolean } | null; readAgain: boolean;
  title: string; date: string;
};
type Done = { id: string; isLab: boolean; readAs: string; label: string };
type Discarded = { key: string; message: string; item: Item };
type Pending = { id: string; path: string; label: string; detection: Detection | null };

const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;
const groupKey = (files: File[]) => files.map(fileKey).join("|");
const labelFor = (files: File[]) => files.length === 1 ? files[0]!.name : `${files.length} photos`;

function UploadPage() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>("idle");
  const [files, setFiles] = useState<File[]>([]);
  const [separatePhotos, setSeparatePhotos] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [done, setDone] = useState<Done[] | null>(null);
  /** Reports removed because they're about someone else; kept in memory so "It's mine" can upload them again. */
  const [discarded, setDiscarded] = useState<Discarded[]>([]);
  const [keeping, setKeeping] = useState<string | null>(null);
  /** A daily-limit message that must stay visible on the summary screens too. */
  const [notice, setNotice] = useState<string | null>(null);
  /** Reports that turned out to be another family member's and were filed under them. */
  const [movedNotes, setMovedNotes] = useState<string[]>([]);
  const prepared = useRef(new Map<string, Pick<Item, "prepared" | "error" | "duplicate">>());
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const doneSoFar = useRef<Done[]>([]);
  const process = useServerFn(processReport);
  const readRecord = useServerFn(processRecord);
  const detect = useServerFn(detectRecord);
  const saveType = useServerFn(setRecordType);
  const busy = phase === "preparing" || phase === "uploading";
  const photoCount = files.filter(f => kindOf(f) === "image").length;

  function reset() { setPhase("idle"); setFiles([]); setItems([]); setError(null); setStatus(null); setPending([]); setDone(null); setDiscarded([]); setNotice(null); setMovedNotes([]); setSeparatePhotos(false); doneSoFar.current = []; }

  /** Converts each report to a PDF (once; results are cached) and checks for repeat uploads. */
  async function prepare(all: File[], separate: boolean) {
    setError(null);
    const groups = groupIntoReports(all, separate);
    if (groups.length > MAX_REPORTS) { setError(`Please upload up to ${MAX_REPORTS} reports at a time.`); return; }
    setPhase("preparing");
    const old = new Map(items.map(i => [i.key, i]));
    const next: Item[] = [];
    for (const g of groups) {
      const key = groupKey(g);
      let p = prepared.current.get(key);
      if (!p) {
        setStatus(`Preparing ${labelFor(g)}…`);
        try {
          const { bytes, pages } = await toPdf(g);
          const digest = await sha256Hex(bytes.slice().buffer);
          const { data: match } = await supabase.from("reports").select("id, title, lab_name, report_date, record_type")
            .eq("status", "done").eq("summary->>file_hash", digest).order("created_at", { ascending: false }).limit(1).maybeSingle();
          p = {
            prepared: { bytes, pages }, error: null,
            duplicate: match ? { id: match.id, isLab: normalizeRecordType(match.record_type) === "lab_report", label: match.title || match.lab_name || (match.report_date ? new Date(match.report_date).toLocaleDateString(undefined, { dateStyle: "medium" }) : "an earlier report") } : null,
          };
        } catch (e) {
          p = { prepared: null, error: e instanceof ConvertError ? e.message : "This file couldn't be prepared.", duplicate: null };
        }
        prepared.current.set(key, p);
      }
      const keep = old.get(key);
      next.push({ key, files: g, label: labelFor(g), ...p, readAgain: keep?.readAgain ?? false, title: keep?.title ?? "", date: keep?.date ?? "" });
    }
    setItems(next);
    setStatus(null);
    setPhase(next.length ? "ready" : "idle");
  }

  function add(list: FileList | File[] | null | undefined) {
    const incoming = Array.from(list ?? []);
    if (!incoming.length) return;
    const problem = checkSelection(incoming);
    if (problem) { setError(problem); return; }
    const seen = new Set(files.map(fileKey));
    const all = [...files, ...incoming.filter(f => !seen.has(fileKey(f)))];
    const tooMany = checkSelection(all);
    if (tooMany) { setError(tooMany); return; }
    setFiles(all);
    void prepare(all, separatePhotos);
  }
  function removeItem(item: Item) {
    const drop = new Set(item.files.map(fileKey));
    const all = files.filter(f => !drop.has(fileKey(f)));
    setFiles(all);
    if (!all.length) { setItems([]); setPhase("idle"); return; }
    void prepare(all, separatePhotos);
  }
  const edit = (key: string, patch: Partial<Item>) => setItems(list => list.map(i => i.key === key ? { ...i, ...patch } : i));

  /** Reads reports one after another in the background, so several uploads don't flood the AI keys. */
  function start(id: string, path: string, type: RecordType, description: string | null, label: string) {
    const refresh = type === "lab_report"
      ? () => { for (const key of [["reports"], ["records"], ["report", id], ["results", id], ["report-display-history"], ["trend-points"]]) void queryClient.invalidateQueries({ queryKey: key }); }
      : () => { for (const key of [["reports"], ["records"], ["record", id], ["health-records"]]) void queryClient.invalidateQueries({ queryKey: key }); };
    chain.current = chain.current.then(() => (type === "lab_report" ? process({ data: { report_id: id, file_path: path } }) : readRecord({ data: { report_id: id } })).catch(() => undefined).finally(refresh));
    doneSoFar.current.push({ id, isLab: type === "lab_report", label, readAs: description ? `${TYPE_NAME[type]}: ${description}` : TYPE_NAME[type] });
  }
  function finish() {
    void queryClient.invalidateQueries({ queryKey: ["reports"] });
    void queryClient.invalidateQueries({ queryKey: ["records"] });
    setPhase("idle"); setStatus(null);
    setDone([...doneSoFar.current]);
  }

  const toUpload = items.filter(i => i.prepared && (!i.duplicate || i.readAgain));

  /** Uploads one report and sorts it. `mine`: the user said a removed report is theirs after all. */
  async function uploadOne(item: Item, of: string, mine = false): Promise<
    { kind: "started" } | { kind: "unsure"; pending: Pending } | { kind: "removed"; message: string } | { kind: "limited"; message: string } | { kind: "failed" }> {
    try {
      setStatus(`Uploading ${item.label}${of}…`);
      const path = `${user.id}/${crypto.randomUUID()}.pdf`;
      const { error: upErr } = await supabase.storage.from("reports").upload(path, new Blob([item.prepared!.bytes.slice()], { type: "application/pdf" }), { contentType: "application/pdf" });
      if (upErr) throw new Error("upload");
      const { data: report, error: insErr } = await supabase.from("reports")
        .insert({ user_id: user.id, member_id: activeScope().personId, file_path: path, status: "uploaded", record_type: "lab_report", title: item.title.trim() || null, report_date: item.date || null }).select("id").single();
      if (insErr || !report) throw new Error("save");
      setStatus(`Working out what kind of report ${item.label} is${of}…`);
      const r = await detect({ data: { report_id: report.id, label: item.label, ...(mine ? { mine: true } : {}) } }).catch(() => null);
      // Someone else's report: the server has already deleted it.
      if (r && !r.ok && "discarded" in r) return { kind: "removed", message: r.error };
      // Daily limit reached: don't leave an unread report behind.
      if (r && !r.ok && "limited" in r && r.limited) { await deleteReport(report.id).catch(() => undefined); return { kind: "limited", message: r.error }; }
      const label = item.title.trim() || item.label;
      if (r?.ok && r.moved) { const to = r.moved.member_id ? `${r.moved.name}'s reports` : "your own reports"; setMovedNotes(n => [...n, `"${item.label}" looks like ${r.moved!.member_id ? r.moved!.name + "'s" : "yours"}, so it was filed under ${to}.`]); }
      if (r?.ok && r.confident) { start(report.id, path, r.detection.type, r.detection.description, label); return { kind: "started" }; }
      return { kind: "unsure", pending: { id: report.id, path, label, detection: r?.ok ? r.detection : null } };
    } catch {
      return { kind: "failed" };
    }
  }

  async function handleUpload() {
    if (busy || !toUpload.length) return;
    setError(null);
    setPhase("uploading");
    doneSoFar.current = [];
    setDiscarded([]);
    setNotice(null);
    setMovedNotes([]);
    const unsure: Pending[] = [];
    const failed: string[] = [];
    const removed: Discarded[] = [];
    const removedKeys = new Set<string>();
    let limited: string | null = null;
    for (const [n, item] of toUpload.entries()) {
      const r = await uploadOne(item, toUpload.length > 1 ? ` (${n + 1} of ${toUpload.length})` : "");
      if (r.kind === "removed") { removed.push({ key: item.key, message: r.message, item }); removedKeys.add(item.key); }
      else if (r.kind === "limited") { limited = r.message; break; }
      else if (r.kind === "unsure") unsure.push(r.pending);
      else if (r.kind === "failed") failed.push(item.label);
    }
    if (removed.length) {
      setDiscarded(removed);
      const gone = new Set(items.filter(i => removedKeys.has(i.key)).flatMap(i => i.files.map(fileKey)));
      setFiles(f => f.filter(x => !gone.has(fileKey(x))));
      setItems(list => list.filter(i => !removedKeys.has(i.key)));
    }
    if (limited) { setError(limited + (doneSoFar.current.length ? " The reports before it were uploaded." : "")); setNotice(limited); }
    else if (failed.length) setError(`${failed.join(", ")} couldn't be uploaded. Please try ${failed.length === 1 ? "it" : "them"} again.`);
    if (unsure.length) { setPending(unsure); setPhase("confirm"); setStatus(null); return; }
    if (doneSoFar.current.length) finish(); else { setPhase(items.length > removedKeys.size ? "ready" : "idle"); setStatus(null); }
  }

  /** "It's mine": upload a removed report again, telling the server to trust it and learn the name. */
  async function keepMine(d: Discarded) {
    if (keeping) return;
    setKeeping(d.key); setError(null);
    const r = await uploadOne(d.item, "", true);
    setKeeping(null); setStatus(null);
    if (r.kind === "failed") { setError(`${d.item.label} couldn't be uploaded. Please try again.`); return; }
    if (r.kind === "limited") { setError(r.message); setNotice(r.message); return; }
    setDiscarded(list => list.filter(x => x.key !== d.key));
    if (r.kind === "unsure") { setDone(null); setPending([r.pending]); setPhase("confirm"); return; }
    if (r.kind === "started") setDone([...doneSoFar.current]);
  }

  async function confirmType(type: RecordType) {
    const [first, ...rest] = pending;
    if (!first) return;
    setError(null);
    const r = await saveType({ data: { report_id: first.id, type } }).catch(() => null);
    if (!r?.ok) { setError("That couldn't be saved. Please try again."); return; }
    start(first.id, first.path, type, first.detection?.type === type ? first.detection.description : null, first.label);
    setPending(rest);
    if (!rest.length) finish();
  }

  const notYours = (dark: boolean) => <>{movedNotes.map(t => <p key={t} role="status" className="rounded-xl bg-muted p-4 text-base text-foreground">{t}</p>)}<NotYours items={discarded} dark={dark} keeping={keeping} onKeep={d => void keepMine(d)} note={notice} /></>;
  if (done?.length === 1) return <NextStep id={done[0]!.id} isLab={done[0]!.isLab} readAs={done[0]!.readAs} onAnother={reset} notices={notYours(true)} />;
  if (done && done.length > 1) return <BatchDone reports={done} onAnother={reset} notices={notYours(true)} />;

  const first = pending[0];
  if (phase === "confirm" && first) return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-foreground">What kind of report is this?</h1>
        <p className="text-base font-medium text-foreground">{first.label}{pending.length > 1 ? <span className="font-normal text-muted-foreground"> · {pending.length} to check</span> : null}</p>
        <p className="text-base text-muted-foreground">{first.detection?.description ? <>It looks like: <span className="font-medium text-foreground">{first.detection.description}</span>. </> : null}We weren't sure, so please pick one. It decides how the report is read.</p>
      </div>
      <div role="radiogroup" aria-label="Record type" className="grid gap-3 sm:grid-cols-2">
        {RECORD_TYPES.map(t => {
          const best = first.detection?.type === t && (first.detection?.confidence ?? 0) > 0;
          return <button key={t} type="button" role="radio" aria-checked={best} onClick={() => void confirmType(t)}
            className={`flex flex-col gap-1 rounded-xl border p-4 text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-primary ${best ? "border-primary bg-accent" : "border-border bg-card"}`}>
            <span className="font-semibold text-foreground">{TYPE_NAME[t]}{best && <span className="ml-2 text-sm font-normal text-primary">Our best guess</span>}</span>
            <span className="text-sm text-muted-foreground">{TYPE_HINT[t]}</span>
          </button>;
        })}
      </div>
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-base text-destructive">{error}</p>}
    </div>
  );

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Link to="/my-reports" className="inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to reports
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Upload reports</h1>
        <PersonNote />
        <p className="text-base text-muted-foreground">Any medical report: lab tests, prescriptions, scans, endoscopy, biopsy or discharge summaries. We'll work out what each one is.</p>
      </div>

      <label
        onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); if (!busy) add(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed text-center transition-colors ${items.length ? "p-6" : "p-10"} ${dragging ? "border-primary bg-accent" : "border-border bg-card hover:border-primary"} ${busy ? "pointer-events-none opacity-70" : ""}`}>
        {phase === "preparing" ? <Loader2 className="size-9 animate-spin text-primary" aria-hidden /> : <FileUp className="size-9 text-primary" aria-hidden />}
        <span className="text-lg font-medium text-foreground">{items.length ? "Add more files" : "Choose files or drop them here"}</span>
        <span className="text-sm text-muted-foreground">PDF, Word (.docx) or photos (JPG, PNG). Pick as many as you like, up to {MAX_REPORTS} reports at a time.</span>
        <input type="file" accept={ACCEPT} multiple className="sr-only" aria-label="Report files" disabled={busy}
          onChange={e => { add(e.target.files); e.target.value = ""; }} />
      </label>

      {photoCount > 1 && <label className="flex items-start gap-3 rounded-xl border border-border bg-card p-3">
        <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={separatePhotos} disabled={busy}
          onChange={e => { setSeparatePhotos(e.target.checked); void prepare(files, e.target.checked); }} />
        <span><span className="font-medium text-foreground">Each photo is a separate report</span><br /><span className="text-sm text-muted-foreground">Leave this off when the photos are pages of the same report; they'll be joined in the order you picked them.</span></span>
      </label>}

      {items.length > 0 && <ul aria-label="Reports to upload" className="space-y-3">
        {items.map(item => <li key={item.key} className={`space-y-3 rounded-xl border bg-card p-4 ${item.error ? "border-destructive/40" : "border-border"}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2">
              {item.files.length > 1 || kindOf(item.files[0]!) === "image" ? <ImageIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden /> : <FileText className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />}
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{item.label}</p>
                {item.prepared && <p className="text-sm text-muted-foreground">{item.prepared.pages} page{item.prepared.pages === 1 ? "" : "s"}{item.files.length > 1 ? ` · ${item.files.map(f => f.name).join(", ")}` : ""}</p>}
              </div>
            </div>
            <Button variant="ghost" size="icon" className="shrink-0" aria-label={`Remove ${item.label}`} disabled={busy} onClick={() => removeItem(item)}><X aria-hidden /></Button>
          </div>
          {item.error ? <p role="alert" className="text-sm text-destructive">{item.error}</p>
            : item.duplicate && !item.readAgain ? <div className="flex flex-col gap-2 rounded-lg bg-accent p-3 text-sm text-accent-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>Uploaded before ({item.duplicate.label}). It will be skipped.</span>
              <span className="flex gap-2">
                <Button asChild size="sm" variant="outline">{item.duplicate.isLab ? <Link to="/reports/$reportId" params={{ reportId: item.duplicate.id }}>Open it</Link> : <Link to="/records/$recordId" params={{ recordId: item.duplicate.id }}>Open it</Link>}</Button>
                <Button size="sm" variant="ghost" onClick={() => edit(item.key, { readAgain: true })}>Read again</Button>
              </span>
            </div>
            : <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="space-y-1">
                <span className="text-sm font-medium text-foreground">Report name <span className="font-normal text-muted-foreground">(optional)</span></span>
                <Input value={item.title} maxLength={120} disabled={busy} placeholder="e.g. Annual check-up" onChange={e => edit(item.key, { title: e.target.value })} />
              </label>
              <label className="space-y-1">
                <span className="text-sm font-medium text-foreground">Report date <span className="font-normal text-muted-foreground">(optional)</span></span>
                <Input type="date" value={item.date} disabled={busy} min="1950-01-01" max={new Date().toISOString().slice(0, 10)} onChange={e => edit(item.key, { date: e.target.value })} />
              </label>
            </div>}
        </li>)}
      </ul>}
      {items.some(i => i.prepared) && <p className="-mt-2 text-sm text-muted-foreground">Leave name and date empty and we'll read them from the report.</p>}

      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4 shrink-0" aria-hidden />Private: only you can see your records.</p>

      {status && <p role="status" className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />{status}</p>}
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-base text-destructive">{error}</p>}
      {notYours(false)}

      {toUpload.length > 0 && <Button size="lg" className="w-full" disabled={busy} onClick={() => void handleUpload()}>
        {phase === "uploading" ? <><Loader2 className="size-4 animate-spin" aria-hidden />Uploading…</> : <><FileUp aria-hidden />{toUpload.length === 1 ? "Upload and read" : `Upload and read ${toUpload.length} reports`}</>}
      </Button>}
    </div>
  );
}

/** After several uploads: what each was read as, and where to go next. */
/** Tells the user which uploads were removed because they're about someone else. */
function NotYours({ items, dark = false, keeping, onKeep, note }: { items: Discarded[]; dark?: boolean; keeping: string | null; onKeep: (d: Discarded) => void; note?: string | null }) {
  if (!items.length && !note) return null;
  const box = `rounded-2xl border p-4 text-left ${dark ? "border-amber-400/40 bg-amber-400/10" : "border-amber-500/40 bg-amber-50 text-amber-950 dark:bg-amber-400/10 dark:text-amber-100"}`;
  return (
    <div className="space-y-3">
      {note && <p role="alert" className={`${box} text-sm`}>{note}</p>}
      {items.length > 0 && <div role="alert" className={`${box} space-y-2`}>
        <p className="flex items-center gap-2 font-semibold"><UserX className="size-5 shrink-0" aria-hidden />{items.length === 1 ? "We removed a report that isn't yours" : `We removed ${items.length} reports that aren't yours`}</p>
        <ul className="space-y-2 text-sm">{items.map(d => <li key={d.key} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span>{d.message}</span>
          <Button size="sm" variant="outline" className="shrink-0 bg-transparent" disabled={!!keeping} onClick={() => onKeep(d)}>
            {keeping === d.key ? <><Loader2 className="size-4 animate-spin" aria-hidden />Uploading…</> : "It's mine, upload it"}
          </Button>
        </li>)}</ul>
        <p className="text-sm opacity-80">{items.length === 1 ? "It was deleted and not read, so it won't" : "They were deleted and not read, so they won't"} mix into your trends or insights. If the name is yours (a nickname or another spelling), choose "It's mine" and we'll remember it.</p>
      </div>}
    </div>
  );
}

function BatchDone({ reports, onAnother, notices }: { reports: Done[]; onAnother: () => void; notices: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <ImmersiveShell title="Reports uploaded" stepKey="batch" onClose={() => void navigate({ to: "/my-reports" })} closeLabel="Close and see my reports"
      footer={<p className="text-center"><Button variant="link" className="text-muted-foreground" onClick={onAnother}>Upload more reports</Button></p>}>
      <div className="space-y-8">
        <div className="space-y-3 text-center">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 shadow-[0_0_50px_-10px] shadow-primary"><CheckCircle2 className="size-8 text-primary" aria-hidden /></div>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">We're reading your {reports.length} reports</h2>
          <p className="text-lg text-muted-foreground">They're read one after another, usually within a few minutes.</p>
        </div>
        {notices}
        <ul className="space-y-2">{reports.map((r, i) => <li key={r.id} className="animate-emerge flex items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.04] px-4 py-3" style={{ animationDelay: `${i * 60}ms` }}>
          <div className="min-w-0"><p className="truncate font-medium">{r.label}</p><p className="text-sm text-primary">{r.readAs}</p></div>
          <Button size="sm" variant="outline" className="shrink-0 rounded-full" onClick={() => void (r.isLab ? navigate({ to: "/reports/$reportId", params: { reportId: r.id } }) : navigate({ to: "/records/$recordId", params: { recordId: r.id } }))}>Open</Button>
        </li>)}</ul>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button size="lg" className="h-12 rounded-full" onClick={() => void navigate({ to: "/symptoms" })}><Stethoscope aria-hidden />Check my symptoms</Button>
          <Button size="lg" variant="outline" className="h-12 rounded-full" onClick={() => void navigate({ to: "/insights" })}><FileSearch aria-hidden />See my insights</Button>
        </div>
      </div>
    </ImmersiveShell>
  );
}

/** Shown after every upload, full-screen: read the report on its own, or add symptoms so both are analysed together. */
function NextStep({ id, isLab, readAs, onAnother, notices = null }: { id: string; isLab: boolean; readAs: string; onAnother: () => void; notices?: React.ReactNode }) {
  const navigate = useNavigate();
  const analyse = () => isLab ? navigate({ to: "/reports/$reportId", params: { reportId: id } }) : navigate({ to: "/records/$recordId", params: { recordId: id } });
  const card = "group flex flex-col gap-3 rounded-3xl border p-7 text-left transition-all duration-300 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-primary";
  return (
    <ImmersiveShell title="Report uploaded" stepKey="next" onClose={() => void analyse()} closeLabel="Close and open my report"
      footer={<p className="text-center"><Button variant="link" className="text-muted-foreground" onClick={onAnother}>Upload another report</Button></p>}>
      <div className="space-y-8">
        <div className="space-y-3 text-center">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 shadow-[0_0_50px_-10px] shadow-primary"><CheckCircle2 className="size-8 text-primary" aria-hidden /></div>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">We're reading your report</h2>
          <p className="text-sm font-medium text-primary">Read as: {readAs}</p>
          <p className="text-lg text-muted-foreground">What would you like to do next?</p>
          {notices}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <button type="button" onClick={() => void navigate({ to: "/symptoms", search: { report: id } })} className={`${card} animate-emerge border-primary bg-primary/15 shadow-[0_0_40px_-12px] shadow-primary/70`}>
            <Stethoscope className="size-9 text-primary transition-transform group-hover:scale-110" aria-hidden />
            <span className="text-xl font-semibold">Add my symptoms too</span>
            <span className="text-muted-foreground">A few questions about the results outside range, one at a time. Then your report and symptoms are analysed together.</span>
          </button>
          <button type="button" onClick={() => void analyse()} className={`${card} animate-emerge-late border-white/15 bg-white/[0.04] hover:border-white/35`}>
            <FileSearch className="size-9 text-primary transition-transform group-hover:scale-110" aria-hidden />
            <span className="text-xl font-semibold">Just analyse my report</span>
            <span className="text-muted-foreground">See every result explained, what's outside range and how it compares with earlier reports.</span>
          </button>
        </div>
      </div>
    </ImmersiveShell>
  );
}
