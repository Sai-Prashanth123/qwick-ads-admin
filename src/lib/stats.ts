import { creativeId, dateKey, type Campaign } from "./domain";

export { creativeId };

/** One campaign on one day. Hours are 0 to 23 in the tablet's own time. */
export interface Day {
  date: string; campaignId: string;
  plays: number; scans: number;
  /** Plays per video, keyed by creativeId(url). */
  videos: Record<string, number>;
  /** Scans of each ad's own code. Scans of a printed campaign code name no ad, so these can add up to less than scans. */
  adScans: Record<string, number>;
  hours: number[]; scanHours: number[];
}
/** How far back the panel loads daily figures. */
export const HISTORY_DAYS = 90;
export const RANGES: [string, string][] = [["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"]];

export const fileName = (u: string) => { try { return decodeURIComponent(new URL(u).pathname.split("/").pop() || u); } catch { return u; } };

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const hoursOf = (v: unknown) => Array.from({ length: 24 }, (_, i) => count((v as Record<number, unknown> | null | undefined)?.[i]));
export const blankDay = (campaignId: string, date: string): Day => ({ date, campaignId, plays: 0, scans: 0, videos: {}, adScans: {}, hours: Array(24).fill(0), scanHours: Array(24).fill(0) });
export function readDay(campaignId: string, date: string, r: Record<string, unknown> = {}): Day {
  const by = (x: unknown) => Object.fromEntries(x && typeof x === "object" ? Object.entries(x).map(([k, n]) => [k, count(n)] as const).filter(([, n]) => n) : []);
  return { date, campaignId, plays: count(r.plays), scans: count(r.scans), videos: by(r.videos), adScans: by(r.adScans), hours: hoursOf(r.hours), scanHours: hoursOf(r.scanHours) };
}

export function dayKeys(n: number, endAgo = 0, now = new Date()): string[] {
  return Array.from({ length: n }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - endAgo - (n - 1 - i)); return dateKey(d); });
}
export type Metric = "plays" | "scans";
export const sum = (days: Day[], m: Metric) => days.reduce((n, d) => n + d[m], 0);
export function between(days: Day[], keys: string[], campaignId = ""): Day[] {
  const from = keys[0], to = keys[keys.length - 1];
  return days.filter((d) => d.date >= from && d.date <= to && (!campaignId || d.campaignId === campaignId));
}
export function perDay(days: Day[], keys: string[], m: Metric): number[] {
  const by = new Map<string, number>();
  days.forEach((d) => by.set(d.date, (by.get(d.date) ?? 0) + d[m]));
  return keys.map((k) => by.get(k) ?? 0);
}
export function perHour(days: Day[], m: Metric): number[] {
  const out = Array<number>(24).fill(0);
  days.forEach((d) => (m === "plays" ? d.hours : d.scanHours).forEach((n, h) => { out[h] += n; }));
  return out;
}
/**
 * The same length of time just before the range. Today is not over yet, so the
 * last day of the earlier period is also cut at the current hour.
 * Null when the records do not reach back that far.
 */
export function before(days: Day[], range: number, m: Metric, campaignId = "", now = new Date()): number | null {
  if (range * 2 > HISTORY_DAYS) return null;
  const keys = dayKeys(range, range, now), last = keys[keys.length - 1];
  const mine = days.filter((d) => !campaignId || d.campaignId === campaignId);
  if (!mine.some((d) => d.date <= keys[0])) return null;
  return between(mine, keys).reduce((n, d) => {
    const h = m === "plays" ? d.hours : d.scanHours;
    return n + (d.date === last && h.some(Boolean) ? h.slice(0, now.getHours() + 1).reduce((a, b) => a + b, 0) : d[m]);
  }, 0);
}
export const change = (now: number, then: number | null) => (then ? ((now - then) / then) * 100 : null);
/** QR scans for every 1,000 plays. */
export const scanRate = (scans: number, plays: number) => (plays ? (scans / plays) * 1000 : null);
export const fmtRate = (r: number | null) => (r === null ? "–" : r.toLocaleString("en-IN", { maximumFractionDigits: 1 }));

/**
 * A campaign's scans: all its ads together, plus scans of codes on paper that name no ad.
 * Daily figures reach back 90 days, the count for each ad further, so the larger one is right.
 */
export function campaignScans(days: Day[], byAd: Record<string, number> = {}) {
  const ads = Object.values(byAd).reduce((a, b) => a + b, 0), total = Math.max(sum(days, "scans"), ads);
  return { total, ads, other: total - ads };
}

/** Average plays for each weekday (Monday first) and two-hour slot, over the days in the range. */
export function weekGrid(days: Day[], keys: string[]): number[][] {
  const grid = Array.from({ length: 7 }, () => Array<number>(12).fill(0)), seen = Array<number>(7).fill(0);
  const dow = (k: string) => (new Date(`${k}T00:00:00`).getDay() + 6) % 7;
  const first = days.reduce((a, d) => (d.date < a ? d.date : a), "9999");
  keys.filter((k) => k >= first).forEach((k) => { seen[dow(k)]++; });
  days.forEach((d) => d.hours.forEach((n, h) => { grid[dow(d.date)][h >> 1] += n; }));
  return grid.map((r, i) => r.map((n) => (seen[i] ? n / seen[i] : 0)));
}

export interface Creative { key: string; id: string; url: string; name: string; campaign: Campaign; plays: number; /** Scans of this ad's own QR code. */ scans: number; share: number; trend: number[] }
/** Plays for each video in each campaign. Plays of a video since taken out of the campaign stay visible as removed. */
export function creatives(campaigns: Campaign[], days: Day[], keys: string[]): Creative[] {
  return campaigns.flatMap((campaign) => {
    const mine = days.filter((d) => d.campaignId === campaign.id), current = new Map(campaign.videoUrls.filter(Boolean).map((u) => [creativeId(u), u]));
    const ids = new Set([...current.keys(), ...mine.flatMap((d) => [...Object.keys(d.videos), ...Object.keys(d.adScans)])]);
    const of = (id: string, ds = mine) => ds.reduce((n, d) => n + (d.videos[id] ?? 0), 0);
    const all = [...ids].reduce((n, id) => n + of(id), 0);
    return [...ids].map((id) => {
      const url = current.get(id) ?? "", plays = of(id);
      return { key: `${campaign.id}/${id}`, id, url, name: url ? fileName(url) : "Removed video", campaign, plays, scans: mine.reduce((n, d) => n + (d.adScans[id] ?? 0), 0), share: all ? (plays / all) * 100 : 0, trend: keys.map((k) => of(id, mine.filter((d) => d.date === k))) };
    });
  });
}
