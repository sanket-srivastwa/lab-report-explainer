import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicPage, Section, publicHead } from "@/components/public-page";
import { APP_NAME, CONTACT_EMAIL, COUNTRY, mailto } from "@/lib/site-info";

export const Route = createFileRoute("/terms")({
  head: publicHead("Terms of use", "The rules for using AI Lab Report Explainer, what it can and can't do, and our responsibilities."),
  component: Terms,
});

function Terms() {
  return <PublicPage title="Terms of use" updated intro={<p>By creating an account or using {APP_NAME}, you agree to these terms and to our <Link to="/privacy">privacy policy</Link>. Please read them; they are short.</p>}>
    <Section id="service" title="1. What the service is">
      <p>{APP_NAME} is run by an independent developer in {COUNTRY}. It reads medical reports you upload, explains results in plain language, shows trends across reports, suggests questions and tests to discuss with a doctor and helps you find doctors nearby. It is free to use, with daily limits.</p>
    </Section>

    <Section id="not-medical" title="2. It is not medical advice">
      <p>The service is for education and to help you talk to a doctor. It does not diagnose, treat or prevent any condition, and it does not replace a doctor's examination or advice. Never ignore, delay or change medical advice or treatment because of something you read here. The full <Link to="/disclaimer">medical disclaimer</Link> is part of these terms.</p>
      <p><strong>Not for emergencies.</strong> If you feel very unwell, call your local emergency number (112 in India) or go to the nearest emergency department.</p>
    </Section>

    <Section id="accuracy" title="3. AI can make mistakes">
      <p>Reports are read and explained by AI services. They can misread a value, a unit or a date, or explain something wrongly. The app checks for many such errors, but not all. Always compare important values with your original report, and confirm anything that matters with your doctor or lab.</p>
    </Section>

    <Section id="account" title="4. Your account">
      <ul>
        <li>Give a real email address. If the account is for a child, a parent or guardian should create and manage it.</li>
        <li>Keep your password safe; you are responsible for what happens in your account.</li>
        <li>Only upload reports that are yours, or that you have the right to upload (as a parent or guardian, or with the person's permission).</li>
        <li>Keep your About-you details accurate, as explanations depend on them.</li>
      </ul>
    </Section>

    <Section id="use" title="5. Fair use">
      <p>Please don't:</p>
      <ul>
        <li>use the service for anything unlawful, or to store or share someone else's records without their permission;</li>
        <li>try to get around the daily limits, break the security, or reach other people's data;</li>
        <li>use bots or scripts to access the service, or copy it to build another service;</li>
        <li>upload files that are not medical reports, or that contain malware.</li>
      </ul>
      <p>We may suspend an account that breaks these rules, telling you why when we can.</p>
    </Section>

    <Section id="content" title="6. Your content">
      <p>Your reports remain yours. You allow us to store and process them, and to send them to the service providers named in the privacy policy, only to provide the service to you. You can delete them at any time.</p>
    </Section>

    <Section id="doctors" title="7. Doctor listings">
      <p>Doctor and clinic listings come from Google Maps or OpenStreetMap. We don't check qualifications, recommend or endorse anyone, or take part in any appointment. Confirm details directly with the clinic.</p>
    </Section>

    <Section id="availability" title="8. Availability and changes">
      <p>The service is provided "as is" and "as available". We may change, pause or end features, the daily limits or the whole service. We will try to give notice of major changes so you can download what you need from your reports.</p>
    </Section>

    <Section id="liability" title="9. Our responsibility">
      <p>To the extent the law allows, we are not liable for any decision you make, or any loss or harm, based on the information in the service, or for loss of data, or for indirect losses. Nothing in these terms limits liability that cannot be limited by law.</p>
    </Section>

    <Section id="ending" title="10. Ending">
      <p>You can stop using the service and delete your account at any time from My profile. These terms then end, except the parts that by their nature should continue (such as sections 2, 3 and 9).</p>
    </Section>

    <Section id="law" title="11. Law and changes to these terms">
      <p>These terms are governed by the laws of India. We may update them; we will change the date above and, for important changes, tell you in the app. Questions: <a href={mailto(`${APP_NAME}: terms`)}>{CONTACT_EMAIL}</a>.</p>
    </Section>
  </PublicPage>;
}
