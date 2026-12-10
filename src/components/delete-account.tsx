import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { DELETE_CONFIRM_WORD, deleteMyAccount } from "@/lib/account.functions";

/** "Delete my account" for My profile: explains what goes, asks for the word DELETE, then deletes everything. */
export function DeleteAccount({ email, onDeleted }: { email: string; onDeleted: () => Promise<void> }) {
  const remove = useServerFn(deleteMyAccount);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = typed.trim() === DELETE_CONFIRM_WORD;

  async function confirm() {
    if (!ready || busy) return;
    setBusy(true); setError(null);
    try {
      const r = await remove({ data: { confirm: DELETE_CONFIRM_WORD } });
      if (!r.ok) { setError(r.error); return; }
      await onDeleted();
    } catch {
      setError("We couldn't delete your account. Please try again.");
    } finally { setBusy(false); }
  }

  return <section aria-labelledby="delete-account" className="mx-auto max-w-xl space-y-4 rounded-xl border border-destructive/40 p-5">
    <div>
      <h2 id="delete-account" className="flex items-center gap-2 text-2xl font-semibold"><AlertTriangle className="size-6 text-destructive" aria-hidden />Delete account</h2>
      <p className="mt-1 text-muted-foreground">Permanently delete your account and everything in it. This can't be undone.</p>
    </div>
    <AlertDialog open={open} onOpenChange={o => { if (busy) return; setOpen(o); if (!o) { setTyped(""); setError(null); } }}>
      <AlertDialogTrigger asChild><Button variant="destructive"><Trash2 aria-hidden />Delete my account</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your account for good?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-base">
              <p>This permanently deletes, for <span className="font-medium text-foreground">{email}</span>:</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>every report you uploaded, including the PDF files</li>
                <li>all results, trends and insights from them</li>
                <li>your health profile and your login</li>
              </ul>
              <p>It can't be undone. If you want a copy, download or print your reports first.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label className="block space-y-1">
          <span className="font-medium">Type {DELETE_CONFIRM_WORD} to confirm</span>
          <Input value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy}
            onKeyDown={e => { if (e.key === "Enter") void confirm(); }} />
        </label>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Keep my account</AlertDialogCancel>
          {/* A plain button, not AlertDialogAction, so the dialog stays open while deleting and on error. */}
          <Button variant="destructive" onClick={() => void confirm()} disabled={!ready || busy}>{busy ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}{busy ? "Deleting…" : "Delete permanently"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
