import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AccountMenu } from "@/components/account-menu";
import { ThemeSwitch } from "@/components/theme-switch";
import { LogoMark } from "@/components/logo";
import { MAIN_NAV } from "@/lib/nav";
import { profileComplete } from "@/lib/patient-profile";
import { supabase } from "@/integrations/supabase/client";
import { AiConsentDialog } from "@/components/ai-consent-dialog";
import { hasAiConsent } from "@/lib/ai-consent";
import { HealthChat } from "@/components/health-chat";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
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

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-[70vh]">
      {!hasAiConsent(user.user_metadata) && <AiConsentDialog onSignOut={() => void handleSignOut()} />}
      <header className="border-b border-border bg-card">
        <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
          <Link to="/my-reports" className="flex min-w-0 items-center gap-2.5 text-lg font-semibold tracking-tight text-foreground">
            <LogoMark className="size-8" />
            <span className="truncate">AI Lab Report Explainer</span>
          </Link>
          <div className="flex items-center gap-2"><ThemeSwitch /><AccountMenu user={user} onLogout={handleSignOut} /></div>
        </div>
        <nav aria-label="Main" className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4 pb-2 text-base">
          {MAIN_NAV.map(({ to, label }) => (
            <Link key={to} to={to} className="shrink-0 whitespace-nowrap rounded-full px-4 py-2 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              activeProps={{ className: "bg-accent text-accent-foreground" }}>{label}</Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 pb-40 pt-10">
        <Outlet />
      </main>
      {hasAiConsent(user.user_metadata) && <HealthChat />}
    </div>
  );
}
