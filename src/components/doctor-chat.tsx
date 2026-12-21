import { useEffect, useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MessageCircle, RotateCcw, Send, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { askDoctorChat } from "@/lib/doctor-chat.functions";
import { MAX_DOCTOR_CHAT_HISTORY, MAX_DOCTOR_CHAT_TEXT, shareIdFromPath, type DoctorChatAction, type DoctorChatTurn } from "@/lib/doctor-chat";

type Entry = { role: "user"; text: string } | { role: "assistant"; turn: DoctorChatTurn } | { role: "error"; text: string };
const storeKey = (userId: string) => `doctor-chat:v1:${userId}`;
const STARTERS_ALL = ["Which patients have critical values?", "Who has HbA1c above 7%?", "Which patients are on metformin?", "Who hasn't had a lipid profile in the last year?"];
const STARTERS_ONE = ["Summarise this patient", "What changed since their previous report?", "List their current medicines", "What did they report in symptom checks?"];

type Message = { role: "user" | "assistant"; text: string };
function toMessages(entries: Entry[]): Message[] {
  return entries.flatMap((e): Message[] => e.role === "user" ? [{ role: "user", text: e.text }] : e.role === "assistant" ? [{ role: "assistant", text: e.turn.reply }] : [])
    .slice(-MAX_DOCTOR_CHAT_HISTORY);
}
function load(userId: string): Entry[] {
  try { const v = JSON.parse(sessionStorage.getItem(storeKey(userId)) ?? "[]"); return Array.isArray(v) ? v as Entry[] : []; } catch { return []; }
}

/** Floating "Ask" button on every doctor page: search and question the records patients shared with this doctor. */
export function DoctorChat({ userId }: { userId: string }) {
  const ask = useServerFn(askDoctorChat);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: s => s.location.pathname });
  const shareId = shareIdFromPath(pathname);
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[]>(() => load(userId));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { try { sessionStorage.setItem(storeKey(userId), JSON.stringify(entries.slice(-40))); } catch { /* storage blocked */ } }, [entries, userId]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [entries, busy, open]);

  function openPatient(a: DoctorChatAction) {
    setOpen(false);
    void navigate({ to: "/doctor/patients/$shareId", params: { shareId: a.share_id }, search: { tab: a.tab, ...(a.test ? { test: a.test } : {}) } });
  }

  async function send(raw: string, base: Entry[] = entries) {
    const msg = raw.trim().slice(0, MAX_DOCTOR_CHAT_TEXT);
    if (!msg || busy) return;
    const next: Entry[] = [...base.filter(e => e.role !== "error"), { role: "user", text: msg }];
    setEntries(next); setText(""); setBusy(true);
    try {
      const r = await ask({ data: { messages: toMessages(next), share_id: shareId } });
      setEntries([...next, r.ok ? { role: "assistant", turn: r.turn } : { role: "error", text: r.error }]);
    } catch {
      setEntries([...next, { role: "error", text: "I couldn't reach the server. Check your connection and try again." }]);
    } finally { setBusy(false); }
  }

  const starters = shareId ? STARTERS_ONE : STARTERS_ALL;
  return <>
    <Button onClick={() => setOpen(true)} size="lg" aria-label="Ask about your patients"
      className="fixed bottom-20 right-5 z-40 h-14 rounded-full px-5 shadow-lg shadow-primary/30"><MessageCircle aria-hidden className="size-5" />Ask</Button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border p-4 pr-12 text-left">
          <div className="flex items-center justify-between gap-3">
            <SheetTitle>Ask about your patients</SheetTitle>
            {entries.length > 0 && <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 rounded-full" onClick={() => setEntries([])}><RotateCcw className="size-3.5" aria-hidden />New chat</Button>}
          </div>
          <SheetDescription>{shareId ? "Asking about the patient on your screen. You can also search all your shared patients." : "Search the records your patients shared with you, or ask a medical question."}</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {entries.length === 0 && <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Try one of these:</p>
            <div className="flex flex-wrap gap-2">{starters.map(s => <Button key={s} variant="outline" size="sm" className="h-auto whitespace-normal rounded-full py-1.5 text-left" onClick={() => void send(s)}>{s}</Button>)}</div>
          </div>}
          {entries.map((e, i) => e.role === "user"
            ? <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-primary-foreground">{e.text}</p>
            : e.role === "error" ? <div key={i} role="alert" className="space-y-2 rounded-2xl border border-destructive/30 p-3 text-sm text-destructive"><p>{e.text}</p>
              {i === entries.length - 1 && <Button size="sm" variant="outline" onClick={() => { const lastUser = entries[i - 1]; if (lastUser?.role === "user") void send(lastUser.text, entries.slice(0, i - 1)); }}>Try again</Button>}</div>
            : <div key={i} className="max-w-[92%] space-y-3 rounded-2xl rounded-bl-sm bg-muted px-4 py-3">
                <p className="whitespace-pre-line">{e.turn.reply}</p>
                {e.turn.actions.length > 0 && <div className="flex flex-wrap gap-2">{e.turn.actions.map(a => <Button key={a.share_id} size="sm" variant="outline" className="h-auto whitespace-normal rounded-full bg-background py-1.5 text-left" onClick={() => openPatient(a)}><UserRound aria-hidden />{a.label}</Button>)}</div>}
              </div>)}
          {busy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin text-primary" aria-hidden />Searching shared records…</p>}
          <div ref={endRef} />
        </div>
        <form className="space-y-2 border-t border-border p-3 pb-14" onSubmit={e => { e.preventDefault(); void send(text); }}>
          <div className="flex items-end gap-2">
            <label htmlFor="doctor-chat-input" className="sr-only">Your question</label>
            <Textarea id="doctor-chat-input" rows={2} maxLength={MAX_DOCTOR_CHAT_TEXT} value={text} placeholder="e.g. Which patients have a TSH above range?" className="min-h-0 resize-none"
              onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
            <Button type="submit" size="icon" aria-label="Send" disabled={busy || !text.trim()}><Send aria-hidden /></Button>
          </div>
          <p className="text-xs text-muted-foreground">AI answers from shared records only. Check values in the record before acting. Patients can see when their records were used.</p>
        </form>
      </SheetContent>
    </Sheet>
  </>;
}
