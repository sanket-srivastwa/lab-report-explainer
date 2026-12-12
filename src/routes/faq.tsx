import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PublicPage, publicHead } from "@/components/public-page";
import { APP_NAME, CONTACT_EMAIL, mailto } from "@/lib/site-info";

export const Route = createFileRoute("/faq")({
  head: publicHead("FAQ", "Answers to common questions about uploading reports, how results are read, privacy and your account."),
  component: Faq,
});

const GROUPS: { title: string; items: { q: string; a: ReactNode }[] }[] = [
  { title: "Getting started", items: [
    { q: "Which reports can I upload?", a: <>Lab reports (blood, urine, thyroid, sugar, cholesterol and more), prescriptions, scan and X-ray reports, endoscopy and biopsy reports, discharge summaries and doctors' notes. PDFs and clear photos both work, and you can upload several files at once.</> },
    { q: "Is it free?", a: <>Yes. There are daily limits on uploads, questions and chat messages so the service stays fair for everyone. They reset every day.</> },
    { q: "Why do you ask for my age, sex, height and weight?", a: <>Normal ranges and likely causes depend on them. A haemoglobin that is fine for a man can be low for a pregnant woman, for example. You fill them in once under About you and can change them any time in My profile.</> },
  ] },
  { title: "Results and explanations", items: [
    { q: "Why is a value marked low, high or urgent?", a: <>Each value is compared with the reference range printed on your report. Values far outside safe limits are marked urgent so you can contact a doctor promptly. A value just outside range is often not a concern on its own; discuss it with your doctor.</> },
    { q: "A value was read wrongly. What do I do?", a: <>Values that can't be right (for example a misplaced decimal point) are held back for you to check, and you can fix a report's date yourself. If something else is wrong, compare it with the original and <a href={mailto(`${APP_NAME}: wrong value`)}>tell us</a> which report and test, without sending the report.</> },
    { q: "What is the Health picture?", a: <>It looks across all your reports and connects related results, like low haemoglobin with low ferritin, to show likely causes worth discussing and tests that are missing or out of date.</> },
    { q: "What can I ask in the Ask chat?", a: <>Anything about your reports or your health: what a result means, what a medical word means, what changed since your last report, or which doctor to see. It can open a report, a trend, a symptom check or the doctor search for you. It won't diagnose, suggest doses or tell you to change a medicine.</> },
    { q: "Can it tell me which medicine to take?", a: <>No. Only a doctor who knows your full history should decide that. The app can help you find one nearby.</> },
  ] },
  { title: "Privacy and your account", items: [
    { q: "Who can see my reports?", a: <>Only you, in your account. To read and explain them, their text or images are sent to AI services (Google Gemini and Groq). The <Link to="/privacy">privacy policy</Link> explains exactly what is shared.</> },
    { q: "Can I upload reports for my parents or children?", a: <>Yes, if you are their guardian or have their permission. The app warns you when a report seems to belong to someone other than the account holder, so results don't get mixed.</> },
    { q: "How do I delete a report or my account?", a: <>Delete a report from My reports. To delete everything, open My profile → Delete account; your files, results and profile are removed at once.</> },
  ] },
];

function Faq() {
  return <PublicPage title="Frequently asked questions" intro={<p>Can't find your answer? Write to <a className="font-medium text-primary underline-offset-4 hover:underline" href={mailto(`${APP_NAME}: question`)}>{CONTACT_EMAIL}</a>.</p>}>
    {GROUPS.map(g => <section key={g.title} className="space-y-2" aria-labelledby={`faq-${g.title}`}>
      <h2 id={`faq-${g.title}`} className="text-xl font-semibold tracking-tight">{g.title}</h2>
      <Accordion type="multiple" className="rounded-xl border border-border bg-card px-5">
        {g.items.map(({ q, a }) => <AccordionItem key={q} value={q} className="last:border-b-0">
          <AccordionTrigger className="text-left text-base">{q}</AccordionTrigger>
          <AccordionContent className="text-base leading-relaxed text-muted-foreground [&_a]:font-medium [&_a]:text-primary">{a}</AccordionContent>
        </AccordionItem>)}
      </Accordion>
    </section>)}
  </PublicPage>;
}
