import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog } from "../components/ui";
import type { AppData } from "./domain";
import { source } from "./source";

interface Ask { title: string; body: ReactNode; action: string; danger?: boolean }
interface Prefs { view: "table" | "grid"; rows: number }
interface Store {
  user: string | null | undefined;
  data: AppData | null; error: string | null; loading: boolean; updatedAt: number;
  refresh(): Promise<void>;
  /** Runs a change, reloads, and reports the result. Resolves false if it failed. */
  run(change: () => Promise<void>, done: string): Promise<boolean>;
  confirm(ask: Ask): Promise<boolean>;
  toast(text: string, bad?: boolean): void;
  prefs: Prefs; setPrefs(p: Partial<Prefs>): void;
}
export const Ctx = createContext<Store>(null!);
export const useStore = () => useContext(Ctx);
/** For pages inside the shell, which only render once data has loaded. */
export const useData = () => useStore().data!;

export const messageOf = (e: unknown) => {
  return e instanceof Error && e.message ? e.message : "Something went wrong. Try again.";
};

function readPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem("qwick-prefs") ?? "{}");
    return { view: p.view === "table" ? "table" : "grid", rows: [10, 20, 50].includes(p.rows) ? p.rows : 10 };
  } catch { return { view: "grid", rows: 10 }; }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<string | null>();
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; text: string; bad?: boolean }[]>([]);
  const [ask, setAsk] = useState<(Ask & { answer(v: boolean): void }) | null>(null);
  const [prefs, savePrefs] = useState(readPrefs);
  const seq = useRef(0), toastId = useRef(0);

  useEffect(() => source.watchUser((u) => { setUser(u); if (!u) setData(null); }), []);

  const busy = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const next = await source.load();
      if (mine !== seq.current) return; // a newer refresh has started
      setData(next); setError(null); setUpdatedAt(Date.now());
    } catch (e) { if (mine === seq.current) setError(messageOf(e)); }
    finally { if (mine === seq.current) setLoading(false); }
  }, []);
  useEffect(() => { if (user) void refresh(); }, [user, refresh]);
  // Keeps every page current by itself: plays, tablets, and changes made on another device or by another admin.
  useEffect(() => {
    if (!user) return;
    const quiet = async () => {
      if (document.hidden || busy.current) return;
      const mine = seq.current;
      busy.current++;
      try {
        const next = await source.load();
        // Anything saved or refreshed meanwhile is newer than this answer.
        if (mine === seq.current) { setData(next); setError(null); setUpdatedAt(Date.now()); }
      } catch { /* the next round tries again */ } finally { busy.current--; }
    };
    const t = setInterval(() => void quiet(), 15_000), back = () => void quiet();
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [user]);

  const toast = useCallback((text: string, bad?: boolean) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 7000 : 3500);
  }, []);
  const run = useCallback(async (change: () => Promise<void>, done: string) => {
    busy.current++; // no background update may run between the save and its reload
    try { await change(); } catch (e) { toast(messageOf(e), true); return false; } finally { busy.current--; }
    await refresh(); toast(done); return true;
  }, [refresh, toast]);
  const confirm = useCallback((a: Ask) => new Promise<boolean>((res) => setAsk({ ...a, answer: (v) => { setAsk(null); res(v); } })), []);
  const setPrefs = useCallback((p: Partial<Prefs>) => savePrefs((o) => {
    const n = { ...o, ...p }; localStorage.setItem("qwick-prefs", JSON.stringify(n)); return n;
  }), []);

  const value = useMemo(() => ({ user, data, error, loading, updatedAt, refresh, run, confirm, toast, prefs, setPrefs }),
    [user, data, error, loading, updatedAt, refresh, run, confirm, toast, prefs, setPrefs]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {ask && (
        <Dialog title={ask.title} onClose={() => ask.answer(false)} footer={<>
          <button className="btn" onClick={() => ask.answer(false)}>Cancel</button>
          <button className={`btn ${ask.danger ? "btn-danger" : "btn-primary"}`} onClick={() => ask.answer(true)}>{ask.action}</button>
        </>}>{ask.body}</Dialog>
      )}
      <div className="toasts" role="status" aria-live="polite" popover="manual" ref={(el) => {
        // Re-open so messages stay above any dialog that is showing.
        if (!el) return; if (el.matches(":popover-open")) el.hidePopover(); if (toasts.length) el.showPopover();
      }}>
        {toasts.map((t) => <div key={t.id} className={t.bad ? "toast bad" : "toast"}>{t.text}</div>)}
      </div>
    </Ctx.Provider>
  );
}

export function useNow(every = 30_000) {
  const [now, set] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
