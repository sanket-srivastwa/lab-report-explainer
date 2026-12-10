import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { safeReportDate } from "@/lib/report-date";

/**
 * Report date with a way to fix it. When a report has no date, charts fall back to the upload
 * day, so the user is nudged to add the date printed on the report.
 */
export function ReportDateEdit({ reportId, date }: { reportId: string; date: string | null }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(date ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const clean = safeReportDate(value);
    if (!clean) { setError("Please enter a real date that isn't in the future."); return; }
    setSaving(true); setError(null);
    const { error: e } = await supabase.from("reports").update({ report_date: clean }).eq("id", reportId);
    setSaving(false);
    if (e) { setError("That couldn't be saved. Please try again."); return; }
    setEditing(false);
    for (const key of [["report", reportId], ["record", reportId], ["reports"], ["records"], ["trend-points"], ["report-display-history"], ["health-records"]]) void queryClient.invalidateQueries({ queryKey: key });
  }
  const shown = date ? new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" }) : null;
  if (!editing) return (
    <p className="flex flex-wrap items-center gap-x-2 text-base text-muted-foreground">
      Report date: {shown ?? <span className="font-medium text-amber-700 dark:text-amber-300">not found on the report (charts use the upload day)</span>}
      <Button variant="link" size="sm" className="h-auto p-0" onClick={() => { setValue(date ?? ""); setEditing(true); }}><CalendarDays className="size-4" aria-hidden />{date ? "Change" : "Add the date"}</Button>
    </p>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="text-base text-muted-foreground" htmlFor={`date-${reportId}`}>Report date</label>
      <Input id={`date-${reportId}`} type="date" className="w-auto" value={value} min="1950-01-01" max={new Date().toISOString().slice(0, 10)} onChange={e => setValue(e.target.value)} />
      <Button size="sm" onClick={() => void save()} disabled={saving || !value}>{saving && <Loader2 className="size-4 animate-spin" aria-hidden />}Save</Button>
      <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
    </div>
  );
}
