import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { PublicPage, Section, publicHead } from "@/components/public-page";
import { APP_NAME } from "@/lib/site-info";

export const Route = createFileRoute("/disclaimer")({
  head: publicHead("Medical disclaimer", "AI Lab Report Explainer is an educational tool. It does not diagnose or treat, and is not for emergencies."),
  component: Disclaimer,
});

function Disclaimer() {
  return <PublicPage title="Medical disclaimer" updated>
    <div role="note" className="flex items-start gap-3 rounded-xl border-2 border-status-red-fg/40 bg-status-red-bg p-5 text-status-red-fg">
      <AlertTriangle className="mt-0.5 size-6 shrink-0" aria-hidden />
      <p className="text-foreground"><span className="font-semibold">In an emergency, don't use this app.</span> Call your local emergency number (112 in India, 911 in the US, 999 in the UK) or go to the nearest emergency department.</p>
    </div>

    <Section title="Education, not diagnosis">
      <p>{APP_NAME} explains medical reports in general terms to help you understand them and prepare for a conversation with a doctor. It is not a medical device, does not diagnose, treat or prevent any condition, and does not create a doctor–patient relationship.</p>
    </Section>

    <Section title="What the app's words mean">
      <ul>
        <li><strong>"Likely cause", "may be linked to", "points toward"</strong> are possibilities to discuss, not conclusions. Many results outside range have harmless explanations, and some serious conditions show normal results.</li>
        <li><strong>Reference ranges</strong> differ between labs, ages, sexes and during pregnancy. The range printed on your own report is the one your lab used.</li>
        <li><strong>Suggested tests and specialists</strong> are ideas to raise with your doctor, not referrals or orders.</li>
        <li><strong>Symptom check and Ask chat answers</strong> are produced by AI from what you tell it and may be incomplete or wrong.</li>
      </ul>
    </Section>

    <Section title="Always check with a doctor">
      <ul>
        <li>Don't start, stop or change any medicine or treatment because of this app.</li>
        <li>Don't delay seeing a doctor because a result looks normal here, or because the app didn't flag something.</li>
        <li>Check important values against your original report; AI can misread them.</li>
      </ul>
    </Section>

    <p className="text-muted-foreground">This disclaimer is part of our <Link to="/terms">terms of use</Link>.</p>
  </PublicPage>;
}
