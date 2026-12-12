import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { LogoMark } from "@/components/logo";
import { ThemeSwitch } from "@/components/theme-switch";
import { APP_NAME, LAST_UPDATED } from "@/lib/site-info";

/** Head tags for a public page. */
export const publicHead = (title: string, description: string) => () => ({ meta: [
  { title: `${title} · ${APP_NAME}` },
  { name: "description", content: description },
  { property: "og:title", content: `${title} · ${APP_NAME}` },
  { property: "og:description", content: description },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary" },
] });

/** Layout for pages anyone can read without signing in (About, Contact, Privacy, Terms, FAQ). */
export function PublicPage({ title, intro, updated = false, children }: { title: string; intro?: ReactNode; updated?: boolean; children: ReactNode }) {
  return <div>
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
        <Link to="/my-reports" className="flex min-w-0 items-center gap-2.5 text-lg font-semibold tracking-tight text-foreground">
          <LogoMark className="size-8" /><span className="truncate">{APP_NAME}</span>
        </Link>
        <div className="flex items-center gap-2"><ThemeSwitch /><Link to="/my-reports" className="whitespace-nowrap rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">Open the app</Link></div>
      </div>
    </header>
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {updated && <p className="text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>}
        {intro && <div className="text-lg text-muted-foreground">{intro}</div>}
      </div>
      {children}
    </main>
  </div>;
}

/** A titled block of prose; lists and links inside get readable spacing. */
export function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className="scroll-mt-6 space-y-3 leading-relaxed [&_a]:font-medium [&_a]:text-primary [&_a]:underline-offset-4 hover:[&_a]:underline [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-6">
    <h2 id={id ? `${id}-title` : undefined} className="text-xl font-semibold tracking-tight">{title}</h2>
    {children}
  </section>;
}

export const FOOTER_LINKS = [
  { to: "/about", label: "About us" },
  { to: "/contact", label: "Contact us" },
  { to: "/faq", label: "FAQ" },
  { to: "/privacy", label: "Privacy policy" },
  { to: "/terms", label: "Terms of use" },
  { to: "/disclaimer", label: "Medical disclaimer" },
] as const;
