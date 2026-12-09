/**
 * Light / dark / system theme. The choice lives in localStorage (per device); the `dark` class on
 * <html> switches the CSS variables in styles.css. THEME_BOOT_SCRIPT runs before the page paints
 * so there is no flash of the wrong theme.
 */
export type ThemeChoice = "light" | "dark" | "system";
export const THEME_KEY = "theme";
export const THEME_OPTIONS: { id: ThemeChoice; label: string }[] = [
  { id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "system", label: "Match my device" },
];

export function readTheme(): ThemeChoice {
  try { const v = localStorage.getItem(THEME_KEY); return v === "light" || v === "dark" ? v : "system"; } catch { return "system"; }
}
const systemDark = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
export const isDark = (choice: ThemeChoice) => choice === "dark" || (choice === "system" && systemDark());

export function applyTheme(choice: ThemeChoice) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", isDark(choice));
}
export function saveTheme(choice: ThemeChoice) {
  try { if (choice === "system") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, choice); } catch { /* private mode: applies for this visit only */ }
  applyTheme(choice);
}

/** Inline in <head>: same logic as applyTheme, before React loads. */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;
