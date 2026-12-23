import { describe, expect, it } from "vitest";
import * as d from "./domain";

const now = new Date(2026, 11, 23, 12).getTime();
const tab = (id: string, o: Partial<d.Tablet> = {}): d.Tablet => ({ id, isAdmin: false, todayViews: 5, lastViewDate: "2026-12-23", ...o });
const camp = (o: Record<string, unknown> = {}) => d.readCampaign("c", {
  name: "A", videoUrls: ["https://x.in/a.mp4"], areaIds: ["a1"], durationValue: 3, durationUnit: "days",
  createdAt: now - d.DAY, startDate: now - d.DAY, endDate: now + 2 * d.DAY, totalViews: 100, targetViews: d.NO_TARGET, ...o,
});
const draft = (o: Partial<d.CampaignDraft> = {}): d.CampaignDraft => ({ name: " B ", videoUrls: ["https://x.in/b.mp4"], areaIds: ["a1"], durationValue: 3, durationUnit: "days", target: null, ...o });

describe("plays", () => {
  it("shows the recorded count, never doubled", () => expect(d.playsToday(tab("t"), "2026-12-23")).toBe(5));
  it("ignores a count from an earlier day", () => expect(d.playsToday(tab("t", { lastViewDate: "2026-12-22" }), "2026-12-23")).toBe(0));
});
describe("status", () => {
  it("covers every state in order", () => {
    expect(d.statusOf(camp(), now)).toBe("Running");
    expect(d.statusOf(camp({ isActive: false }), now)).toBe("Paused");
    expect(d.statusOf(camp({ targetViews: 100 }), now)).toBe("Target reached");
    expect(d.statusOf(camp({ endDate: now - 1, isActive: false }), now)).toBe("Expired");
  });
  it("treats end date 0 as no end", () => expect(d.statusOf(camp({ endDate: 0 }), now)).toBe("Running"));
});
describe("target", () => {
  it.each([0, d.NO_TARGET])("%s means no target", (t) => expect(d.progress(camp({ targetViews: t }))).toBeNull());
  it("is capped at 100", () => { expect(d.progress(camp({ targetViews: 400 }))).toBe(25); expect(d.progress(camp({ targetViews: 50 }))).toBe(100); });
});
describe("dates", () => {
  it("clamps month ends", () => expect(new Date(d.addDuration(new Date(2027, 0, 31).getTime(), 1, "months")).getDate()).toBe(28));
  it("rejects bad durations", () => [0, -1, 1.5, NaN].forEach((v) => expect(() => d.addDuration(now, v, "days")).toThrow()));
  it("extends from now once ended, otherwise from the end", () => {
    expect(d.extendEnd(now - d.DAY, 1, "hours", now)).toBe(now + d.HOUR);
    expect(d.extendEnd(now + d.HOUR, 1, "hours", now)).toBe(now + 2 * d.HOUR);
  });
});
describe("saving a campaign", () => {
  it("edit leaves schedule, state and views alone", () => {
    const p = d.campaignPatch(camp(), draft());
    for (const k of ["startDate", "createdAt", "endDate", "isActive", "totalViews", "durationValue"]) expect(p).not.toHaveProperty(k);
    expect(p).toMatchObject({ name: "B", videoUrl: "https://x.in/b.mp4", areaId: "a1", targetViews: d.NO_TARGET });
  });
  it("a new duration counts from the original start", () => {
    const c = camp();
    expect(d.campaignPatch(c, draft({ durationValue: 5 })).endDate).toBe(d.addDuration(c.startDate, 5, "days"));
  });
  it("all tablets replaces specific areas", () => expect(d.newCampaign(draft({ areaIds: ["a1", "all"] }), now).areaIds).toEqual(["all"]));
  it("ids are unique", () => expect(d.newCampaign(draft()).id).not.toBe(d.newCampaign(draft()).id));
});
describe("reach", () => {
  const data = { tablets: [tab("t1"), tab("t2"), tab("t3")], areas: [{ id: "a1", name: "One", devices: ["t1", "t2"] }, { id: "a2", name: "Two", devices: ["t2", "gone"] }] };
  it("counts each registered tablet once", () => expect(d.reach(["a1", "a2"], data)).toEqual(["t1", "t2"]));
  it("all means all", () => expect(d.reach(["all"], data)).toHaveLength(3));
  it("names missing areas", () => expect(d.areaNames({ areaIds: ["a1", "zz"] }, data.areas)).toEqual(["One", "Deleted area"]));
});
describe("admin protection", () => {
  it("locks user1 and the last admin", () => {
    expect(d.lockReason(tab("User1"), [])).toMatch(/protected/);
    const a = tab("a", { isAdmin: true });
    expect(d.lockReason(a, [a, tab("b")])).toMatch(/only admin/);
    expect(d.lockReason(a, [a, tab("user1")])).toBeNull();
  });
});
describe("old records", () => {
  it("reads single video, single area and missing dates", () => {
    const c = d.readCampaign("x", { videoUrl: "https://x.in/v.mp4", areaId: "a9", endDate: now, durationValue: 2, durationUnit: "days" });
    expect(c).toMatchObject({ videoUrls: ["https://x.in/v.mp4"], areaIds: ["a9"], startDate: now - 2 * d.DAY, isActive: true });
  });
  it("survives an empty record", () => { expect(d.readCampaign("x", {}).areaIds).toEqual(["all"]); expect(d.readArea("x", {}).devices).toEqual([]); });
});
it("validates links", () => {
  expect(d.videoUrlError("https://x.in/a.mp4")).toBeNull();
  for (const bad of ["", "x.mp4", "javascript:alert(1)"]) expect(d.videoUrlError(bad)).not.toBeNull();
});
it("escapes CSV and formulas", () => expect(d.toCsv([["a,b", '=1+1', -3]])).toBe(`"a,b",'=1+1,-3`));
