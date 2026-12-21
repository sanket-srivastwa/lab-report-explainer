import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

/** Opens the uploaded file through a short-lived private link, so values can be checked against the original. */
export function OpenOriginal({ filePath }: { filePath: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!filePath) return null;
  async function open() {
    setBusy(true); setError(null);
    // Open the tab first (pop-up blockers allow it only straight from the click), then point it at the file.
    const tab = window.open("", "_blank");
    const { data, error: e } = await supabase.storage.from("reports").createSignedUrl(filePath!, 10 * 60);
    setBusy(false);
    if (e || !data?.signedUrl) { tab?.close(); setError("We couldn't open the original. Please try again."); return; }
    if (tab) { tab.opener = null; tab.location.href = data.signedUrl; } else window.location.href = data.signedUrl;
  }
  return (
    <span className="inline-flex flex-col gap-1 print:hidden">
      <Button variant="outline" size="sm" onClick={() => void open()} disabled={busy} className="w-fit">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ExternalLink className="size-4" aria-hidden />}Open original
      </Button>
      {error && <span role="alert" className="text-sm text-destructive">{error}</span>}
    </span>
  );
}
