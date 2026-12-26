import { creativeId, linkOf, type Campaign, type Tablet } from "./domain";

/** How one ad came to one tablet. Times are the server's, in milliseconds; 0 means not yet, or not known. */
export interface Arrival {
  tabletId: string; campaignId: string; videoId: string; /** It no longer plays there. */ gone: boolean;
  /** Added in the panel for this tablet, and the tablet's last contact before it heard of it. */
  sentAt: number; lastAt: number;
  /** The tablet got the list, began the download, had the whole video, and first showed it. */
  seenAt: number; startedAt: number; gotAt: number; shownAt: number;
  bytes: number; tries: number; network: string; problem: string; failing: boolean;
  /** Another ad was on the screen when this one was ready. */ busy: boolean;
  /** False for ads that were on the tablet before its app kept these times. */ known: boolean;
}
export interface Arrivals { now: number; rows: Arrival[] }
export type Stage = "playing" | "moving" | "issue" | "stopped" | "unknown";
export interface Step { label: string; at: number; /** Milliseconds since the step before. */ took: number | null; /** Its timer is running. */ live: boolean }
export interface Told { stage: Stage; label: string; /** From added to playing, or to now while it is on its way. */ total: number | null; steps: Step[]; reasons: string[]; issue: { text: string; fix: string } | null }

/** The first app that reports these times. */
export const TIMES_APP = "2.1.3";
const SEC = 1000, MIN = 60_000;

/** A length of time in words, such as "24 s" or "2 min 39 s". */
export function took(ms: number): string {
  const s = Math.max(0, Math.round(ms / SEC));
  if (s < 1) return "under 1 s";
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24), two = (a: string, n: number, b: string) => (n ? `${a} ${n} ${b}` : a);
  return m < 60 ? two(`${m} min`, s % 60, "s") : h < 24 ? two(`${h} hr`, m % 60, "min") : two(`${d} ${d === 1 ? "day" : "days"}`, h % 24, "hr");
}
/** A time to the second. The date is there only when it is not today. */
export function clock(ms: number, now = Date.now()): string {
  const d = new Date(ms), t = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  return d.toDateString() === new Date(now).toDateString() ? t : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${t}`;
}
const size = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

const ISSUES: Record<string, { text: string; fix: string; was: string }> = {
  OFFLINE: { text: "The internet stopped during the download, or the video's website did not answer.", fix: "The tablet tries again by itself. Check its Wi-Fi or mobile data if this stays.", was: "the internet stopped or the video's website did not answer" },
  NOT_VIDEO: { text: "The link does not open a video file.", fix: "Edit the campaign and use a direct link to an MP4 file.", was: "the link did not open a video file" },
  NO_SPACE: { text: "The tablet does not have enough free space.", fix: "Delete apps or files on the tablet. It then tries again by itself.", was: "the tablet did not have enough free space" },
  HTTP: { text: "The video's website refused the download.", fix: "Open the link in a private browser window. If it does not play there, the file is not public or was moved.", was: "the video's website refused it" },
  PLAY: { text: "This tablet cannot play this video.", fix: "Save the video as MP4 (H.264), at most 1920 x 1080, and add it again.", was: "the tablet could not play the file" },
};
const oldApp = (t: Tablet | undefined) => !!t?.appVersion && t.appVersion.localeCompare(TIMES_APP, "en", { numeric: true }) < 0;

/** Everything the panel says about one ad on one tablet. */
export function tell(a: Arrival, t: Tablet | undefined, now: number): Told {
  const away = !!t && linkOf(t, now) !== "Online", bad = a.failing ? ISSUES[a.problem] : undefined, reasons: string[] = [];
  const marks: [string, number][] = [["Added in the panel", a.sentAt], ["Reached the tablet", a.seenAt], ["Downloaded", a.gotAt], ["First played", a.shownAt]];
  const none = (label: string, why: string): Told => ({ stage: "unknown", label, total: null, steps: [], reasons: [why], issue: null });
  if (!a.sentAt) return none("Times not recorded", "This ad was added before the panel kept these times.");
  if (!a.known) return none("Times not recorded", `This ad was already on the tablet before its app was updated to ${TIMES_APP}.`);
  const blind = !!a.seenAt && !a.gotAt && !a.failing && oldApp(t), over = !!a.shownAt || a.gone || blind;
  const steps: Step[] = []; let last = 0, waiting = false;
  for (const [label, at] of marks) {
    if (at) { steps.push({ label, at, took: last ? at - last : null, live: false }); last = at; }
    else { const live = !over && !waiting; steps.push({ label, at: 0, took: live ? Math.max(0, now - last) : null, live }); waiting = true; }
  }
  // Why each part took as long as it did. Only what the tablet and the server really know.
  const reach = a.seenAt - a.sentAt;
  if (a.seenAt && reach > 30 * SEC) reasons.push(`Reached the tablet after ${took(reach)}: the tablet had no contact with the panel. It was switched off, the app was closed or it had no internet.${a.lastAt ? ` It was last heard from at ${clock(a.lastAt, now)}.` : ""}`);
  if (a.gotAt) {
    const load = a.gotAt - (a.startedAt || a.gotAt), queue = a.startedAt ? a.startedAt - a.seenAt : 0, speed = load > 0 ? a.bytes / (load / SEC) : 0;
    if (!a.startedAt) reasons.push("No download was needed: the video was already on the tablet.");
    if (queue > 5 * SEC) reasons.push(`The download waited ${took(queue)} for other ads to load first.`);
    if (a.tries > 1) reasons.push(`The download took ${took(load)} and ${a.tries} tries${ISSUES[a.problem] ? `, because ${ISSUES[a.problem].was}` : ""}.`);
    else if (a.startedAt) {
      const slow = load > 20 * SEC, why = !slow || !a.bytes ? "" : speed < 1e6 ? " The internet was slow." : " The file is large. A smaller one arrives sooner.";
      reasons.push(`The download took ${took(load)}${a.bytes ? ` for ${size(a.bytes)}` : ""}${a.network ? ` over ${a.network}` : ""}${a.bytes && load >= SEC ? `, ${(speed / 1e6).toFixed(1)} MB a second` : ""}.${why}`);
    }
  }
  if (a.shownAt && a.shownAt - a.gotAt > 3 * SEC) reasons.push(a.busy ? `It then waited ${took(a.shownAt - a.gotAt)} for the ad on the screen to end.` : `It then waited ${took(a.shownAt - a.gotAt)}, because the ads were not on the screen: the settings were open, the screen was off or another app was in front.`);
  const total = a.shownAt ? a.shownAt - a.sentAt : over ? null : Math.max(0, now - a.sentAt), base = { steps, reasons, total };
  if (bad && !a.gone) return { ...base, stage: "issue", label: a.shownAt ? "Stopped playing" : "Problem", issue: bad };
  if (a.shownAt) return { ...base, stage: "playing", label: a.gone ? "Played" : "Playing", issue: null };
  if (a.gone) return { ...base, stage: "stopped", label: "Never played", issue: null, reasons: [...reasons, "The campaign stopped, or the tablet left its area, before the ad could play."] };
  if (blind) return { ...base, stage: "unknown", label: "On the tablet", issue: null, reasons: [...reasons, `This tablet has app ${t!.appVersion}. The exact download and play times need app ${TIMES_APP}.`] };
  if (away) return { ...base, stage: "issue", label: "Tablet offline", issue: { text: t!.lastSeenAt ? `The tablet was last heard from at ${clock(t!.lastSeenAt, now)}.` : "The app on this tablet has not reported yet.", fix: "Check that it is switched on, the Qwick Ads app is open and it has internet. The ad then arrives by itself." } };
  if (!a.seenAt) return { ...base, stage: "moving", label: "Waiting for the tablet", issue: null, reasons: [now - a.sentAt > 30 * SEC ? "Tablets look for new ads every 10 seconds. This one has not asked yet, so its internet may be away or its app closed." : "Tablets look for new ads every 10 seconds."] };
  if (!a.gotAt) return { ...base, stage: "moving", label: "Downloading", issue: null, reasons: now - a.seenAt > 2 * MIN ? [...reasons, "This is taking long. The file is large, the internet is slow or other ads are loading first."] : reasons };
  return { ...base, stage: "moving", label: "Ready to play", issue: null, reasons: [...reasons, a.busy ? "It starts when the ad on the screen ends." : "It starts as soon as the ads are on the screen."] };
}
const RANK: Record<Stage, number> = { issue: 0, moving: 1, playing: 2, unknown: 3, stopped: 4 };
/** Problems first, then ads on their way, then the newest. */
export const inOrder = <T extends { a: Arrival; told: Told }>(xs: T[]): T[] => [...xs].sort((x, y) => RANK[x.told.stage] - RANK[y.told.stage] || y.a.sentAt - x.a.sentAt || x.a.tabletId.localeCompare(y.a.tabletId, "en", { numeric: true }));
/** The usual time from added to playing: the middle one, so a single tablet that was off does not change it. */
export function usual(rows: Arrival[]): number | null {
  const all = rows.filter((a) => a.known && a.sentAt && a.shownAt).map((a) => a.shownAt - a.sentAt).sort((x, y) => x - y), n = all.length;
  return n ? (all[(n - 1) >> 1] + all[n >> 1]) / 2 : null;
}

/** Example times for the demo, always the same for the same ad and tablet. */
export function demoArrivals(campaigns: Campaign[], tablets: Tablet[], covers: (c: Campaign, t: Tablet) => boolean, now = Date.now()): Arrivals {
  const rows = campaigns.flatMap((c) => tablets.filter((t) => t.paired && covers(c, t)).flatMap((t) => c.videoUrls.filter(Boolean).map((url, i): Arrival => {
    const videoId = creativeId(url), n = parseInt(creativeId(`${t.id}/${c.id}/${videoId}`).slice(1), 16), bytes = 6e6 + (parseInt(videoId.slice(1), 16) % 18) * 1e6, mobile = t.network !== "Wi-Fi";
    const sentAt = c.startDate, late = n % 9 === 0, slow = n % 7 === 0, seenAt = sentAt + (late ? 31 * MIN + (n % 40) * SEC : 2000 + (n % 8000)), startedAt = seenAt + 300 + i * 200, gotAt = startedAt + Math.round(bytes / (slow ? 4e5 : mobile ? 1.6e6 : 4e6)) * SEC, shownAt = gotAt + 700 + (n % 12) * SEC;
    const gone = !c.isActive || (c.endDate > 0 && c.endDate < now), old = oldApp(t) && t.appVersion < "2";
    const r = { tabletId: t.id, campaignId: c.id, videoId, gone, sentAt, lastAt: late ? sentAt - 14 * MIN : 0, seenAt, startedAt, gotAt, shownAt, bytes, tries: 1, network: t.network || "4G", problem: "", failing: false, busy: true, known: true };
    if (old) return { ...r, startedAt: 0, gotAt: 0, shownAt: 0, bytes: 0, tries: 0, network: "" };
    return n % 23 === 5 ? { ...r, gotAt: 0, shownAt: 0, bytes: 0, tries: 3, problem: "HTTP", failing: true } : r;
  })));
  return { now, rows };
}
