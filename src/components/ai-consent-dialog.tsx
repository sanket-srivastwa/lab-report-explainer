import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { CONSENT_KEY, CONSENT_POINTS, CONSENT_VERSION } from "@/lib/ai-consent";

/** Shown once (per notice version) until the user agrees; the server refuses AI work until then. */
export function AiConsentDialog({ onSignOut }: { onSignOut: () => void }) {
  const [open, setOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function agree() {
    setSaving(true); setError(null);
    const { error: e } = await supabase.auth.updateUser({ data: { [CONSENT_KEY]: { version: CONSENT_VERSION, at: new Date().toISOString() } } });
    setSaving(false);
    if (e) { setError("That couldn't be saved. Please try again."); return; }
    setOpen(false);
  }
  return (
    <AlertDialog open={open}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" aria-hidden />How your reports are read</AlertDialogTitle>
          <AlertDialogDescription>Please read this once before we read any report.</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="list-disc space-y-2 pl-5 text-sm text-foreground">{CONSENT_POINTS.map(p => <li key={p}>{p}</li>)}</ul>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <Button variant="ghost" onClick={onSignOut} disabled={saving}>Sign out</Button>
          <Button onClick={() => void agree()} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" aria-hidden />}I understand and agree</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
