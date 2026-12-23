import { addDuration, DAY, dateKey, HOUR, NO_TARGET, type AppData, type Campaign, type Unit } from "./domain";

/** Invented records for trying the panel. Nothing here comes from the live database. */
export function demoData(now = Date.now()): AppData {
  const key = (ago: number) => dateKey(new Date(now - ago * DAY));
  const plays = [148, 131, 0, 164, 97, 122, 0, 156, 88, 141, 109, 173, 64, 0, 137, 118, 152, 0, 93, 126, 145, 71, 112];
  const nums = [3, 7, 9, 12, 14, 18, 21, 22, 27, 31, 34, 36, 41, 2, 5, 7, 11, 13, 16, 19, 24, 26, 30];
  const tablets = plays.map((p, i) => ({
    id: `${i < 13 ? "hyd" : "blr"}-cab-${String(nums[i]).padStart(3, "0")}`,
    isAdmin: i === 0, todayViews: p || 60 + i * 3, lastViewDate: p ? key(0) : i === 17 ? "" : key(1 + (i % 4)),
  }));
  tablets.push({ id: "user1", isAdmin: true, todayViews: 12, lastViewDate: key(0) });
  const ids = tablets.map((t) => t.id);
  const areas = [
    { id: "area-hitec", name: "HITEC City", devices: ids.slice(0, 6) },
    { id: "area-gachi", name: "Gachibowli", devices: ids.slice(4, 9) },
    { id: "area-begum", name: "Begumpet", devices: ids.slice(9, 12) },
    { id: "area-indira", name: "Indiranagar", devices: ids.slice(13, 18) },
    { id: "area-kora", name: "Koramangala", devices: ids.slice(17, 22) },
  ];
  const clip = (n: string) => `${globalThis.location?.origin ?? "https://demo.test"}/demo/${n}.mp4`;
  const c = (id: string, name: string, clips: string[], areaIds: string[], startAgo: number, value: number, unit: Unit, totalViews: number, target = NO_TARGET, isActive = true): Campaign => {
    const startDate = now - startAgo, videoUrls = clips.map(clip);
    return { id, name, videoUrls, videoUrl: videoUrls[0], areaIds, areaId: areaIds[0], durationValue: value, durationUnit: unit, isActive, createdAt: startDate, startDate, endDate: addDuration(startDate, value, unit), totalViews, targetViews: target, checkoutUrl: "" };
  };
  return {
    tablets, areas,
    campaigns: [
      c("demo-tyre", "Monsoon tyre check", ["tyres"], ["area-hitec", "area-gachi"], 5 * DAY, 2, "weeks", 6420, 15000),
      c("demo-dental", "Dental clinic opening", ["dental"], ["area-indira"], 6 * DAY + 4 * HOUR, 1, "weeks", 3184, 4000),
      c("demo-tiffin", "Office tiffin plans", ["tiffin", "coffee"], ["all"], 3 * DAY, 1, "months", 8097),
      c("demo-coffee", "Weekday filter coffee", ["coffee"], ["area-kora", "area-indira"], 2 * DAY, 10, "days", 2256, 9000),
      c("demo-coach", "JEE coaching admissions", ["coaching"], ["area-begum"], 9 * DAY, 3, "weeks", 5000, 5000),
      c("demo-gym", "Gym joining week", ["gym"], ["area-hitec"], 4 * DAY, 2, "weeks", 1870, NO_TARGET, false),
      c("demo-saree", "Wedding saree edit", ["saree"], ["area-begum", "area-gachi"], 12 * DAY, 1, "weeks", 7315, 7500),
      c("demo-eye", "Free eye check camp", ["dental"], ["all"], 24 * DAY, 10, "days", 11260),
      c("demo-flats", "Two-bed flats site visit", ["flats"], ["area-retired"], DAY, 12, "days", 0, 6000),
    ],
  };
}
