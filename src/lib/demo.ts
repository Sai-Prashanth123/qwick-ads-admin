import { addDuration, creativeId, DAY, dateKey, HOUR, NO_TARGET, readHealth, sumPlays, type AppData, type Campaign, type Tablet, type Unit } from "./domain";
import type { Day } from "./stats";

/** Shares out a whole number by weight, so the parts always add up to it. */
function split(total: number, weights: number[]): number[] {
  const all = weights.reduce((a, b) => a + b, 0);
  let run = 0, given = 0;
  return weights.map((w) => { run += w; const upto = all ? Math.round((total * run) / all) : 0, n = upto - given; given = upto; return n; });
}
const BUSY = [2, 1, 1, 1, 2, 4, 8, 14, 20, 21, 17, 13, 12, 12, 11, 12, 15, 20, 24, 23, 18, 13, 8, 4];
/** Minutes since each demo tablet last reported. Tablets not listed have never reported. */
const SEEN = [1, 2, 1530, 1, 3, 2, 2890, 4, 1, 2, 96, 1, 3, 4400, 2, 1, 4, undefined, 2, 41, 1, 130, 3, 2];
const PLACES = [[17.4483, 78.3741], [17.4512, 78.3808], [17.4435, 78.3772], [17.4561, 78.3719], [17.4401, 78.3489], [17.4458, 78.3601], [17.4322, 78.3407], [17.4376, 78.3352], [17.4289, 78.3448], [17.4447, 78.4664], [17.4391, 78.4732], [17.4502, 78.4598], [17.4062, 78.4691], [12.9784, 77.6408], [12.9719, 77.6412], [12.9832, 77.6389], [12.9752, 77.6493], [12.9698, 77.6331], [12.9352, 77.6245], [12.9279, 77.6271], [12.9411, 77.6202], [12.9345, 77.6101], [12.9916, 77.5712], [17.4239, 78.4138]];
const MODELS = ["Lenovo Tab M8", "Samsung Galaxy Tab A7 Lite", "Lenovo Tab M8", "Realme Pad Mini"], ANDROID = ["11", "13", "11", "12"];
/** Demo tablets keep reporting while the panel is open, as real ones would. */
export function demoBeat(ts: Tablet[], now = Date.now()): Tablet[] {
  return ts.map((t, i) => { const at = now - ((i % 4) + 0.5) * 60_000; return t.charging && t.lastSeenAt ? { ...t, lastSeenAt: at, locationAt: at } : t; });
}

/** Invented records for trying the panel. Nothing here comes from the live database. */
export function demoData(now = Date.now()): AppData {
  const key = (ago: number) => dateKey(new Date(now - ago * DAY));
  const plays = [148, 131, 0, 164, 97, 122, 0, 156, 88, 141, 109, 173, 64, 0, 137, 118, 152, 0, 93, 126, 145, 71, 112];
  const nums = [3, 7, 9, 12, 14, 18, 21, 22, 27, 31, 34, 36, 41, 2, 5, 7, 11, 13, 16, 19, 24, 26, 30];
  const health = (i: number) => {
    const m = SEEN[i];
    if (m === undefined) return readHealth();
    const at = now - m * 60_000;
    return readHealth({ lastSeenAt: at, model: MODELS[i % 4], androidVersion: ANDROID[i % 4], appVersion: i % 7 === 3 ? "1.9.4" : "2.0.1", network: i % 5 === 2 ? "3G" : "4G", battery: m > 30 ? 9 + (i % 5) * 4 : 58 + ((i * 17) % 42), charging: m < 30, lat: PLACES[i][0], lng: PLACES[i][1], locationAt: at, accuracy: 8 + (i % 5) * 6, locationState: "ok" });
  };
  const tablets: Tablet[] = plays.map((p, i) => ({
    id: `${i < 13 ? "hyd" : "blr"}-cab-${String(nums[i]).padStart(3, "0")}`,
    isAdmin: i === 0, paired: i !== 17, pin: i === 17 ? "" : "2580", todayViews: p || 60 + i * 3, lastViewDate: p ? key(0) : i === 17 ? "" : key(1 + (i % 4)), ...health(i),
  }));
  tablets.push({ id: "user1", isAdmin: true, paired: true, pin: "2580", todayViews: 12, lastViewDate: key(0), ...health(23) });
  const ids = tablets.map((t) => t.id);
  const areas = [
    { id: "area-hitec", name: "HITEC City", devices: ids.slice(0, 6) },
    { id: "area-gachi", name: "Gachibowli", devices: ids.slice(4, 9) },
    { id: "area-begum", name: "Begumpet", devices: ids.slice(9, 12) },
    { id: "area-indira", name: "Indiranagar", devices: ids.slice(13, 18) },
    { id: "area-kora", name: "Koramangala", devices: ids.slice(17, 22) },
  ];
  const clip = (n: string) => `${globalThis.location?.origin ?? "https://demo.test"}/demo/${n}.mp4`;
  const c = (id: string, name: string, clips: string[], areaIds: string[], startAgo: number, value: number, unit: Unit, totalViews: number, link: string, target = NO_TARGET, isActive = true): Campaign => {
    const startDate = now - startAgo, videoUrls = clips.map(clip);
    return { id, name, videoUrls, videoUrl: videoUrls[0], areaIds, areaId: areaIds[0], durationValue: value, durationUnit: unit, isActive, createdAt: startDate, startDate, endDate: addDuration(startDate, value, unit), totalViews, targetViews: target, checkoutUrl: link && `https://example.com/${link}`, adLinks: {} };
  };
  const campaigns = [
      c("demo-tyre", "Highway Tyre House", ["tyres"], ["area-hitec", "area-gachi"], 5 * DAY, 2, "weeks", 6420, "tyres", 15000),
      c("demo-dental", "Lakeview Dental Clinic", ["dental"], ["area-indira"], 6 * DAY + 4 * HOUR, 1, "weeks", 3184, "dental", 4000),
      c("demo-tiffin", "Annapurna Meals", ["tiffin", "coffee"], ["all"], 3 * DAY, 1, "months", 8097, "tiffin"),
      c("demo-coffee", "Corner Filter Coffee", ["coffee"], ["area-kora", "area-indira"], 2 * DAY, 10, "days", 2256, "coffee", 9000),
      c("demo-coach", "Rank One JEE Classes", ["coaching"], ["area-begum"], 9 * DAY, 3, "weeks", 5000, "jee", 5000),
      c("demo-gym", "Ironyard Gym", ["gym"], ["area-hitec"], 4 * DAY, 2, "weeks", 1870, "", NO_TARGET, false),
      c("demo-saree", "Silk Thread Sarees", ["saree"], ["area-begum", "area-gachi"], 12 * DAY, 1, "weeks", 7315, "sarees", 7500),
      c("demo-eye", "Clear Sight Eye Care", ["dental"], ["all"], 24 * DAY, 10, "days", 11260, "eye-camp"),
      c("demo-flats", "Greenfield Homes", ["flats"], ["area-retired"], DAY, 12, "days", 0, "flats", 6000),
  ];
  // The two ads of Annapurna Meals lead to different pages.
  const meals = campaigns.find((x) => x.id === "demo-tiffin")!; meals.adLinks = { [creativeId(meals.videoUrls[1])]: "https://example.com/filter-coffee" };
  const scans: [string, number, string][] = [["demo-tiffin", 3, "Android"], ["demomenu", 11, "Android"], ["demo-coffee", 26, "iPhone"], ["demo-tiffin", 41, "Android"], ["democall", 95, "Android"], ["demo-tyre", 130, "Android"], ["demomenu", 210, "iPhone"], ["demo-dental", 340, "Android"]];
  const recent = scans.map(([codeId, m, device], i) => ({ id: 100 - i, codeId, at: now - m * 60_000, device, ...(codeId.startsWith("demo-") ? { videoId: creativeId(campaigns.find((c) => c.id === codeId)!.videoUrl), tabletId: ids[i] } : {}) }));
  const codes: AppData["codes"] = [
    { id: "demomenu", name: "Counter card, Annapurna Meals", kind: "link", fields: { url: "example.com/menu" }, target: "https://example.com/menu", createdAt: now - 6 * DAY, scans: 84 },
    { id: "democall", name: "Tyre house phone sticker", kind: "call", fields: { phone: "98765 43210" }, target: "tel:+919876543210", createdAt: now - 4 * DAY, scans: 19 },
  ];
  const days = demoDays(campaigns, sumPlays(tablets, key(0)), now);
  const adScans: AppData["adScans"] = {};
  days.forEach((d) => Object.entries(d.adScans).forEach(([v, n]) => { const by = adScans[d.campaignId] ??= {}; by[v] = (by[v] ?? 0) + n; }));
  return { codes, recent, lastScans: Object.fromEntries([...recent].reverse().flatMap((s) => [[s.codeId, s.at], ...("videoId" in s ? [[`${s.codeId}/${s.videoId}`, s.at]] : [])])), tablets, areas, campaigns, days, adScans, mapsKey: "" };
}

/** Day by day figures that add up to each campaign's total, and to the tablets' plays today. */
function demoDays(campaigns: Campaign[], playedToday: number, now: number): Day[] {
  const share: Record<string, number> = { "demo-tyre": 20, "demo-dental": 12, "demo-tiffin": 45, "demo-coffee": 23 };
  const rate: Record<string, number> = { "demo-tyre": 7, "demo-dental": 21, "demo-tiffin": 9, "demo-coffee": 14, "demo-coach": 11, "demo-saree": 5, "demo-eye": 17 };
  const today = split(playedToday, campaigns.map((c) => share[c.id] ?? 0)), hour = new Date(now).getHours();
  return campaigns.flatMap((c, n) => {
    if (!c.totalViews) return [];
    const dates: Date[] = [], stop = Math.min(now, c.endDate, c.isActive ? now : now - DAY);
    for (const d = new Date(c.startDate); +d <= stop && dateKey(d) < dateKey(new Date(now)); d.setDate(d.getDate() + 1)) dates.push(new Date(d));
    const weight = dates.map((d, i) => [0.86, 1.02, 1.05, 1.08, 1.2, 1.26, 0.92][(d.getDay() + 6) % 7] * (0.92 + 0.17 * Math.abs(Math.sin((i + 1) * (n + 2)))));
    const plays = split(c.totalViews - today[n], weight);
    if (today[n]) { dates.push(new Date(now)); plays.push(today[n]); }
    const scans = split(Math.round((c.totalViews * (rate[c.id] ?? 0)) / 1000), plays.map((p, i) => p * (0.8 + 0.5 * Math.abs(Math.cos(i * 2.3 + n)))));
    return dates.map((d, i) => {
      const live = dateKey(d) === dateKey(new Date(now)), busy = BUSY.map((w, h) => (live && h > hour ? 0 : w * (0.85 + 0.3 * Math.abs(Math.sin(h * 1.7 + i + n)))));
      const per = split(plays[i], c.videoUrls.map((_, v) => (v ? 0.62 : 1)));
      return { date: dateKey(d), campaignId: c.id, plays: plays[i], scans: scans[i], videos: Object.fromEntries(c.videoUrls.map((u, v) => [creativeId(u), per[v]])), adScans: Object.fromEntries(split(scans[i], c.videoUrls.map((_, v) => (v ? 0.55 : 1))).map((n, v) => [creativeId(c.videoUrls[v]), n])), hours: split(plays[i], busy), scanHours: split(scans[i], busy) };
    });
  });
}
