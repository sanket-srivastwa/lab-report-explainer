import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AccountMenu } from "@/components/account-menu";
import { DoctorChat } from "@/components/doctor-chat";
import { LogoMark } from "@/components/logo";
import { ThemeSwitch } from "@/components/theme-switch";
import { supabase } from "@/integrations/supabase/client";
import { nextSearch } from "@/lib/auth-next";
import { wantsDoctorAccount } from "@/lib/doctor";
import { forgetRole, myRole } from "@/lib/roles-client";

/** The doctor area: only doctor accounts (and doctors finishing sign-up) get in. */
export const Route = createFileRoute("/doctor")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth", search: nextSearch(location.href) });
    const role = await myRole(data.user.id);
    const joining = location.pathname === "/doctor/join";
    if (role !== "doctor" && !joining) {
      throw redirect({ to: wantsDoctorAccount(data.user.user_metadata) ? "/doctor/join" : "/my-reports" });
    }
    return { user: data.user, role };
  },
  component: DoctorLayout,
});

function DoctorLayout() {
  const { user, role } = Route.useRouteContext();
  const joining = useRouterState({ select: s => s.location.pathname === "/doctor/join" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    forgetRole();
    navigate({ to: "/auth", replace: true });
  }
  return (
    <div className="min-h-[70vh]">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/doctor" className="flex min-w-0 items-center gap-2.5 text-lg font-semibold tracking-tight">
            <LogoMark className="size-8" />
            <span className="truncate">CareThread <span className="font-normal text-muted-foreground">for Doctors</span></span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeSwitch />
            <AccountMenu user={user} onLogout={signOut} doctor />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-8"><Outlet /></main>
      {/* Only for approved doctors on their own pages (not while finishing sign-up). */}
      {role === "doctor" && !joining && <DoctorChat key={user.id} userId={user.id} />}
    </div>
  );
}
