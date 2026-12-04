import { createFileRoute } from "@tanstack/react-router";
import { ProfileForm } from "@/components/profile-form";
import { supabase } from "@/integrations/supabase/client";
import { displayName } from "@/lib/profile";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "My profile · AI Lab Report Explainer" },
      {
        name: "description",
        content: "Manage your display name and view your private account details.",
      },
      { property: "og:title", content: "My profile · AI Lab Report Explainer" },
      {
        property: "og:description",
        content: "Manage your display name and view your private account details.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { user } = Route.useRouteContext();
  return (
    <ProfileForm
      name={displayName(user.user_metadata)}
      email={user.email ?? ""}
      onSave={async (name) => {
        const { error } = await supabase.auth.updateUser({ data: { display_name: name } });
        if (error) throw error;
      }}
    />
  );
}
