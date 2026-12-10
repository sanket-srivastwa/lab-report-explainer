import { createFileRoute } from "@tanstack/react-router";
import { ProfileForm } from "@/components/profile-form";
import { supabase } from "@/integrations/supabase/client";
import { displayName } from "@/lib/profile";
import { readProfile } from "@/lib/patient-profile";
import { HealthProfileForm } from "@/components/about-you-form";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { DeleteAccount } from "@/components/delete-account";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "My profile · AI Lab Report Explainer" },
      {
        name: "description",
        content: "Manage your display name, health profile and private account details.",
      },
      { property: "og:title", content: "My profile · AI Lab Report Explainer" },
      {
        property: "og:description",
        content: "Manage your display name, health profile and private account details.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { user } = Route.useRouteContext();
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <div className="space-y-10">
      <ProfileForm
        name={displayName(user.user_metadata)}
        email={user.email ?? ""}
        onSave={async (name) => {
          const { error } = await supabase.auth.updateUser({ data: { display_name: name } });
          if (error) throw error;
        }}
      />
      <section aria-labelledby="health-profile" className="mx-auto max-w-xl space-y-4">
        <div>
          <h2 id="health-profile" className="text-2xl font-semibold">Health profile</h2>
          <p className="text-muted-foreground">Used to personalise your questions and analysis.</p>
        </div>
        <HealthProfileForm
          initial={readProfile(user.user_metadata)}
          submitLabel="Save health profile"
          onSave={async (health_profile) => {
            const { error } = await supabase.auth.updateUser({ data: { health_profile } });
            if (error) throw error;
            await supabase.auth.refreshSession();
            await router.invalidate();
          }}
        />
      </section>
      <DeleteAccount email={user.email ?? ""} onDeleted={async () => {
        // The login no longer exists: forget everything kept in this browser, then go to the sign-in page.
        await queryClient.cancelQueries();
        queryClient.clear();
        try { sessionStorage.clear(); } catch { /* ignore */ }
        await supabase.auth.signOut({ scope: "local" });
        await navigate({ to: "/auth", replace: true });
      }} />
    </div>
  );
}
