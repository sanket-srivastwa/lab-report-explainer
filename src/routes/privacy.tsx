import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicPage, Section, publicHead } from "@/components/public-page";
import { APP_NAME, CONTACT_EMAIL, COUNTRY, mailto } from "@/lib/site-info";

export const Route = createFileRoute("/privacy")({
  head: publicHead("Privacy policy", "What AI Lab Report Explainer stores, which services read your reports, how long data is kept and how to delete it."),
  component: Privacy,
});

const mail = <a href={mailto(`${APP_NAME}: privacy request`)}>{CONTACT_EMAIL}</a>;

function Privacy() {
  return <PublicPage title="Privacy policy" updated intro={<p>Health records are some of the most personal data there is. This page explains, in plain words, what {APP_NAME} collects, who it is shared with and the control you have over it.</p>}>
    <Section id="who" title="Who is responsible">
      <p>{APP_NAME} is run by an independent developer based in {COUNTRY} ("we", "us"). We decide how your data is used and are responsible for it under India's Digital Personal Data Protection Act, 2023. For any privacy question or request, write to {mail}.</p>
    </Section>

    <Section id="collect" title="What we collect">
      <ul>
        <li><strong>Account:</strong> your email address and password (the password is stored only as a secure hash by our sign-in provider).</li>
        <li><strong>About you:</strong> sex at birth, date of birth, height and weight, and anything optional you add: pregnancy, conditions, allergies, regular medicines, smoking, alcohol and family history.</li>
        <li><strong>Reports and records you upload:</strong> the files themselves, the values and findings read from them (test names, results, units, reference ranges, dates, lab and patient names printed on them) and the explanations and insights made from them.</li>
        <li><strong>Usage records:</strong> how many AI actions you used today (for the daily limits), when you agreed to the notice on how reports are read, and technical error logs.</li>
      </ul>
      <p>We do <strong>not</strong> store your symptom-check answers or Ask chat conversations on our servers. They stay in your browser for the current session and are sent to an AI service only to produce the next question or answer. Your location for "Find a doctor" is used for that search only and is not stored.</p>
    </Section>

    <Section id="use" title="Why we use it">
      <ul>
        <li>To read your reports and explain each result, compare results over time and connect related findings.</li>
        <li>To tailor explanations, symptom-check questions and chat answers to your age, sex and health background.</li>
        <li>To keep the service safe and fair: spotting values that were misread, reports that belong to someone else, and overuse of the daily limits.</li>
        <li>To answer you when you contact us, and to fix problems.</li>
      </ul>
      <p>We rely on your consent, which you give when you create an account and agree to the notice on how reports are read. We do not sell your data, show ads, or use your data to build marketing profiles.</p>
    </Section>

    <Section id="share" title="Who reads your data">
      <p>We use a small number of service providers to run the app. Each receives only what it needs:</p>
      <ul>
        <li><strong>Lovable and Supabase</strong> host the app, the database and your files, and handle sign-in. Files are stored privately and only your account can open them.</li>
        <li><strong>Google Gemini and Groq</strong> (AI services) receive the text or page images of your reports, your About-you details, your symptom-check answers and your chat messages, to read and explain them. They process this under their own terms; depending on the plan, a provider may keep it for a limited time or use it to improve its services.</li>
        <li><strong>Google Maps or Geoapify</strong> receive the location, pin code or area you enter, and the type of doctor, when you use "Find a doctor".</li>
        <li><strong>Google Fonts</strong> serves the typeface, which means your browser requests it from Google.</li>
      </ul>
      <p>These providers may process data outside India. We may also disclose data if the law requires it, for example in response to a lawful order.</p>
    </Section>

    <Section id="others" title="Reports about someone else">
      <p>If you upload a report for a family member, you must be their parent or guardian, or have their permission. The app checks the name, sex and age on each report and warns you when a report looks like it belongs to someone else, so results don't get mixed.</p>
    </Section>

    <Section id="keep" title="How long we keep it">
      <p>We keep your reports and profile until you delete them or your account. Deleting a report removes the file and everything read from it. Deleting your account removes your files, reports, results, profile and sign-in at once. Copies may remain in encrypted backups for a short time before they are overwritten, and AI providers may keep what they received for the period their terms allow.</p>
    </Section>

    <Section id="rights" title="Your rights and choices">
      <ul>
        <li><strong>See and correct:</strong> your reports, results and About-you details are visible in the app, where you can edit dates and details. Write to us for a copy of your data or a correction you can't make yourself.</li>
        <li><strong>Delete:</strong> delete any report from My reports, or everything from My profile → Delete account.</li>
        <li><strong>Withdraw consent:</strong> you can stop at any time by deleting your account. Withdrawing consent doesn't affect processing done before.</li>
        <li><strong>Nominate:</strong> you can name someone to exercise these rights for you if you die or can't act, by writing to us.</li>
        <li><strong>Complain:</strong> write to us first at {mail}; we will reply as soon as we can and within the time the law requires. If you are not satisfied, you can complain to the Data Protection Board of India.</li>
      </ul>
    </Section>

    <Section id="browser" title="Cookies and browser storage">
      <p>We don't use advertising or tracking cookies. Your browser stores your sign-in session, your light or dark theme choice and, for the current session only, an unfinished symptom check and your chat. Clearing your browser data removes them.</p>
    </Section>

    <Section id="security" title="Security">
      <p>Data is encrypted in transit, files are stored privately per account, and database rules allow each account to read only its own reports. AI and map keys are kept on the server and never reach your browser. No system is perfectly secure; if a breach affects your data, we will tell you and the authorities as the law requires.</p>
    </Section>

    <Section id="children" title="Children">
      <p>There is no minimum age. If the account is for a child, a parent or guardian should create and manage it, and agrees to this policy for them. When the date of birth in About you is under 18, explanations say that adult ranges and causes may not apply and suggest a paediatrician.</p>
    </Section>

    <Section id="changes" title="Changes to this policy">
      <p>If we change how your data is used, we will update this page and the date above, and ask you to agree again in the app when the change matters. See also our <Link to="/terms">terms of use</Link>.</p>
    </Section>
  </PublicPage>;
}
