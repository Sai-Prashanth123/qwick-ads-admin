import type { Kind } from "./qr";
import type { Day } from "./stats";

export type Unit = "hours" | "days" | "weeks" | "months";
export type Status = "Running" | "Paused" | "Target reached" | "Expired";
export const UNITS: Unit[] = ["hours", "days", "weeks", "months"];
export const STATUSES: Status[] = ["Running", "Paused", "Target reached", "Expired"];

/** What the app on the tablet reports about itself every few minutes. */
export interface Health {
  /** Time of the last heartbeat, or 0 if none has ever arrived. */
  lastSeenAt: number;
  model: string; androidVersion: string; appVersion: string; network: string;
  battery: number | null; charging: boolean;
  lat: number | null; lng: number | null; locationAt: number;
  /** Within how many metres the position is right, when the app says so. */
  accuracy: number | null;
  /** What stands in the way of an exact position. Empty for apps before 2.1.1, which do not say. */
  locationState: LocationState;
}
export type LocationState = "" | "ok" | "denied" | "off" | "rough" | "searching";
/** One in-cab tablet. The document id is its username. */
export interface Tablet extends Health { id: string; isAdmin: boolean; /** Whether the app on a tablet has been connected with a pairing code. */ paired: boolean; /** What staff type to leave the ads. Empty until the app has sent it. */ pin: string; todayViews: number; lastViewDate: string }
/** The part of a tablet that a client may see. The position is rounded to about 1 km. */
export type ClientDevice = Pick<Tablet, "id" | "model" | "lastSeenAt" | "lat" | "lng" | "locationAt">;
export interface Area { id: string; name: string; devices: string[] }
/** One business that advertises. Its videos are the ads that run inside the campaign. */
export interface Campaign {
  id: string; name: string;
  videoUrls: string[]; videoUrl: string;
  areaIds: string[]; areaId: string;
  durationValue: number; durationUnit: Unit;
  isActive: boolean;
  createdAt: number; startDate: number; endDate: number;
  totalViews: number; targetViews: number;
  /** Where an ad's QR code leads when the ad has no link of its own. Empty when there is none. */
  checkoutUrl: string;
  /** Links of single ads: creativeId(video link), then where that ad's own QR code leads. */
  adLinks: Record<string, string>;
}
/**
 * A short, stable id for a video link: FNV-1a (32 bit) over its UTF-8 bytes.
 * The server works it out the same way (videoId in public/api/index.php) and sends it to the tablets.
 */
export function creativeId(url: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(url)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return `v${h.toString(16).padStart(8, "0")}`;
}
export interface AdCode { id: string; url: string; /** Its place in the campaign, from 1. */ n: number; opens: string }
/** Every ad of a campaign with the page its own QR code opens. */
export const adCodes = (c: Pick<Campaign, "videoUrls" | "adLinks" | "checkoutUrl">): AdCode[] => c.videoUrls.filter(Boolean).map((url, i) => { const id = creativeId(url); return { id, url, n: i + 1, opens: c.adLinks[id] || c.checkoutUrl }; });
export const hasCode = (c: Pick<Campaign, "videoUrls" | "adLinks" | "checkoutUrl">) => adCodes(c).some((a) => a.opens);
/** A QR code made in the panel outside a campaign. Its picture holds a counted link that leads to the target. */
export interface Code { id: string; name: string; kind: Kind; /** What was typed, for editing. */ fields: Record<string, string>; target: string; createdAt: number; scans: number }
export type NewCode = Omit<Code, "id" | "createdAt" | "scans">;
export interface ScanEvent { id: number; codeId: string; at: number; device: string; /** The ad and tablet that showed the code, when it was scanned from a screen. */ videoId?: string; tabletId?: string }
/** Scans of each ad: campaign id, then video id. */
export type AdScans = Record<string, Record<string, number>>;
export interface AppData { tablets: Tablet[]; areas: Area[]; campaigns: Campaign[]; days: Day[]; codes: Code[]; /** The newest scans of all codes. */ recent: ScanEvent[]; /** Time of the last scan by code or campaign, and of each ad as "campaign/ad". */ lastScans: Record<string, number>; adScans: AdScans; /** The client's Google Maps key. Empty when there is none. */ mapsKey: string }

/** The tablet app's stored value for "no target". */
export const NO_TARGET = 999_999_999;
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export function dateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Plays recorded today. A count left over from an earlier day is not today's. */
export function playsToday(t: Tablet, today = dateKey()): number {
  return t.lastViewDate === today ? t.todayViews : 0;
}
export const sumPlays = (ts: Tablet[], today = dateKey()) => ts.reduce((n, t) => n + playsToday(t, today), 0);

/** The app reports every 5 minutes. Two missed reports and a little slack means offline. */
export const ONLINE_WINDOW = 12 * 60_000;
export type Link = "Online" | "Offline" | "Not reporting";
export function linkOf(t: Pick<Health, "lastSeenAt">, now = Date.now()): Link {
  return !t.lastSeenAt ? "Not reporting" : now - t.lastSeenAt <= ONLINE_WINDOW ? "Online" : "Offline";
}
export function ago(ms: number, now = Date.now()): string {
  if (!ms) return "Never";
  const m = Math.floor((now - ms) / 60_000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} hr ago`;
  return m < 10_080 ? `${plural(Math.floor(m / 1440), "day")} ago` : fmtDate(ms);
}
export const mapUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
const coarse = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);
export const clientDevice = (t: Tablet): ClientDevice => ({ id: t.id, model: t.model, lastSeenAt: t.lastSeenAt, lat: coarse(t.lat), lng: coarse(t.lng), locationAt: t.locationAt });

export function hasTarget(target: number): boolean {
  return Number.isFinite(target) && target > 0 && target < NO_TARGET;
}
export function progress(c: Pick<Campaign, "totalViews" | "targetViews">): number | null {
  return hasTarget(c.targetViews) ? Math.min(100, (c.totalViews / c.targetViews) * 100) : null;
}
export function statusOf(c: Campaign, now = Date.now()): Status {
  if (c.endDate > 0 && now > c.endDate) return "Expired";
  if (!c.isActive) return "Paused";
  if (hasTarget(c.targetViews) && c.totalViews >= c.targetViews) return "Target reached";
  return "Running";
}

export function addDuration(start: number, value: number, unit: Unit): number {
  if (!Number.isInteger(value) || value < 1) throw new RangeError("Duration must be a whole number of 1 or more");
  if (unit === "hours") return start + value * HOUR;
  const d = new Date(start);
  if (unit === "days") d.setDate(d.getDate() + value);
  else if (unit === "weeks") d.setDate(d.getDate() + value * 7);
  else {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + value);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return d.getTime();
}
export function extendEnd(end: number, value: number, unit: Unit, now = Date.now()): number {
  return addDuration(Math.max(now, end), value, unit);
}

export const coversAll = (c: Pick<Campaign, "areaIds">) => c.areaIds.includes("all");
/** Each registered tablet once, even if it is in several of the chosen areas. */
export function reach(areaIds: string[], data: Pick<AppData, "areas" | "tablets">): string[] {
  const known = data.tablets.map((t) => t.id);
  if (areaIds.includes("all")) return known;
  const inAreas = new Set(data.areas.filter((a) => areaIds.includes(a.id)).flatMap((a) => a.devices));
  return known.filter((id) => inAreas.has(id));
}
export function areaNames(c: Pick<Campaign, "areaIds">, areas: Area[]): string[] {
  if (coversAll(c)) return ["All tablets"];
  return c.areaIds.map((id) => areas.find((a) => a.id === id)?.name ?? "Deleted area");
}
export const areasOf = (tabletId: string, areas: Area[]) => areas.filter((a) => a.devices.includes(tabletId));
/** What to fix on the tablet to get its exact position, or null when nothing is wrong. */
export function placeProblem(t: Pick<Tablet, "lastSeenAt" | "lat" | "locationState">): { short: string; fix: string } | null {
  if (!t.lastSeenAt) return { short: "App not connected yet", fix: "Connect the app with a pairing code first." };
  switch (t.locationState) {
    case "denied": return { short: "Location not allowed", fix: "On the tablet, open the Qwick Ads settings with the PIN. Under Permissions, press Allow next to Location." };
    case "off": return { short: "Location switched off", fix: "On the tablet, open the Qwick Ads settings with the PIN. Under Permissions, press Turn on next to Location." };
    case "rough": return { short: "Only an approximate location allowed", fix: "It can be wrong by a few kilometres. On the tablet, open the Qwick Ads settings with the PIN, press Allow next to Location and choose Precise." };
    case "searching": return t.lat === null ? { short: "Searching for its position", fix: "Indoors this can take a while. It works best near a window or in the cab." } : null;
    case "ok": return null;
    default: return t.lat === null ? { short: "No position received", fix: "Switch on Location in the tablet's own settings and allow it for Qwick Ads. App 2.1.1 and newer tells you here what is missing." } : null;
  }
}
/** "within 20 m", or nothing when the app did not say. */
export const within = (m: number | null) => (m === null ? "" : m < 1000 ? `within ${Math.max(5, Math.round(m / 5) * 5)} m` : `within ${(m / 1000).toFixed(1)} km`);
export const campaignsUsing = (areaId: string, cs: Campaign[]) => cs.filter((c) => c.areaIds.includes(areaId));

export const isProtected = (id: string) => id.toLowerCase() === "user1";
export const isAdminTablet = (t: Tablet) => t.isAdmin || isProtected(t.id);
/** Why this tablet's admin role cannot be removed, or null when it can. */
export function lockReason(t: Tablet, all: Tablet[]): string | null {
  if (isProtected(t.id)) return "user1 is the protected admin";
  if (isAdminTablet(t) && all.filter(isAdminTablet).length === 1) return "This is the only admin left";
  return null;
}

export interface CampaignDraft {
  name: string; videoUrls: string[]; /** Each ad's own link, in the same order. Empty where the campaign's link is used. */ adLinks: string[]; areaIds: string[];
  durationValue: number; durationUnit: Unit; target: number | null; link: string;
}
/** People type "brand.com", so the missing https:// is added for them. */
export function cleanLink(raw: string): string {
  const s = raw.trim();
  return !s || /^[a-z][a-z0-9+-]*:/i.test(s) ? s : `https://${s}`;
}
export function linkError(raw: string): string | null {
  const s = cleanLink(raw);
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "Use a web link, starting with https://";
    return /\.[^.\s]{2,}$/.test(u.hostname) && !u.username ? null : "This does not look like a full web address";
  } catch { return "This does not look like a full web address"; }
}
export function videoUrlError(raw: string): string | null {
  const s = raw.trim();
  if (!s) return "Enter a video link";
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? null : "Link must start with https://";
  } catch { return "Enter a full link, starting with https://"; }
}
export const linkMap = (urls: string[], links: string[]) => Object.fromEntries(urls.map((u, i) => [creativeId(u.trim()), cleanLink(links[i] ?? "")]).filter(([, l]) => l));
function draftFields(d: CampaignDraft) {
  const videoUrls = d.videoUrls.map((u) => u.trim());
  const areaIds = d.areaIds.includes("all") ? ["all"] : d.areaIds;
  return {
    name: d.name.trim(), videoUrls, videoUrl: videoUrls[0], areaIds, areaId: areaIds[0],
    targetViews: d.target ?? NO_TARGET, checkoutUrl: cleanLink(d.link), adLinks: linkMap(videoUrls, d.adLinks),
  };
}
export function newCampaign(d: CampaignDraft, now = Date.now()): Campaign {
  return {
    id: crypto.randomUUID(), ...draftFields(d), isActive: true, totalViews: 0,
    durationValue: d.durationValue, durationUnit: d.durationUnit,
    createdAt: now, startDate: now, endDate: addDuration(now, d.durationValue, d.durationUnit),
  };
}
/** Only the fields an edit may change. The schedule moves only if the duration did. */
export function campaignPatch(c: Campaign, d: CampaignDraft): Partial<Campaign> {
  const patch: Partial<Campaign> = draftFields(d);
  if (d.durationValue !== c.durationValue || d.durationUnit !== c.durationUnit) {
    patch.durationValue = d.durationValue;
    patch.durationUnit = d.durationUnit;
    patch.endDate = addDuration(c.startDate, d.durationValue, d.durationUnit);
  }
  return patch;
}

/* Records written by older versions can be missing fields. */
type Raw = Record<string, unknown>;
const num = (v: unknown, or = 0) => (typeof v === "number" && Number.isFinite(v) ? v : or);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(str).filter(Boolean))] : []);

const time = (v: unknown) => Math.max(0, num(v));
const STATES: LocationState[] = ["ok", "denied", "off", "rough", "searching"];
export function readHealth(r: Raw = {}): Health {
  const lat = num(r.lat, NaN), lng = num(r.lng, NaN), placed = Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const battery = num(r.battery, NaN);
  return {
    lastSeenAt: time(r.lastSeenAt), model: str(r.model), androidVersion: str(r.androidVersion), appVersion: str(r.appVersion), network: str(r.network),
    battery: battery >= 0 && battery <= 100 ? Math.round(battery) : null, charging: r.charging === true,
    lat: placed ? lat : null, lng: placed ? lng : null, locationAt: placed ? time(r.locationAt) : 0,
    accuracy: placed && num(r.accuracy) > 0 ? Math.round(num(r.accuracy)) : null, locationState: STATES.includes(r.locationState as LocationState) ? (r.locationState as LocationState) : "",
  };
}
export const readTablet = (id: string, r: Raw, health?: Raw): Tablet => ({
  id, isAdmin: r.isAdmin === true, paired: r.paired === true, pin: /^\d{4}$/.test(str(r.pin)) ? str(r.pin) : "", todayViews: Math.max(0, num(r.todayViews)), lastViewDate: str(r.lastViewDate), ...readHealth(health),
});
export const readArea = (id: string, r: Raw): Area => ({ id, name: str(r.name) || "Unnamed area", devices: list(r.devices) });
export function readCampaign(id: string, r: Raw): Campaign {
  const urls = list(r.videoUrls), areas = list(r.areaIds);
  const videoUrls = urls.length ? urls : list([r.videoUrl]);
  const areaIds = areas.length ? areas : list([r.areaId]);
  if (!areaIds.length) areaIds.push("all");
  const durationUnit = UNITS.includes(r.durationUnit as Unit) ? (r.durationUnit as Unit) : "hours";
  const durationValue = Math.max(1, Math.floor(num(r.durationValue, 1)));
  const endDate = Math.max(0, num(r.endDate));
  const approx = { hours: HOUR, days: DAY, weeks: 7 * DAY, months: 30 * DAY }[durationUnit] * durationValue;
  const startDate = num(r.startDate) || num(r.createdAt) || (endDate ? endDate - approx : 0);
  return {
    id, name: str(r.name) || "Untitled campaign", videoUrls, videoUrl: videoUrls[0] ?? "", areaIds, areaId: areaIds[0],
    durationValue, durationUnit, isActive: r.isActive !== false, createdAt: num(r.createdAt) || startDate, startDate, endDate,
    totalViews: Math.max(0, num(r.totalViews)), targetViews: num(r.targetViews), checkoutUrl: str(r.checkoutUrl),
    adLinks: Object.fromEntries(Object.entries(r.adLinks && typeof r.adLinks === "object" ? r.adLinks : {}).map(([k, v]) => [k, str(v)]).filter(([, v]) => v)),
  };
}

export const fmt = (n: number) => n.toLocaleString("en-IN");
export const fmtDate = (ms: number) => ms ? new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Not recorded";
export const fmtDateTime = (ms: number) => ms ? new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Not recorded";
/** Time left in plain words, such as "8 days left". */
export function leftInWords(end: number, now = Date.now()): string {
  if (!end) return "No end date";
  const ms = end - now;
  if (ms <= 0) return "Ended";
  return `${ms >= 2 * DAY ? plural(Math.floor(ms / DAY), "day") : ms >= HOUR ? plural(Math.floor(ms / HOUR), "hour") : plural(Math.max(1, Math.floor(ms / 60_000)), "minute")} left`;
}
export function timeLeft(end: number, now = Date.now(), seconds = false): string {
  if (!end) return "No end date";
  const ms = end - now;
  if (ms <= 0) return "Ended";
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / 60_000), s = Math.floor((ms % 60_000) / 1000);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return seconds ? `${m}m ${s}s` : m ? `${m}m` : "Under 1m";
}
export function lastPlayed(t: Tablet, today = dateKey()): string {
  if (!t.lastViewDate) return "Never";
  if (t.lastViewDate === today) return "Today";
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (t.lastViewDate === dateKey(y)) return "Yesterday";
  const d = new Date(`${t.lastViewDate}T00:00:00`);
  return Number.isNaN(d.getTime()) ? t.lastViewDate : fmtDate(d.getTime());
}
export const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((v) => {
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheets running it as a formula
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\r\n");
}
export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([type === "text/csv" ? `\uFEFF${text}` : text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
