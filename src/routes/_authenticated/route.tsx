import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AccountMenu } from "@/components/account-menu";
import { SymptomRequestBanner } from "@/components/symptom-requests";
import { ThemeSwitch } from "@/components/theme-switch";
import { LogoMark } from "@/components/logo";
import { MAIN_NAV } from "@/lib/nav";
import { profileComplete } from "@/lib/patient-profile";
import { supabase } from "@/integrations/supabase/client";
import { AiConsentDialog } from "@/components/ai-consent-dialog";
import { hasAiConsent } from "@/lib/ai-consent";
import { HealthChat } from "@/components/health-chat";
import { PersonPicker } from "@/components/person-picker";
import { setActiveUser, useActiveScope } from "@/lib/active-person";
import { personKey } from "@/lib/family";
import { displayName } from "@/lib/profile";
import { myRole, forgetRole } from "@/lib/roles-client";
import { nextSearch } from "@/lib/auth-next";
import { wantsDoctorAccount } from "@/lib/doctor";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth", search: nextSearch(location.href) });
    setActiveUser(data.user.id);
    // Doctor accounts have their own area; a doctor who just signed up finishes their details first.
    const role = await myRole(data.user.id);
    if (role === "doctor") throw redirect({ to: "/doctor" });
    if (role === "patient" && wantsDoctorAccount(data.user.user_metadata)) throw redirect({ to: "/doctor/join" });
    // Everyone fills in "About you" once (sex, date of birth, height, weight) before using the app.
    if (!profileComplete(data.user.user_metadata) && location.pathname !== "/about-you" && location.pathname !== "/profile") {
      throw redirect({ to: "/about-you", search: { redirect: location.href } });
    }
    return { user: data.user };
  },
  component: AppLayout,
});

function AppLayout() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { personId } = useActiveScope();

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    forgetRole();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-[70vh]">
      {!hasAiConsent(user.user_metadata) && <AiConsentDialog onSignOut={() => void handleSignOut()} />}
      <header className="border-b border-border bg-card">
        <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
          <Link to="/my-reports" className="flex min-w-0 items-center gap-2.5 text-lg font-semibold tracking-tight text-foreground">
            <LogoMark className="size-8" />
            <span className="truncate">CareThread</span>
          </Link>
          <div className="flex items-center gap-2"><PersonPicker userId={user.id} myName={displayName(user.user_metadata)} /><ThemeSwitch /><AccountMenu user={user} onLogout={handleSignOut} /></div>
        </div>
        <nav aria-label="Main" className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4 pb-2 text-base">
          {MAIN_NAV.map(({ to, label }) => (
            <Link key={to} to={to} className="shrink-0 whitespace-nowrap rounded-full px-4 py-2 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              activeProps={{ className: "bg-accent text-accent-foreground" }}>{label}</Link>
          ))}
        </nav>
      </header>
      <SymptomRequestBanner userId={user.id} />
      <main className="mx-auto max-w-4xl px-4 pb-40 pt-10">
        {/* Switching person remounts the page so nothing from the previous person stays on screen. */}
        <Outlet key={personKey(personId)} />
      </main>
      {hasAiConsent(user.user_metadata) && <HealthChat key={personKey(personId)} />}
    </div>
  );
}
