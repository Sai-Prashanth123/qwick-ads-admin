import { demoBeat, demoData } from "./demo";
import { clientDevice, dateKey, linkError, readArea, readCampaign, readTablet, reach, type AppData, type Area, type Campaign, type ClientDevice, type Tablet } from "./domain";
import { blankDay, readDay, type Day } from "./stats";

export interface Report { campaign: Campaign; areas: Area[]; devices: ClientDevice[]; days: Day[] }
/** The address inside a campaign's QR code. It counts the scan, then opens the campaign's link. */
export const scanLink = (id: string) => `${(import.meta.env.VITE_PUBLIC_URL as string | undefined)?.replace(/\/+$/, "") || location.origin}/q/${encodeURIComponent(id)}`;
/**
 * Every write names only the fields it changes. Tablets update their own play
 * counts at any moment, so saving a whole record could erase new plays.
 */
export interface Source {
  kind: "demo" | "live";
  load(): Promise<AppData>;
  /** Calls back whenever a tablet reports in or plays an ad. */
  watchTablets(cb: (ts: Tablet[]) => void): () => void;
  report(id: string): Promise<Report | null>;
  /** Counts one scan of the campaign's QR code and returns the link to open. Null when there is nowhere to send people. */
  scan(id: string): Promise<string | null>;
  addCampaign(c: Campaign): Promise<void>;
  patchCampaign(id: string, p: Partial<Campaign>): Promise<void>;
  deleteCampaign(id: string): Promise<void>;
  addArea(a: Area): Promise<void>;
  patchArea(id: string, p: Partial<Area>): Promise<void>;
  addToArea(id: string, tablets: string[]): Promise<void>;
  deleteArea(id: string): Promise<void>;
  setAdmin(id: string, isAdmin: boolean): Promise<void>;
  deleteTablet(id: string): Promise<void>;
  watchUser(cb: (email: string | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Registers a tablet and gives the code to type into its app once. */
  addTablet(id: string): Promise<PairCode>;
  pairCode(id: string): Promise<PairCode>;
  openDemo?(): void;
  reset?(): void;
  /* only on the live site */
  needsSetup?(): Promise<boolean>;
  setup?(code: string, email: string, password: string): Promise<void>;
  admins?: { list(): Promise<Admin[]>; add(email: string, password: string): Promise<void>; remove(id: number): Promise<void>; password(current: string, next: string): Promise<void> };
}
export interface PairCode { code: string; expiresAt: number }
export interface Admin { id: number; email: string; createdAt: number }

function demoSource(): Source {
  const KEY = "qwick-demo-v2", USER = "qwick-demo-user";
  let listener: (e: string | null) => void = () => {};
  type Saved = AppData & { made?: string; edited?: boolean };
  const fresh = () => write({ ...demoData(), made: dateKey() });
  const read = (): Saved => {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? "") as Saved;
      // An untouched demo is made again each day, so its dates never look old.
      if ([d.tablets, d.areas, d.campaigns, d.days].every(Array.isArray) && (d.edited || d.made === dateKey())) return { ...d, tablets: demoBeat(d.tablets) };
    } catch { /* first visit, or unreadable: start again */ }
    return fresh();
  };
  const write = (d: Saved) => { localStorage.setItem(KEY, JSON.stringify(d)); return d; };
  const edit = async (fn: (d: AppData) => void) => { const d = read(); fn(d); write({ ...d, edited: true }); };
  const must = <T,>(v: T | undefined): T => { if (!v) throw new Error("It no longer exists. Refresh to see the latest list."); return v; };
  return {
    kind: "demo",
    load: async () => read(),
    report: async (id) => {
      const d = read(), campaign = d.campaigns.find((c) => c.id === id);
      if (!campaign) return null;
      const ids = reach(campaign.areaIds, d);
      return { campaign, areas: d.areas, devices: d.tablets.filter((t) => ids.includes(t.id)).map(clientDevice), days: d.days.filter((x) => x.campaignId === id) };
    },
    watchTablets: (cb) => { const t = setInterval(() => cb(read().tablets), 30_000); return () => clearInterval(t); },
    scan: async (id) => {
      const c = read().campaigns.find((x) => x.id === id);
      if (!c?.checkoutUrl || linkError(c.checkoutUrl)) return null;
      await edit((d) => {
        let day = d.days.find((x) => x.campaignId === id && x.date === dateKey());
        if (!day) d.days.push(day = blankDay(id, dateKey()));
        day.scans++; day.scanHours[new Date().getHours()]++;
      });
      return c.checkoutUrl;
    },
    addCampaign: (c) => edit((d) => { d.campaigns.unshift(c); }),
    patchCampaign: (id, p) => edit((d) => { Object.assign(must(d.campaigns.find((c) => c.id === id)), p); }),
    deleteCampaign: (id) => edit((d) => { d.campaigns = d.campaigns.filter((c) => c.id !== id); d.days = d.days.filter((x) => x.campaignId !== id); }),
    addArea: (a) => edit((d) => { d.areas.push(a); }),
    patchArea: (id, p) => edit((d) => { Object.assign(must(d.areas.find((a) => a.id === id)), p); }),
    addToArea: (id, ids) => edit((d) => { const a = must(d.areas.find((x) => x.id === id)); a.devices = [...new Set([...a.devices, ...ids])]; }),
    deleteArea: (id) => edit((d) => { d.areas = d.areas.filter((a) => a.id !== id); }),
    addTablet: async (id) => {
      await edit((d) => { if (d.tablets.some((t) => t.id === id)) throw new Error("A tablet with this name already exists."); d.tablets.push(readTablet(id, {})); });
      return { code: "DEMO2345", expiresAt: Date.now() + 86_400_000 };
    },
    pairCode: async () => ({ code: "DEMO2345", expiresAt: Date.now() + 86_400_000 }),
    setAdmin: (id, isAdmin) => edit((d) => { must(d.tablets.find((t) => t.id === id)).isAdmin = isAdmin; }),
    deleteTablet: (id) => edit((d) => {
      d.tablets = d.tablets.filter((t) => t.id !== id);
      d.areas.forEach((a) => { a.devices = a.devices.filter((x) => x !== id); });
    }),
    watchUser: (cb) => { listener = cb; cb(localStorage.getItem(USER)); return () => { listener = () => {}; }; },
    signIn: async () => { throw new Error("Sign-in works on the live site. Open the demo for now."); },
    signOut: async () => { localStorage.removeItem(USER); if (live) { localStorage.removeItem(MODE); location.assign("/login"); } else listener(null); },
    openDemo: () => { localStorage.setItem(USER, "Demo user"); listener("Demo user"); },
    reset: () => { fresh(); },
  };
}

const env = import.meta.env;

/** Talks to the API on the same website (public/api), which keeps everything in the Hostinger database. */
function liveSource(): Source {
  let listener: (e: string | null) => void = () => {};
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let r: Response;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30_000);
    try {
      r = await fetch(`/api/${path}`, { method, cache: "no-store", credentials: "same-origin", signal: stop.signal, headers: { "X-Qwick": "1", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const data = await r.json().catch(() => { throw new Error("The server sent an answer that could not be read. Try again."); });
      if (r.ok) return data as T;
      if (r.status === 401 && path !== "login") listener(null);
      throw Object.assign(new Error((data as { error?: string })?.error ?? "Something went wrong. Try again."), { status: r.status });
    } catch (e) {
      if (e instanceof TypeError || (e as Error).name === "AbortError") throw new Error("The server cannot be reached. Check your internet and try again.");
      throw e;
    } finally { clearTimeout(timer); }
  }
  type Rows = Record<string, unknown>[];
  const id = (r: Record<string, unknown>) => String(r.id ?? ""), at = encodeURIComponent;
  const asTablets = (rows: Rows) => rows.map((r) => readTablet(id(r), r, r));
  const asDays = (rows: Rows) => rows.map((r) => readDay(String(r.campaignId), String(r.date), r));
  type All = { tablets: Rows; areas: Rows; campaigns: Rows; days: Rows };
  /** The panel's data, when it came along with the first answer. Used once. */
  let first: All | null = null;
  return {
    kind: "live",
    load: async () => {
      const d = first ?? await call<All>("GET", "data"); first = null;
      return { tablets: asTablets(d.tablets), areas: d.areas.map((r) => readArea(id(r), r)), campaigns: d.campaigns.map((r) => readCampaign(id(r), r)), days: asDays(d.days) };
    },
    watchTablets: (cb) => {
      let off = false;
      const t = setInterval(() => { if (!document.hidden) call<Rows>("GET", "tablets").then((r) => { if (!off) cb(asTablets(r)); }).catch(() => {}); }, 30_000);
      return () => { off = true; clearInterval(t); };
    },
    report: async (key) => {
      try {
        const r = await call<{ campaign: Record<string, unknown>; areas: Rows; devices: Rows; days: Rows }>("GET", `report/${at(key)}`);
        return { campaign: readCampaign(id(r.campaign), r.campaign), areas: r.areas.map((a) => readArea(id(a), a)), devices: asTablets(r.devices).map(clientDevice), days: asDays(r.days) };
      } catch (e) { if ((e as { status?: number }).status === 404) return null; throw e; }
    },
    scan: async (key) => (await call<{ url: string | null }>("POST", `scan/${at(key)}`)).url,
    addCampaign: (c) => call("POST", "campaigns", c),
    patchCampaign: (key, p) => call("PATCH", `campaigns/${at(key)}`, p),
    deleteCampaign: (key) => call("DELETE", `campaigns/${at(key)}`),
    addArea: (a) => call("POST", "areas", a),
    patchArea: (key, p) => call("PATCH", `areas/${at(key)}`, p),
    addToArea: (key, ids) => call("POST", `areas/${at(key)}/tablets`, { ids }),
    deleteArea: (key) => call("DELETE", `areas/${at(key)}`),
    addTablet: (key) => call("POST", "tablets", { id: key }),
    pairCode: (key) => call("POST", `tablets/${at(key)}/code`),
    setAdmin: (key, isAdmin) => call("PATCH", `tablets/${at(key)}`, { isAdmin }),
    deleteTablet: (key) => call("DELETE", `tablets/${at(key)}`),
    watchUser: (cb) => {
      listener = cb;
      let off = false, known = false, wait = 1000;
      listener = (e) => { known = true; if (!e) first = null; cb(e); };
      // A short loss of internet must not look like being signed out, so this keeps trying.
      const ask = async (early?: Promise<Response>) => {
        try {
          type Start = { email: string | null; data: All | null };
          const s = (early && await early.then((r) => (r.ok ? r.json() as Promise<Start> : null)).catch(() => null)) ?? await call<Start>("GET", "session?data=1");
          if (!off && !known) { first = s.data; listener(s.email); }
        } catch { if (!off && !known) setTimeout(() => { if (!off && !known) void ask(); }, wait); wait = Math.min(wait * 2, 8000); }
      };
      const w = window as { qwickStart?: Promise<Response> }, early = w.qwickStart; delete w.qwickStart; void ask(early);
      return () => { off = true; listener = () => {}; };
    },
    signIn: async (email, password) => { listener((await call<{ email: string }>("POST", "login", { email, password })).email); },
    signOut: async () => { await call("POST", "logout"); listener(null); },
    openDemo: () => { localStorage.setItem(MODE, "demo"); localStorage.setItem("qwick-demo-user", "Demo user"); location.assign("/"); },
    needsSetup: async () => (await call<{ needsSetup: boolean }>("GET", "session")).needsSetup,
    setup: async (code, email, password) => { listener((await call<{ email: string }>("POST", "setup", { code, email, password })).email); },
    admins: { list: () => call("GET", "admins"), add: (email, password) => call("POST", "admins", { email, password }), remove: (key) => call("DELETE", `admins/${key}`), password: (current, next) => call("POST", "password", { current, next }) },
  };
}

const live = env.VITE_DATA_SOURCE === "live", MODE = "qwick-mode";
/** On the live site a visitor can look around in the demo. Links meant for the public always use live data. */
const demoChosen = () => { try { return localStorage.getItem(MODE) === "demo" && !/^\/(q|report)\//.test(location.pathname); } catch { return false; } };
export const source: Source = live && !demoChosen() ? liveSource() : demoSource();
