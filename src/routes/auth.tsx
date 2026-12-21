import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LogoMark } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SIGNUP_ROLE_KEY } from "@/lib/doctor";

export const Route = createFileRoute("/auth")({
  // Where to go after signing in (e.g. the share page opened from a clinic QR code). Only paths on this site.
  validateSearch: (s: Record<string, unknown>): { next?: string } => { const n = s["next"]; return typeof n === "string" && n.startsWith("/") && !n.startsWith("//") ? { next: n } : {}; },
  head: () => ({
    meta: [
      { title: "Sign in · AI Lab Report Explainer" },
      { name: "description", content: "Sign in or create an account to understand your lab reports." },
      { property: "og:title", content: "Sign in · AI Lab Report Explainer" },
      { property: "og:description", content: "Sign in or create an account to understand your lab reports." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { next } = Route.useSearch();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [persona, setPersona] = useState<"patient" | "doctor">("patient");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setError(error.message);
      // The signed-in area sends doctor accounts on to /doctor.
      if (next) navigate({ href: next, replace: true }); else navigate({ to: persona === "doctor" ? "/doctor" : "/my-reports", replace: true });
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin + (persona === "doctor" ? "/doctor/join" : next ?? ""),
          ...(persona === "doctor" ? { data: { [SIGNUP_ROLE_KEY]: "doctor" } } : {}),
        },
      });
      setBusy(false);
      if (error) return setError(error.message);
      if (data.session) { if (persona !== "doctor" && next) navigate({ href: next, replace: true }); else navigate({ to: persona === "doctor" ? "/doctor/join" : "/my-reports", replace: true }); }
      else setNotice("Check your email to confirm your account, then sign in.");
    }
  }

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8 shadow-card">
        <div className="mb-6 text-center">
          <LogoMark className="mx-auto size-12" />
          <h1 className="mt-2 text-xl font-semibold text-foreground">AI Lab Report Explainer</h1>
          <p className="text-base text-muted-foreground">
            {mode === "signin" ? (persona === "doctor" ? "Sign in to see your patients" : "Sign in to see your reports") : persona === "doctor" ? "Create your doctor account" : "Create your account"}
          </p>
        </div>
        <div role="radiogroup" aria-label="I am a" className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
          {(["patient", "doctor"] as const).map(p => (
            <button key={p} type="button" role="radio" aria-checked={persona === p} onClick={() => { setPersona(p); setError(null); setNotice(null); }}
              className={`rounded-full px-3 py-2 text-base font-medium ${persona === p ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>
              {p === "patient" ? "I'm a patient" : "I'm a doctor"}
            </button>
          ))}
        </div>
        {persona === "doctor" && <p className="mb-4 text-sm text-muted-foreground">Doctors see only the records patients choose to share with them. New doctor accounts are verified against their medical registration before they can see any patient.</p>}
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" minLength={6} required
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {mode === "signup" && <p className="text-sm text-muted-foreground">By creating an account you agree to the <Link to="/terms" className="font-medium text-primary hover:underline">terms of use</Link> and <Link to="/privacy" className="font-medium text-primary hover:underline">privacy policy</Link>.</p>}
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-base text-destructive">{error}</p>}
          {notice && <p role="status" className="rounded-md bg-accent px-3 py-2 text-base text-accent-foreground">{notice}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {mode === "signin" ? "Sign in" : "Create account"}
          </Button>
        </form>
        <p className="mt-4 text-center text-base text-muted-foreground">
          {mode === "signin" ? "New here?" : "Already have an account?"}{" "}
          <button type="button" className="font-medium text-primary hover:underline"
            onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null); setNotice(null); }}>
            {mode === "signin" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </div>
    </div>
  );
}
