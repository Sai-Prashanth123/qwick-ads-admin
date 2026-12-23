import { useSyncExternalStore } from "react";

/** Black unless this browser chose white. index.html applies the choice before the first paint. */
const KEY = "qwick-theme", subs = new Set<() => void>();
const root = () => (typeof document === "undefined" ? null : document.documentElement);
const isDark = () => root()?.dataset.theme === "dark";
function apply(dark: boolean) {
  const el = root(); if (!el) return;
  if (dark) el.dataset.theme = "dark"; else delete el.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#000000" : "#ffffff");
  subs.forEach((f) => f());
}
export function setDark(dark: boolean) {
  apply(dark);
  try { localStorage.setItem(KEY, dark ? "dark" : "light"); } catch { /* storage is blocked: the choice lasts until reload */ }
}
// Other open tabs follow the change.
if (typeof window !== "undefined") addEventListener("storage", (e) => { if (e.key === KEY) apply(e.newValue !== "light"); });
export const useDark = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, isDark, () => true);
