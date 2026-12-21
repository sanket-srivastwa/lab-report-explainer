import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listDoctorsForReview, reviewDoctor, type ReviewItem } from "@/lib/doctor.functions";

/** Owner only (role "admin"): verify doctors against the medical register before they can see patients. */
export const Route = createFileRoute("/_authenticated/admin/doctors")({
  head: () => ({ meta: [{ title: "Verify doctors · AI Lab Report Explainer" }] }),
  component: AdminDoctors,
});

function AdminDoctors() {
  const list = useServerFn(listDoctorsForReview);
  const { data, isLoading } = useQuery({ queryKey: ["admin-doctors"], queryFn: () => list() });
  if (isLoading) return <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading…</p>;
  if (!data?.ok) return <p role="alert" className="text-destructive">{data?.error ?? "Could not load."}</p>;
  const pending = data.doctors.filter(d => d.status === "pending");
  const done = data.doctors.filter(d => d.status !== "pending");
  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-semibold"><ShieldCheck className="size-7 text-primary" aria-hidden />Verify doctors</h1>
        <p className="mt-1 text-muted-foreground">Check each registration number on the National Medical Commission's Indian Medical Register (or the state council's register) before approving. Approved doctors get a clinic code and can see records patients share with them.</p>
        <a href="https://www.nmc.org.in/information-desk/indian-medical-register/" target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-medium text-primary underline">Open the Indian Medical Register <ExternalLink className="size-4" aria-hidden /></a>
      </div>
      <section className="space-y-3"><h2 className="text-xl font-semibold">Waiting ({pending.length})</h2>{pending.length ? pending.map(d => <Row key={d.user_id} d={d} />) : <p className="text-muted-foreground">Nobody is waiting.</p>}</section>
      {done.length > 0 && <section className="space-y-3"><h2 className="text-xl font-semibold">Decided</h2>{done.map(d => <Row key={d.user_id} d={d} />)}</section>}
    </div>
  );
}

function Row({ d }: { d: ReviewItem }) {
  const qc = useQueryClient();
  const review = useServerFn(reviewDoctor);
  const [reason, setReason] = useState("");
  const m = useMutation({
    mutationFn: async (decision: "approved" | "rejected") => { const r = await review({ data: { user_id: d.user_id, decision, reason: reason || undefined } }); if (!r.ok) throw new Error(r.error); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-doctors"] }),
  });
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div>
        <p className="text-lg font-medium">{d.full_name} <span className="font-normal text-muted-foreground">· {d.specialty}</span></p>
        <p>Registration <b>{d.registration_number}</b> · {d.council}{d.registration_year ? ` · ${d.registration_year}` : ""}</p>
        <p className="text-muted-foreground">{d.clinic_name}, {d.city}{d.phone ? ` · ${d.phone}` : ""}{d.email ? ` · ${d.email}` : ""}</p>
        <p className="text-sm">Status: <b>{d.status}</b>{d.share_code ? ` · code ${d.share_code}` : ""}{d.rejection_reason ? ` · ${d.rejection_reason}` : ""}</p>
      </div>
      {d.status !== "approved" && (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => m.mutate("approved")} disabled={m.isPending}>Approve</Button>
          <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason if rejecting (the doctor sees this)" className="h-10 max-w-sm" maxLength={300} />
          <Button variant="outline" onClick={() => m.mutate("rejected")} disabled={m.isPending}>Reject</Button>
          {m.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        </div>
      )}
      {m.error && <p role="alert" className="text-destructive">{m.error.message}</p>}
    </div>
  );
}
