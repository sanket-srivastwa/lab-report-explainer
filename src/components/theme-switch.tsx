import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyTheme, readTheme, saveTheme, THEME_OPTIONS, type ThemeChoice } from "@/lib/theme";

const ICON = { light: Sun, dark: Moon, system: Monitor } as const;

/** One-click Light / Dark / Match my device switch for the header. Saved per device. */
export function ThemeSwitch() {
  const [theme, setTheme] = useState<ThemeChoice>("system");
  useEffect(() => {
    setTheme(readTheme());
    // "Match my device" follows the system setting while the app is open.
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onChange = () => { if (readTheme() === "system") applyTheme("system"); };
    mq?.addEventListener?.("change", onChange);
    return () => mq?.removeEventListener?.("change", onChange);
  }, []);
  return <div role="radiogroup" aria-label="Theme" className="inline-flex shrink-0 items-center rounded-full border border-border bg-background p-0.5">
    {THEME_OPTIONS.map(({ id, label }) => {
      const Icon = ICON[id], on = theme === id;
      return <button key={id} type="button" role="radio" aria-checked={on} aria-label={label} title={label}
        onClick={() => { setTheme(id); saveTheme(id); }}
        className={`inline-flex size-9 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-primary ${on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}>
        <Icon className="size-4" aria-hidden />
      </button>;
    })}
  </div>;
}
