import { demoArrivals, type Arrivals } from "./arrivals";
import { demoBeat, demoData } from "./demo";
import { clientDevice, dateKey, DAY, linkError, readArea, readCampaign, readTablet, reach, type AppData, type Area, type Campaign, type AdScans, type ClientDevice, type Code, type NewCode, type ScanEvent } from "./domain";
import { blankDay, readDay, type Day } from "./stats";

export interface Report { campaign: Campaign; areas: Area[]; devices: ClientDevice[]; days: Day[]; /** Scans by video id. */ adScans: Record<string, number>; mapsKey: string; /** Made-up numbers from the demo. */ example?: boolean }
export interface Scanned { url: string; kind: string; name: string }
/** The address inside a QR code. It counts the scan, then opens the link. With an ad's id it is that ad's own code. */
export const scanLink = (id: string, ad = "") => `${(import.meta.env.VITE_PUBLIC_URL as string | undefined)?.replace(/\/+$/, "") || location.origin}/q/${encodeURIComponent(id)}${ad && `?a=${ad}`}`;
/**
 * Every write names only the fields it changes. Tablets update their own play
 * counts at any moment, so saving a whole record could erase new plays.
 */
export interface Source {
  kind: "demo" | "live";
  load(): Promise<AppData>;
  report(id: string): Promise<Report | null>;
  /** When each ad reached a tablet and first played there: for one tablet, or for one campaign. */
  arrivals(by: "tablet" | "campaign", id: string): Promise<Arrivals>;
  /** Counts one scan of a QR code and returns what to open. Null when there is nowhere to send people. */
  scan(id: string, ad?: string): Promise<Scanned | null>;
  saveMapsKey(key: string): Promise<void>;
  /** Gives the new code's id. */
  addCode(c: NewCode): Promise<string>;
  patchCode(id: string, c: NewCode): Promise<void>;
  deleteCode(id: string): Promise<void>;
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
  addTablet(id: string, areaIds: string[]): Promise<PairCode>;
  /** Puts a tablet in exactly these areas. */
  setTabletAreas(id: string, areaIds: string[]): Promise<void>;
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
  const KEY = "qwick-demo-v4", USER = "qwick-demo-user";
  let listener: (e: string | null) => void = () => {};
  type Saved = AppData & { made?: string; edited?: boolean };
  const fresh = () => write({ ...demoData(), made: dateKey() });
  const read = (): Saved => {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? "") as Saved;
      // An untouched demo is made again each day, so its dates never look old.
      if ([d.tablets, d.areas, d.campaigns, d.days].every(Array.isArray) && (d.edited || d.made === dateKey())) return { ...d, codes: d.codes ?? [], recent: d.recent ?? [], lastScans: d.lastScans ?? {}, adScans: d.adScans ?? {}, mapsKey: d.mapsKey ?? "", tablets: demoBeat(d.tablets) };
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
      return { campaign, areas: d.areas, devices: d.tablets.filter((t) => ids.includes(t.id)).map(clientDevice), days: d.days.filter((x) => x.campaignId === id), adScans: d.adScans[id] ?? {}, mapsKey: d.mapsKey, example: true };
    },
    arrivals: async (by, id) => {
      const d = read(), all = demoArrivals(d.campaigns.filter((c) => by === "tablet" || c.id === id), d.tablets.filter((t) => by === "campaign" || t.id === id), (c, t) => reach(c.areaIds, d).includes(t.id));
      return { ...all, rows: all.rows.filter((r) => by === "campaign" || !r.gone) };
    },
    saveMapsKey: (key) => edit((d) => { d.mapsKey = key; }),
    scan: async (id, ad = "") => {
      const all = read(), c = all.campaigns.find((x) => x.id === id), own = all.codes.find((x) => x.id === id), to = c ? c.adLinks[ad] || c.checkoutUrl : "";
      if (!own && (!to || linkError(to))) return null;
      await edit((d) => {
        const at = Date.now(), ua = navigator.userAgent;
        d.lastScans[id] = at; if (ad) d.lastScans[`${id}/${ad}`] = at; d.recent = [{ id: at, codeId: id, at, device: /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : "Computer", ...(ad ? { videoId: ad } : {}) }, ...d.recent].slice(0, 50);
        const mine = d.codes.find((x) => x.id === id); if (mine) { mine.scans++; return; }
        let day = d.days.find((x) => x.campaignId === id && x.date === dateKey());
        if (!day) d.days.push(day = blankDay(id, dateKey()));
        day.scans++; day.scanHours[new Date().getHours()]++;
        if (ad) { day.adScans[ad] = (day.adScans[ad] ?? 0) + 1; const by = d.adScans[id] ??= {}; by[ad] = (by[ad] ?? 0) + 1; }
      });
      return own ? { url: own.target, kind: own.kind, name: own.name } : { url: to, kind: "campaign", name: c!.name };
    },
    addCode: async (c) => { const id = Math.random().toString(36).slice(2, 10).padEnd(8, "x"); await edit((d) => { d.codes.unshift({ ...c, id, createdAt: Date.now(), scans: 0 }); }); return id; },
    patchCode: (id, c) => edit((d) => { Object.assign(must(d.codes.find((x) => x.id === id)), c); }),
    deleteCode: (id) => edit((d) => { d.codes = d.codes.filter((x) => x.id !== id); d.recent = d.recent.filter((s) => s.codeId !== id); }),
    addCampaign: (c) => edit((d) => { d.campaigns.unshift(c); }),
    patchCampaign: (id, p) => edit((d) => { Object.assign(must(d.campaigns.find((c) => c.id === id)), p); }),
    deleteCampaign: (id) => edit((d) => { d.campaigns = d.campaigns.filter((c) => c.id !== id); d.days = d.days.filter((x) => x.campaignId !== id); }),
    addArea: (a) => edit((d) => { d.areas.push(a); }),
    patchArea: (id, p) => edit((d) => { Object.assign(must(d.areas.find((a) => a.id === id)), p); }),
    addToArea: (id, ids) => edit((d) => { const a = must(d.areas.find((x) => x.id === id)); a.devices = [...new Set([...a.devices, ...ids])]; }),
    deleteArea: (id) => edit((d) => { d.areas = d.areas.filter((a) => a.id !== id); }),
    setTabletAreas: (id, to) => edit((d) => { inAreas(d, id, to); }),
    addTablet: async (id, to) => {
      await edit((d) => { if (d.tablets.some((t) => t.id === id)) throw new Error("A tablet with this name already exists."); d.tablets.push(readTablet(id, {})); inAreas(d, id, to); });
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

const inAreas = (d: AppData, id: string, to: string[]) => d.areas.forEach((a) => { a.devices = [...a.devices.filter((x) => x !== id), ...(to.includes(a.id) ? [id] : [])]; });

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
  type All = { tablets: Rows; areas: Rows; campaigns: Rows; days: Rows; codes?: Code[]; recent?: ScanEvent[]; lastScans?: Record<string, number>; adScans?: AdScans; mapsKey?: string };
  /** The panel's data, when it came along with the first answer. Used once. */
  let first: All | null = null;
  /** The data as it is just after a save, sent back with the save itself. Only good for the reload that follows at once. */
  let saved: { data: All; at: number } | null = null;
  async function save<T = void>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await call<{ value: T; data: All }>(method, `${path}?fresh=1`, body);
    saved = { data: r.data, at: Date.now() };
    return r.value;
  }
  /** History already loaded. Older days hardly change, so a refresh within ten minutes asks only for the latest two. */
  let past: { days: Day[]; at: number; today: string } | null = null;
  return {
    kind: "live",
    load: async () => {
      const known = !first && past && past.today === dateKey() && Date.now() - past.at < 600_000 ? past : null;
      const quick = known && saved && Date.now() - saved.at < 2000 ? saved.data : null; saved = null;
      const d = first ?? quick ?? await call<All>("GET", known ? "data?recent=1" : "data"); first = null;
      let days = asDays(d.days);
      if (known) {
        const from = dateKey(new Date(Date.now() - DAY)), here = new Set(d.campaigns.map(id));
        days = [...known.days.filter((x) => x.date < from && here.has(x.campaignId)), ...days];
      }
      past = { days, at: known?.at ?? Date.now(), today: dateKey() };
      return { tablets: asTablets(d.tablets), areas: d.areas.map((r) => readArea(id(r), r)), campaigns: d.campaigns.map((r) => readCampaign(id(r), r)), days, codes: d.codes ?? [], recent: d.recent ?? [], lastScans: d.lastScans ?? {}, adScans: d.adScans ?? {}, mapsKey: d.mapsKey ?? "" };
    },
    report: async (key) => {
      try {
        const r = await call<{ campaign: Record<string, unknown>; areas: Rows; devices: Rows; days: Rows; adScans?: Record<string, number>; mapsKey?: string }>("GET", `report/${at(key)}`);
        return { campaign: readCampaign(id(r.campaign), r.campaign), areas: r.areas.map((a) => readArea(id(a), a)), devices: asTablets(r.devices).map(clientDevice), days: asDays(r.days), adScans: r.adScans ?? {}, mapsKey: r.mapsKey ?? "" };
      } catch (e) { if ((e as { status?: number }).status === 404) return demoLink(key) ? demoSource().report(key) : null; throw e; }
    },
    arrivals: (by, key) => call("GET", `arrivals/${by}?id=${at(key)}`),
    saveMapsKey: (key) => save("POST", "settings", { mapsKey: key }),
    scan: async (key, ad = "") => { const s = await call<Scanned | { url: null }>("POST", `scan/${at(key)}${ad && `?a=${at(ad)}`}`); return s.url !== null ? s : demoLink(key) ? demoSource().scan(key, ad) : null; },
    addCode: (c) => save<string>("POST", "codes", c),
    patchCode: (key, c) => save("PATCH", `codes/${at(key)}`, c),
    deleteCode: (key) => save("DELETE", `codes/${at(key)}`),
    addCampaign: (c) => save("POST", "campaigns", c),
    patchCampaign: (key, p) => save("PATCH", `campaigns/${at(key)}`, p),
    deleteCampaign: (key) => save("DELETE", `campaigns/${at(key)}`),
    addArea: (a) => save("POST", "areas", a),
    patchArea: (key, p) => save("PATCH", `areas/${at(key)}`, p),
    addToArea: (key, ids) => save("POST", `areas/${at(key)}/tablets`, { ids }),
    deleteArea: (key) => save("DELETE", `areas/${at(key)}`),
    addTablet: (key, areaIds) => save("POST", "tablets", { id: key, areaIds }),
    setTabletAreas: (key, areaIds) => save("POST", `tablets/${at(key)}/areas`, { areaIds }),
    pairCode: (key) => save("POST", `tablets/${at(key)}/code`),
    setAdmin: (key, isAdmin) => save("PATCH", `tablets/${at(key)}`, { isAdmin }),
    deleteTablet: (key) => save("DELETE", `tablets/${at(key)}`),
    watchUser: (cb) => {
      listener = cb;
      let off = false, known = false, wait = 1000;
      listener = (e) => { known = true; if (!e) first = past = saved = null; cb(e); };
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
/** Links copied from the demo look the same as real ones. The database does not know them, so they fall back to the demo's own data. */
const demoLink = (id: string) => { try { return /^demo(-|menu$|call$)/.test(id) || localStorage.getItem(MODE) === "demo"; } catch { return false; } };
/** On the live site a visitor can look around in the demo. Links meant for the public always use live data. */
const demoChosen = () => { try { return localStorage.getItem(MODE) === "demo" && !/^\/(q|report)\//.test(location.pathname); } catch { return false; } };
export const source: Source = live && !demoChosen() ? liveSource() : demoSource();
