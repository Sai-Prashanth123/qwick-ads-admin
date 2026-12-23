import { describe, expect, it } from "vitest";
import { demoData } from "./demo";
import { sumPlays, dateKey } from "./domain";
import * as s from "./stats";

const now = new Date(2026, 11, 23, 14, 30);
const day = (date: string, plays: number, o: Partial<s.Day> = {}): s.Day => ({ ...s.blankDay("c", date), plays, ...o });

it("video ids match the server's", () => { expect(s.creativeId("")).toBe("v811c9dc5"); expect(s.creativeId("a")).toBe("ve40c292c"); expect(s.creativeId("foobar")).toBe("vbf9cf968"); });
describe("ranges", () => {
  it("counts today as the last day", () => expect(s.dayKeys(3, 0, now)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23"]));
  it("crosses a new year", () => expect(s.dayKeys(3, 0, new Date(2027, 0, 1))).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]));
  it("fills days without plays with zero", () => expect(s.perDay([day("2026-12-23", 4), day("2026-12-23", 3)], ["2026-12-22", "2026-12-23"], "plays")).toEqual([0, 7]));
});
describe("comparison", () => {
  const hours = Array(24).fill(1);
  it("cuts yesterday at the current hour, because today is not over", () => expect(s.before([day("2026-12-22", 24, { hours })], 1, "plays", "", now)).toBe(15));
  it("is empty when the records do not go back far enough", () => { expect(s.before([day("2026-12-20", 9)], 7, "plays", "", now)).toBeNull(); expect(s.before([], 90, "plays", "", now)).toBeNull(); });
  it("never divides by zero", () => { expect(s.change(5, 0)).toBeNull(); expect(s.change(15, 10)).toBe(50); expect(s.scanRate(3, 0)).toBeNull(); expect(s.scanRate(3, 1000)).toBe(3); });
});
it("averages weekdays over the days that passed", () => {
  const hours = Array(24).fill(0); hours[9] = 10;
  const g = s.weekGrid([day("2026-12-16", 10, { hours }), day("2026-12-23", 10, { hours })], s.dayKeys(14, 0, now));
  expect(g[2][4]).toBe(10); expect(g.flat().reduce((a, b) => a + b)).toBe(10);
});
it("keeps plays of a video that was removed", () => {
  const c = { ...demoData().campaigns[0], id: "c", videoUrls: ["https://x.in/a.mp4"] };
  const rows = s.creatives([c], [day("2026-12-23", 9, { videos: { [s.creativeId("https://x.in/a.mp4")]: 6, vdeadbeef: 3 } })], []);
  expect(rows.map((r) => [r.name, r.plays, Math.round(r.share)])).toEqual([["a.mp4", 6, 67], ["Removed video", 3, 33]]);
});
it.each([0, 3, 9, 14, 23])("demo figures agree with each other at %i:00", (h) => {
  const at = new Date(2026, 11, 23, h, 5).getTime(), d = demoData(at);
  for (const c of d.campaigns) {
    const mine = d.days.filter((x) => x.campaignId === c.id);
    expect(s.sum(mine, "plays"), c.id).toBe(c.totalViews);
    for (const x of mine) { expect(x.hours.reduce((a, b) => a + b)).toBe(x.plays); expect(Object.values(x.videos).reduce((a, b) => a + b, 0)).toBe(x.plays); expect(x.scanHours.reduce((a, b) => a + b)).toBe(x.scans); expect(Math.min(x.plays, x.scans, ...x.hours, ...x.scanHours)).toBeGreaterThanOrEqual(0); }
  }
  const today = dateKey(new Date(at));
  expect(s.sum(d.days.filter((x) => x.date === today), "plays")).toBe(sumPlays(d.tablets, today));
});
