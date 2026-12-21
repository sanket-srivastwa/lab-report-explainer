import { useEffect, useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Activity, ArrowUpRight, FileText, Loader2, MessageCircle, RotateCcw, Send, Stethoscope, TestTube } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DoctorFinder } from "@/components/doctor-finder";
import { Urgent } from "@/components/symptom-checker";
import { askHealthChat } from "@/lib/health-chat.functions";
import { MAX_CHAT_HISTORY, MAX_CHAT_TEXT, reportIdFromPath, type ChatAction, type ChatMessage, type ChatTurn } from "@/lib/health-chat";
import { activeScope, memberArg } from "@/lib/active-person";
import { personKey } from "@/lib/family";

type Entry = { role: "user"; text: string } | { role: "assistant"; turn: ChatTurn } | { role: "error"; text: string };
// One conversation per person on the account.
const STORE_BASE = "health-chat:v1";
const storeKey = () => `${STORE_BASE}:${personKey(activeScope().personId)}`;
const STARTERS = [
  "What stands out in my latest report?",
  "Explain the words in this report I may not know",
  "Which of my results changed the most?",
  "Find a doctor near me",
];
const ICON: Record<ChatAction["kind"], typeof FileText> = { open_report: FileText, open_trend: Activity, find_doctor: Stethoscope, start_symptom_check: ArrowUpRight };

/** What the server sees of the conversation: user text and the assistant's replies, newest last. */
export function toMessages(entries: Entry[]): ChatMessage[] {
  return entries.flatMap((e): ChatMessage[] => e.role === "user" ? [{ role: "user", text: e.text }]
    : e.role === "assistant" ? [{ role: "assistant", text: e.turn.kind === "answer" ? e.turn.reply : "Urgent-care advice was shown." }] : [])
    .slice(-MAX_CHAT_HISTORY);
}

function load(): Entry[] {
  try { const v = JSON.parse(sessionStorage.getItem(storeKey()) ?? "[]"); return Array.isArray(v) ? v as Entry[] : []; } catch { return []; }
}

/** Floating "Ask" button on every signed-in page, opening a chat about the user's reports and health. */
export function HealthChat() {
  const ask = useServerFn(askHealthChat);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: s => s.location.pathname });
  const reportId = reportIdFromPath(pathname);
  const [open, setOpen] = useState(false);
  // The signed-in pages render only in the browser (ssr: false), so sessionStorage is there on first render.
  const [entries, setEntries] = useState<Entry[]>(load);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [doctors, setDoctors] = useState<string[] | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { try { sessionStorage.setItem(storeKey(), JSON.stringify(entries.slice(-40))); } catch { /* storage full or blocked */ } }, [entries]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [entries, busy, open]);

  function run(a: ChatAction) {
    setOpen(false);
    switch (a.kind) {
      case "open_report": void (a.is_lab ? navigate({ to: "/reports/$reportId", params: { reportId: a.report_id } }) : navigate({ to: "/records/$recordId", params: { recordId: a.report_id } })); break;
      case "open_trend": void navigate({ to: "/trends", search: { test: a.test_key } }); break;
      case "start_symptom_check": void navigate({ to: "/symptoms", search: { complaint: a.complaint } }); break;
      case "find_doctor": setDoctors(a.specialties); break;
    }
  }

  async function send(raw: string, base: Entry[] = entries) {
    const msg = raw.trim().slice(0, MAX_CHAT_TEXT);
    if (!msg || busy) return;
    const next: Entry[] = [...base.filter(e => e.role !== "error"), { role: "user", text: msg }];
    setEntries(next); setText(""); setBusy(true);
    try {
      const r = await ask({ data: { messages: toMessages(next), report_id: reportId, ...memberArg() } });
      if (!r.ok) { setEntries([...next, { role: "error", text: r.error }]); return; }
      setEntries([...next, { role: "assistant", turn: r.turn }]);
      // The agent moves the user only when they asked to go somewhere (checked on the server).
      if (r.turn.kind === "answer" && r.turn.navigate) run(r.turn.navigate);
    } catch {
      setEntries([...next, { role: "error", text: "I couldn't reach the server. Check your connection and try again." }]);
    } finally { setBusy(false); }
  }

  return <>
    <Button onClick={() => setOpen(true)} size="lg" aria-label="Ask about your reports and health"
      className="fixed bottom-20 right-5 z-40 h-14 rounded-full px-5 shadow-lg shadow-primary/30"><MessageCircle aria-hidden className="size-5" />Ask</Button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border p-4 pr-12 text-left">
          <div className="flex items-center justify-between gap-3">
            <SheetTitle>Ask about your health</SheetTitle>
            {entries.length > 0 && <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 rounded-full" onClick={() => setEntries([])}><RotateCcw className="size-3.5" aria-hidden />New chat</Button>}
          </div>
          <SheetDescription>{reportId ? "Asking about the report on your screen, and all your other reports." : "Answers use all your reports. Ask about a result, a word you don't know, or a doctor."}</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {entries.length === 0 && <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Try one of these:</p>
            <div className="flex flex-wrap gap-2">{STARTERS.map(s => <Button key={s} variant="outline" size="sm" className="h-auto whitespace-normal rounded-full py-1.5 text-left" onClick={() => void send(s)}>{s}</Button>)}</div>
          </div>}
          {entries.map((e, i) => e.role === "user"
            ? <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-primary-foreground">{e.text}</p>
            : e.role === "error" ? <div key={i} role="alert" className="space-y-2 rounded-2xl border border-destructive/30 p-3 text-sm text-destructive"><p>{e.text}</p>
              {i === entries.length - 1 && <Button size="sm" variant="outline" onClick={() => { const last = entries.slice(0, i).reverse().find(x => x.role === "user"); if (last && last.role === "user") void send(last.text, entries.slice(0, i - 1)); }}>Try again</Button>}</div>
            : <Reply key={i} turn={e.turn} onAction={run} />)}
          {busy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin text-primary" aria-hidden />Looking at your reports…</p>}
          <div ref={endRef} />
        </div>
        {/* Extra bottom space keeps the input clear of the "Edit with Lovable" badge on the published site. */}
        <form className="space-y-2 border-t border-border p-3 pb-14" onSubmit={e => { e.preventDefault(); void send(text); }}>
          <div className="flex items-end gap-2">
            <label htmlFor="chat-input" className="sr-only">Your question</label>
            <Textarea id="chat-input" rows={2} maxLength={MAX_CHAT_TEXT} value={text} placeholder="e.g. What does a high TSH mean for me?" className="min-h-0 resize-none"
              onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
            <Button type="submit" size="icon" aria-label="Send" disabled={busy || !text.trim()}><Send aria-hidden /></Button>
          </div>
          <p className="text-xs text-muted-foreground">AI answers from your reports. Not a diagnosis; check with your doctor.</p>
        </form>
      </SheetContent>
    </Sheet>
    {doctors && <DoctorFinder specialties={doctors} onClose={() => setDoctors(null)} />}
  </>;
}

function Reply({ turn, onAction }: { turn: ChatTurn; onAction: (a: ChatAction) => void }) {
  if (turn.kind === "urgent") return <Urgent signs={turn.signs} paused="the chat" />;
  const buttons = turn.navigate ? [turn.navigate, ...turn.actions] : turn.actions;
  return <div className="max-w-[92%] space-y-3 rounded-2xl rounded-bl-sm bg-muted px-4 py-3">
    <p className="whitespace-pre-line">{turn.reply}</p>
    {turn.tests_to_upload.length > 0 && <div className="space-y-1 text-sm">
      <p className="flex items-center gap-1.5 font-medium"><TestTube className="size-4 text-primary" aria-hidden />Tests that would answer this</p>
      <ul className="list-disc space-y-0.5 pl-5">{turn.tests_to_upload.map(t => <li key={t.test}><span className="font-medium">{t.test}</span>{t.reason && <span className="text-muted-foreground">: {t.reason}</span>}</li>)}</ul>
    </div>}
    {buttons.length > 0 && <div className="flex flex-wrap gap-2">{buttons.map((a, i) => { const Icon = ICON[a.kind]; return <Button key={i} size="sm" variant="outline" className="h-auto whitespace-normal rounded-full bg-background py-1.5 text-left" onClick={() => onAction(a)}><Icon aria-hidden />{a.label}</Button>; })}</div>}
  </div>;
}
