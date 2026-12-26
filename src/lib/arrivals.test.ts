import { describe, expect, it } from "vitest";
import { clock, demoArrivals, inOrder, tell, took, usual, type Arrival } from "./arrivals";
import { demoData } from "./demo";
import { reach, readTablet } from "./domain";

const T = new Date(2026, 11, 24, 19, 17, 13).getTime(), tab = (o = {}) => readTablet("cab", { paired: true }, { lastSeenAt: T, appVersion: "2.1.3", ...o });
const row = (o: Partial<Arrival> = {}): Arrival => ({ tabletId: "cab", campaignId: "c", videoId: "v00000001", gone: false, sentAt: T, lastAt: T - 5000, seenAt: T + 8000, startedAt: T + 8000, gotAt: T + 23_000, shownAt: T + 24_000, bytes: 30e6, tries: 1, network: "Wi-Fi", problem: "", failing: false, busy: false, known: true, ...o });
const words = (o: Partial<Arrival>, t = {}, now = T + 60_000) => { const x = tell(row(o), tab(t), now); return { ...x, why: x.reasons.join(" ") }; };

it("says lengths of time in words", () => {
  expect([0, 499, 1000, 59_400, 60_000, 159_000, 3600e3, 3900e3, 86400e3, 2 * 86400e3 + 7200e3].map(took)).toEqual(["under 1 s", "under 1 s", "1 s", "59 s", "1 min", "2 min 39 s", "1 hr", "1 hr 5 min", "1 day", "2 days 2 hr"]);
  expect(clock(T, T)).toMatch(/^7:17:13/); expect(clock(T, T + 86400e3)).toMatch(/^24 Dec, 7:17:13/);
});
it("a finished ad has the exact steps, their lengths and a total that adds up", () => {
  const x = words({}); expect(x.stage).toBe("playing"); expect(x.total).toBe(24_000); expect(x.steps.map((s) => s.took)).toEqual([null, 8000, 15_000, 1000]); expect(x.steps.reduce((n, s) => n + (s.took ?? 0), 0)).toBe(x.total); expect(x.steps.some((s) => s.live)).toBe(false);
  expect(x.why).toBe("The download took 15 s for 30 MB over Wi-Fi, 2.0 MB a second."); expect(x.issue).toBeNull();
});
describe("why it took that long", () => {
  it("no contact", () => { const w = words({ seenAt: T + 300e3, startedAt: T + 300e3, gotAt: T + 310e3, shownAt: T + 311e3, lastAt: T - 600e3 }, {}, T + 400e3).why; expect(w).toContain("after 5 min: the tablet had no contact"); expect(w).toMatch(/last heard from at 7:07:13/); });
  it("slow internet or a large file", () => { expect(words({ gotAt: T + 108e3, shownAt: T + 109e3, bytes: 20e6 }).why).toContain("The internet was slow."); expect(words({ gotAt: T + 108e3, shownAt: T + 109e3, bytes: 400e6 }).why).toContain("The file is large."); });
  it("waiting for other downloads, for the ad on the screen, or for the screen", () => { expect(words({ startedAt: T + 20e3 }).why).toContain("waited 12 s for other ads"); expect(words({ shownAt: T + 43e3, busy: true }).why).toContain("waited 20 s for the ad on the screen to end"); expect(words({ shownAt: T + 43e3 }).why).toContain("the ads were not on the screen"); });
  it("several tries, and a video that was already there", () => { expect(words({ tries: 3, problem: "OFFLINE" }).why).toContain("15 s and 3 tries, because the internet stopped"); expect(words({ startedAt: 0 }).why).toContain("already on the tablet"); });
});
it("while it is on its way only the current step counts, up to now", () => {
  const a = words({ seenAt: 0, startedAt: 0, gotAt: 0, shownAt: 0 }, {}, T + 6000); expect([a.label, a.total]).toEqual(["Waiting for the tablet", 6000]); expect(a.steps.map((s) => s.live)).toEqual([false, true, false, false]);
  const b = words({ gotAt: 0, shownAt: 0 }, {}, T + 20e3); expect(b.label).toBe("Downloading"); expect(b.steps[2]).toMatchObject({ live: true, took: 12_000 });
  expect(words({ shownAt: 0, busy: true }).why).toContain("starts when the ad on the screen ends");
});
it("problems say what is wrong and what to do", () => {
  for (const p of ["OFFLINE", "NOT_VIDEO", "NO_SPACE", "HTTP", "PLAY"]) { const x = words({ gotAt: 0, shownAt: 0, problem: p, failing: true }); expect(x.stage).toBe("issue"); expect(x.issue!.fix.length).toBeGreaterThan(20); }
  expect(words({ problem: "PLAY", failing: true }).label).toBe("Stopped playing"); expect(words({ problem: "HTTP", failing: false }).issue).toBeNull();
  const off = words({ seenAt: 0, startedAt: 0, gotAt: 0, shownAt: 0 }, {}, T + 3600e3); expect(off.label).toBe("Tablet offline"); expect(off.issue!.text).toContain("7:17:13");
});
it("never invents a time that is not known", () => {
  expect(words({ sentAt: 0 })).toMatchObject({ total: null, steps: [] }); expect(words({ known: false })).toMatchObject({ total: null, steps: [] });
  const old = words({ startedAt: 0, gotAt: 0, shownAt: 0 }, { appVersion: "2.1.2" }); expect(old).toMatchObject({ stage: "unknown", total: null }); expect(old.steps.some((s) => s.live)).toBe(false); expect(old.why).toContain("need app 2.1.3");
  const gone = words({ gone: true, shownAt: 0 }); expect(gone).toMatchObject({ label: "Never played", total: null }); expect(gone.steps.some((s) => s.live)).toBe(false);
});
it("shows problems first, and one slow tablet does not change the usual time", () => {
  const x = [row({ tabletId: "ok" }), row({ tabletId: "bad", failing: true, problem: "HTTP" }), row({ tabletId: "go", shownAt: 0 })].map((a) => ({ a, told: tell(a, tab(), T + 30e3) })); expect(inOrder(x).map((r) => r.a.tabletId)).toEqual(["bad", "go", "ok"]);
  expect(usual([row(), row(), row({ shownAt: T + 9e6 })])).toBe(24_000); expect(usual([row({ shownAt: 0 })])).toBeNull();
});
it("the demo has times for every ad, in order", () => {
  const d = demoData(), rows = demoArrivals(d.campaigns, d.tablets, (c, t) => reach(c.areaIds, d).includes(t.id)).rows; expect(rows.length).toBeGreaterThan(50);
  for (const a of rows) expect(a.sentAt < a.seenAt && (!a.gotAt || (a.seenAt <= a.startedAt && a.startedAt < a.gotAt && a.gotAt < a.shownAt))).toBe(true);
});
