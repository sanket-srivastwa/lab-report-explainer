import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { HealthProfileForm } from "@/components/about-you-form";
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
  return <div className="mx-auto max-w-2xl space-y-6">
    <div className="space-y-2">
      <h1 className="text-3xl font-semibold">About you</h1>
      <p className="text-muted-foreground">A few details before we start. They make your results and questions fit you, for example normal ranges differ for women, men, children and older adults.</p>
    </div>
    <HealthProfileForm initial={readProfile(user.user_metadata)} submitLabel="Save and continue" onSave={async (health_profile) => {
      const { error } = await supabase.auth.updateUser({ data: { health_profile } });
      if (error) throw error;
      await supabase.auth.refreshSession();
      await router.invalidate();
      await navigate({ href: safePath(redirect), replace: true });
    }} />
  </div>;
}
