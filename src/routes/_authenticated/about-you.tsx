import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { OnboardingWizard } from "@/components/onboarding-wizard";
import { supabase } from "@/integrations/supabase/client";
import { readProfile } from "@/lib/patient-profile";

/** Only same-site paths are followed after saving. */
const safePath = (v: unknown) => typeof v === "string" && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/about-you") ? v : "/my-reports";

export const Route = createFileRoute("/_authenticated/about-you")({
  head: () => ({ meta: [{ title: "About you · AI Lab Report Explainer" }] }),
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {},
  component: AboutYouPage,
});

function AboutYouPage() {
  const { user } = Route.useRouteContext();
  const { redirect } = Route.useSearch();
  const router = useRouter();
  const navigate = useNavigate();
  // Required once: shown full-screen with no close button until the basics are saved.
  return <OnboardingWizard initial={readProfile(user.user_metadata)} onSave={async (health_profile) => {
    const { error } = await supabase.auth.updateUser({ data: { health_profile } });
    if (error) throw error;
    await supabase.auth.refreshSession();
    await router.invalidate();
    await navigate({ href: safePath(redirect), replace: true });
  }} />;
}
