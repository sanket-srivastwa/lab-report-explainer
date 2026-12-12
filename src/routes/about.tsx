import { createFileRoute, Link } from "@tanstack/react-router";
import { FileSearch, HeartHandshake, LineChart, MessageCircle, ShieldCheck, Stethoscope } from "lucide-react";
import { PublicPage, Section, publicHead } from "@/components/public-page";
import { APP_NAME, CONTACT_EMAIL, COUNTRY, OWNER_NAME, mailto } from "@/lib/site-info";

export const Route = createFileRoute("/about")({
  head: publicHead("About us", "Why AI Lab Report Explainer exists, how it reads your reports and how it keeps the answers safe."),
  component: About,
});

const FEATURES = [
  { icon: FileSearch, title: "Read every report", text: "Upload lab reports, prescriptions, scans and other records as PDFs or photos. Each value is read, checked against its reference range and explained in plain words." },
  { icon: LineChart, title: "See the whole picture", text: "Trends show how each test changed across reports, and the Health picture connects related results, such as low haemoglobin with low ferritin." },
  { icon: Stethoscope, title: "Know what to ask", text: "A symptom check asks one question at a time to narrow down likely causes, lists the tests that would settle them and helps you find the right doctor nearby." },
  { icon: MessageCircle, title: "Ask anything about your health", text: "The Ask chat answers questions about your reports and explains medical words you don't understand." },
];

function About() {
  return <PublicPage title="About us" intro={<p>{APP_NAME} helps you understand your medical reports, follow your results over time and have a better conversation with your doctor.</p>}>
    <Section title="Why we built it">
      <p>Lab reports are written for doctors. Most of us get a page of numbers, abbreviations and ranges, and a short appointment to make sense of it. Many people also manage reports for a parent, a partner or a child, spread over years and different labs.</p>
      <p>We wanted one private place where you can upload those reports, see what each result means, notice what has changed and arrive at your doctor's appointment with the right questions.</p>
    </Section>

    <div className="grid gap-4 sm:grid-cols-2">{FEATURES.map(({ icon: Icon, title, text }) =>
      <div key={title} className="space-y-2 rounded-xl border border-border bg-card p-5">
        <p className="flex items-center gap-2 font-semibold"><Icon className="size-5 text-primary" aria-hidden />{title}</p>
        <p className="text-muted-foreground">{text}</p>
      </div>)}</div>

    <Section title="How we keep it safe">
      <p className="flex items-start gap-2"><ShieldCheck className="mt-1 size-5 shrink-0 text-primary" aria-hidden /><span>AI reads and explains your reports, but the safety rules are written in code, not left to the AI:</span></p>
      <ul>
        <li>Values outside safe limits are flagged, and values that can't be right (a misread number) are held back for you to check.</li>
        <li>Warning signs such as chest pain or fainting stop the questions and point you to urgent care.</li>
        <li>Explanations never diagnose, never name doses and never tell you to start or stop a medicine.</li>
        <li>Reports from someone else are caught before they mix into your results.</li>
      </ul>
      <p>It is an educational tool, not a doctor. Read the <Link to="/disclaimer">medical disclaimer</Link>.</p>
    </Section>

    <Section title="Your data">
      <p>Your reports are private to your account. To read them, their text or page images are sent to AI services, and you can delete any report or your whole account at any time. The <Link to="/privacy">privacy policy</Link> explains exactly what is shared and why.</p>
    </Section>

    <Section title="Who we are">
      <p className="flex items-start gap-2"><HeartHandshake className="mt-1 size-5 shrink-0 text-primary" aria-hidden /><span>{APP_NAME} is built and run by {OWNER_NAME}, an independent developer in {COUNTRY}. It is free to use, with daily limits so the service stays fair for everyone.</span></p>
      <p>Ideas, problems or a report it read wrongly? Write to <a href={mailto(`${APP_NAME}: feedback`)}>{CONTACT_EMAIL}</a> or see <Link to="/contact">Contact us</Link>.</p>
    </Section>
  </PublicPage>;
}
