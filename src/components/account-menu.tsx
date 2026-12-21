import { useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { BadgeCheck, CircleHelp, QrCode, FileText, Info, LogOut, Mail, Share2, UserRound, UsersRound } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { firstName } from "@/lib/profile";

// Also in the footer (FOOTER_LINKS); the menu keeps the three people look for most.
const HELP_LINKS = [
  { to: "/about", label: "About us", icon: Info },
  { to: "/contact", label: "Contact us", icon: Mail },
  { to: "/faq", label: "FAQ", icon: CircleHelp },
] as const;

const PATIENT_LINKS = [
  { to: "/profile", label: "My profile", icon: UserRound },
  { to: "/my-reports", label: "My reports", icon: FileText },
  { to: "/family", label: "Family", icon: UsersRound },
  { to: "/share", label: "Share with doctor", icon: Share2 },
] as const;

// Doctor accounts have their own area; they never see patient pages.
const DOCTOR_LINKS = [
  { to: "/doctor", label: "My patients", icon: UsersRound },
  { to: "/doctor/clinic-code", label: "My clinic code", icon: QrCode },
  { to: "/doctor/join", label: "My doctor details", icon: BadgeCheck },
] as const;

export function AccountMenu({ user, onLogout, doctor = false }: { user: User; onLogout: () => Promise<void>; doctor?: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerOpened = useRef(false);
  const location = useRouterState({ select: (state) => state.location.href });
  const cancelClose = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const closeLater = () => {
    cancelClose();
    timer.current = setTimeout(() => setOpen(false), 250);
  };
  useEffect(() => {
    setOpen(false);
  }, [location]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <DropdownMenu
      modal={false}
      open={open}
      onOpenChange={(value) => {
        cancelClose();
        setOpen(value);
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 rounded-full border border-border text-muted-foreground hover:bg-accent hover:text-primary"
          aria-label="Account menu"
          onPointerEnter={(event) => {
            if (event.pointerType !== "mouse") return;
            cancelClose();
            pointerOpened.current = true;
            setOpen(true);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") closeLater();
          }}
          onPointerDown={(event) => {
            if (pointerOpened.current && open && event.pointerType === "mouse") {
              event.preventDefault();
              pointerOpened.current = false;
              cancelClose();
            }
          }}
          onKeyDown={() => {
            pointerOpened.current = false;
          }}
        >
          <UserRound className="size-5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="w-60 max-w-[calc(100vw-24px)] rounded-lg bg-card p-2 shadow-card"
        onPointerEnter={cancelClose}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") closeLater();
        }}
        onFocusCapture={cancelClose}
        onCloseAutoFocus={(event) => {
          if (pointerOpened.current) event.preventDefault();
        }}
      >
        <DropdownMenuLabel className="px-3 py-3">
          <p className="text-base font-semibold">Hi, {firstName(user.user_metadata)}</p>
          <p className="mt-1 break-all text-sm font-normal text-muted-foreground">{user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {(doctor ? DOCTOR_LINKS : PATIENT_LINKS).map(({ to, label, icon: Icon }) => (
          <DropdownMenuItem key={to} asChild className="px-3 py-2.5 text-base hover:bg-accent">
            <Link to={to}>
              <Icon aria-hidden />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {HELP_LINKS.map(({ to, label, icon: Icon }) => (
          <DropdownMenuItem key={to} asChild className="px-3 py-2.5 text-base hover:bg-accent">
            <Link to={to}>
              <Icon aria-hidden />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="px-3 py-2.5 text-base hover:bg-accent"
          onSelect={() => {
            setError(false);
            void onLogout().catch(() => {
              setError(true);
              setOpen(true);
            });
          }}
        >
          <LogOut aria-hidden />
          Logout
        </DropdownMenuItem>
        {error && (
          <p role="alert" className="px-3 py-2 text-sm text-destructive">
            Could not log out. Please try again.
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
