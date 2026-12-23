export type Unit = "hours" | "days" | "weeks" | "months";
export type Status = "Running" | "Paused" | "Target reached" | "Expired";
export const UNITS: Unit[] = ["hours", "days", "weeks", "months"];
export const STATUSES: Status[] = ["Running", "Paused", "Target reached", "Expired"];

/** One in-cab tablet. The document id is its username. */
export interface Tablet { id: string; isAdmin: boolean; todayViews: number; lastViewDate: string }
export interface Area { id: string; name: string; devices: string[] }
export interface Campaign {
  id: string; name: string;
  videoUrls: string[]; videoUrl: string;
  areaIds: string[]; areaId: string;
  durationValue: number; durationUnit: Unit;
  isActive: boolean;
  createdAt: number; startDate: number; endDate: number;
  totalViews: number; targetViews: number; checkoutUrl: string;
}
export interface AppData { tablets: Tablet[]; areas: Area[]; campaigns: Campaign[] }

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
  name: string; videoUrls: string[]; areaIds: string[];
  durationValue: number; durationUnit: Unit; target: number | null;
}
export function videoUrlError(raw: string): string | null {
  const s = raw.trim();
  if (!s) return "Enter a video link";
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? null : "Link must start with https://";
  } catch { return "Enter a full link, starting with https://"; }
}
function draftFields(d: CampaignDraft) {
  const videoUrls = d.videoUrls.map((u) => u.trim());
  const areaIds = d.areaIds.includes("all") ? ["all"] : d.areaIds;
  return {
    name: d.name.trim(), videoUrls, videoUrl: videoUrls[0], areaIds, areaId: areaIds[0],
    targetViews: d.target ?? NO_TARGET,
  };
}
export function newCampaign(d: CampaignDraft, now = Date.now()): Campaign {
  return {
    id: crypto.randomUUID(), ...draftFields(d), checkoutUrl: "", isActive: true, totalViews: 0,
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

export const readTablet = (id: string, r: Raw): Tablet => ({
  id, isAdmin: r.isAdmin === true, todayViews: Math.max(0, num(r.todayViews)), lastViewDate: str(r.lastViewDate),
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
  };
}

export const fmt = (n: number) => n.toLocaleString("en-IN");
export const fmtDate = (ms: number) => ms ? new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Not recorded";
export const fmtDateTime = (ms: number) => ms ? new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Not recorded";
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
