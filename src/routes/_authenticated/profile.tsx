import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2, UserRound, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { familyQuery, updateFamilyMember } from "@/lib/family-client";
import { RELATIONSHIP_LABEL, type FamilyMember } from "@/lib/family";
import { setActivePerson, useActiveScope } from "@/lib/active-person";
import { ageYears } from "@/lib/patient-profile";
import { ProfileForm } from "@/components/profile-form";
import { supabase } from "@/integrations/supabase/client";
import { displayName } from "@/lib/profile";
import { readProfile } from "@/lib/patient-profile";
import { HealthProfileForm } from "@/components/about-you-form";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DeleteAccount } from "@/components/delete-account";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "My profile · CareThread" },
      {
        name: "description",
        content: "Manage your display name, health profile and private account details.",
      },
      { property: "og:title", content: "My profile · CareThread" },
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
  // The profile follows the person picked in the header: a family member's own health profile, or the holder's.
  const { personId } = useActiveScope();
  const { data: family = [], isLoading } = useQuery(familyQuery(user.id));
  const member = personId ? family.find(m => m.id === personId) : undefined;
  if (personId && isLoading) return <p className="mx-auto flex max-w-xl items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading profile…</p>;
  if (member) return <MemberProfile member={member} />;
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

/** A family member's profile: their own health details. Account settings (login, email, deleting the account) stay with the holder. */
function MemberProfile({ member }: { member: FamilyMember }) {
  const qc = useQueryClient();
  const router = useRouter();
  const age = member.profile ? ageYears(member.profile.dob) : null;
  return (
    <div className="mx-auto max-w-xl space-y-10">
      <div className="space-y-4">
        <Button asChild variant="link" className="px-0 text-base"><Link to="/my-reports"><ArrowLeft aria-hidden />Back to reports</Link></Button>
        <div>
          <h1 className="text-3xl font-semibold">{member.name}'s profile</h1>
          <p className="mt-1 text-muted-foreground">{RELATIONSHIP_LABEL[member.relationship]}{age != null ? ` · ${age} years` : ""}</p>
        </div>
        <p className="text-sm"><Link to="/family" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"><Users className="size-4" aria-hidden />Change name or relationship in Manage family</Link></p>
      </div>
      <section aria-labelledby="health-profile" className="space-y-4">
        <div>
          <h2 id="health-profile" className="text-2xl font-semibold">Health profile</h2>
          <p className="text-muted-foreground">Used to personalise {member.name}'s questions and analysis.</p>
        </div>
        <HealthProfileForm key={member.id} initial={member.profile} submitLabel="Save health profile"
          onSave={async p => { await updateFamilyMember(member.id, { name: member.name, relationship: member.relationship }, p); await qc.invalidateQueries({ queryKey: ["family"] }); await router.invalidate(); }} />
      </section>
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground">Your login, email and account settings are in your own profile.</p>
        <Button variant="outline" className="shrink-0" onClick={() => setActivePerson(null)}><UserRound aria-hidden />Switch to my profile</Button>
      </div>
    </div>
  );
}
