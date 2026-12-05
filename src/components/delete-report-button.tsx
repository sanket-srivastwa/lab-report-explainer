import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteReport, REPORT_DATA_KEYS } from "@/lib/delete-report";

export function DeleteReportButton({ id, name, onDeleted }: { id: string; name: string; onDeleted?: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const m = useMutation({
    mutationFn: () => deleteReport(id),
    onSuccess: async () => {
      setOpen(false);
      onDeleted?.();
      for (const key of [["report", id], ["results", id], ["record", id]]) qc.removeQueries({ queryKey: key });
      await Promise.all(REPORT_DATA_KEYS.map(queryKey => qc.invalidateQueries({ queryKey: [...queryKey] })));
    },
  });
  return (
    <AlertDialog open={open} onOpenChange={o => { setOpen(o); if (!o) m.reset(); }}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Delete ${name}`} className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={e => e.stopPropagation()}>
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this report?</AlertDialogTitle>
          <AlertDialogDescription>This removes the file and its results. This can't be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        {m.error && <p role="alert" className="text-base text-destructive">{m.error.message}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={m.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={m.isPending} className="bg-destructive text-white hover:bg-destructive/90" onClick={e => { e.preventDefault(); m.mutate(); }}>
            {m.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
