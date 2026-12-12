import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Bug, Lock, Mail, MessageSquare, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicPage, Section, publicHead } from "@/components/public-page";
import { APP_NAME, CONTACT_EMAIL, mailto } from "@/lib/site-info";

export const Route = createFileRoute("/contact")({
  head: publicHead("Contact us", "How to reach the AI Lab Report Explainer team with questions, feedback, problems or privacy requests."),
  component: Contact,
});

const TOPICS = [
  { icon: Bug, title: "Something isn't working", subject: "Problem report", text: "Tell us the page, what you did and what you saw. A screenshot helps, but please hide names and values." },
  { icon: MessageSquare, title: "Feedback or ideas", subject: "Feedback", text: "What helped, what confused you and what you wish it did." },
  { icon: Lock, title: "Privacy request", subject: "Privacy request", text: "Ask for a copy of your data, a correction, or anything about how your data is handled. Write from the email you sign in with." },
  { icon: UserX, title: "Delete my account", subject: "Account deletion", text: "You can do this yourself at once from My profile → Delete account. Write to us if you can't sign in." },
];

function Contact() {
  return <PublicPage title="Contact us" intro={<p>We read every message and usually reply within a few working days.</p>}>
    <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-6">
      <p className="flex items-center gap-2 text-lg font-semibold"><Mail className="size-5 text-primary" aria-hidden />Email us</p>
      <p className="break-all text-muted-foreground">{CONTACT_EMAIL}</p>
      <Button asChild size="lg" className="rounded-full"><a href={mailto(`${APP_NAME}: question`)}><Mail aria-hidden />Write an email</a></Button>
    </div>

    <div role="note" className="flex items-start gap-3 rounded-xl border-2 border-status-red-fg/40 bg-status-red-bg p-5 text-status-red-fg">
      <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p className="text-foreground"><span className="font-semibold">Not for medical emergencies.</span> We can't give medical advice by email. If you feel very unwell, call your local emergency number (112 in India) or go to the nearest emergency department.</p>
    </div>

    <Section title="What is your message about?">
      <div className="grid gap-4 sm:grid-cols-2">{TOPICS.map(({ icon: Icon, title, subject, text }) =>
        <a key={title} href={mailto(`${APP_NAME}: ${subject}`)} className="group block space-y-2 rounded-xl border border-border bg-card p-5 !no-underline transition-colors hover:border-primary">
          <span className="flex items-center gap-2 font-semibold text-foreground"><Icon className="size-5 text-primary" aria-hidden />{title}</span>
          <span className="block font-normal text-muted-foreground">{text}</span>
        </a>)}</div>
    </Section>

    <Section title="Please don't email your reports">
      <p>Email isn't a safe way to send medical records, and we don't need them to help. Describe the problem instead, and we'll ask for anything else we need. You can also check the <Link to="/faq">FAQ</Link> first.</p>
    </Section>
  </PublicPage>;
}
