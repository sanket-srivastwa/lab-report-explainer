import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Printer, QrCode } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { getMyAccount } from "@/lib/doctor.functions";

export const Route = createFileRoute("/doctor/clinic-code")({
  head: () => ({ meta: [{ title: "Clinic code · CareThread" }] }),
  component: ClinicCodePage,
});

function ClinicCodePage() {
  const account = useServerFn(getMyAccount);
  const { data, isLoading } = useQuery({ queryKey: ["my-account"], queryFn: () => account() });
  if (isLoading) return <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading…</p>;
  const d = data?.doctor;
  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" className="-ml-3 print:hidden"><Link to="/doctor"><ArrowLeft className="size-4" aria-hidden />My patients</Link></Button>
      {d?.status === "approved" && d.share_code
        ? <ClinicCode code={d.share_code} name={d.full_name} clinic={`${d.clinic_name}, ${d.city}`} />
        : <p className="rounded-xl bg-muted p-4">Your clinic code appears here once your registration is verified. <Link to="/doctor/join" className="font-medium text-primary underline">See your details</Link></p>}
    </div>
  );
}

/** The code patients enter (or scan) to share with this doctor; printable for the reception desk. */
function ClinicCode({ code, name, clinic }: { code: string; name: string; clinic: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/share?code=${code}`;
  useEffect(() => { if (url && code) void QRCode.toDataURL(url, { margin: 1, width: 360 }).then(setQr).catch(() => setQr(null)); }, [url, code]);
  return (
    <section aria-labelledby="clinic-code" className="grid gap-6 rounded-2xl border border-border bg-card p-6 sm:grid-cols-[1fr_auto] print:border-0">
      <div className="space-y-3">
        <h2 id="clinic-code" className="flex items-center gap-2 text-xl font-semibold"><QrCode className="size-5 text-primary" aria-hidden />Your clinic code</h2>
        <p className="font-mono text-5xl font-bold tracking-[0.2em]">{code}</p>
        <p className="text-muted-foreground">Patients scan the QR code with their phone camera, or open <span className="font-medium text-foreground">Share with doctor</span> in the app and type this code. They choose what to share and can stop at any time.</p>
        <p className="hidden text-lg print:block">{name} · {clinic}</p>
        <Button variant="outline" onClick={() => window.print()} className="print:hidden"><Printer className="size-4" aria-hidden />Print for reception</Button>
      </div>
      {qr && <img src={qr} alt={`QR code to share records with ${name}`} className="size-44 rounded-lg bg-white p-2 sm:size-48" />}
    </section>
  );
}

