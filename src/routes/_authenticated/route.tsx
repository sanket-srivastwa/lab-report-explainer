import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AccountMenu } from "@/components/account-menu";
import { LogoMark } from "@/components/logo";
import { MAIN_NAV } from "@/lib/nav";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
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
      <header className="border-b border-border bg-card">
        <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
          <Link to="/my-reports" className="flex min-w-0 items-center gap-2.5 text-lg font-semibold tracking-tight text-foreground">
            <LogoMark className="size-8" />
            <span className="truncate">AI Lab Report Explainer</span>
          </Link>
          <AccountMenu user={user} onLogout={handleSignOut} />
        </div>
        <nav aria-label="Main" className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4 pb-2 text-base">
          {MAIN_NAV.map(({ to, label }) => (
            <Link key={to} to={to} className="shrink-0 whitespace-nowrap rounded-full px-4 py-2 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              activeProps={{ className: "bg-accent text-accent-foreground" }}>{label}</Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-10">
        <Outlet />
      </main>
    </div>
  );
}
