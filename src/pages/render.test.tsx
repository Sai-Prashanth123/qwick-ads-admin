import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeAll, expect, it, vi } from "vitest";
import { demoData } from "../lib/demo";
import { readTablet, type AppData } from "../lib/domain";

/** Renders each page to HTML with full and empty data, so a crash on load fails the build. */
let page: (el: ReactNode, url: string, data: AppData, path?: string) => string;
let P: Record<string, () => ReactNode>;
beforeAll(async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
  vi.stubGlobal("location", new URL("https://demo.test/"));
  const { Ctx } = await import("../lib/store");
  const noop = async () => true;
  page = (el, url, data, path = "*") => renderToString(
    <Ctx.Provider value={{ user: "Demo user", data, error: null, loading: false, updatedAt: Date.now(), refresh: async () => {}, run: noop, confirm: noop, toast() {}, prefs: { view: "table", rows: 10 }, setPrefs() {} }}>
      <MemoryRouter initialEntries={[url]}><Routes><Route path={path} element={el} /></Routes></MemoryRouter></Ctx.Provider>).replaceAll("<!-- -->", "");
  P = { ...(await import("./Dashboard")), ...(await import("./Campaigns")), ...(await import("./Tablets")), ...(await import("./Areas")), ...(await import("./Analytics")), ...(await import("./Settings")), ...(await import("./Report")), ...(await import("./QrCodes")) } as unknown as typeof P;
});
const empty: AppData = { tablets: [], areas: [], campaigns: [], days: [], codes: [], recent: [], lastScans: {}, adScans: {}, mapsKey: "" };
const cases: [string, string, string, string][] = [
  ["Dashboard", "/", "Campaigns and time left", "No campaigns yet"],
  ["Campaigns", "/campaigns", "Highway Tyre House", "No campaigns yet"],
  ["Campaigns", "/campaigns?view=grid", "Highway Tyre House", "No campaigns yet"],
  ["Tablets", "/tablets", "blr-cab-002", "No tablets yet"],
  ["Areas", "/areas?open=area-hitec", "HITEC City", "No areas yet"],
  ["Analytics", "/analytics?range=30", "8,097", "No campaigns to show"],
  ["Analytics", "/analytics?tab=videos", "tiffin.mp4", "No campaigns to show"],
  ["Analytics", "/analytics?tab=qr", "Add link", "No campaigns to show"],
  ["Analytics", "/analytics?tab=tablets", "Plays today by area", "No tablets yet"],
  ["Tablets", "/tablets?open=hyd-cab-003", "Open in Google Maps", "No tablets yet"],
  ["QrCodes", "/qr-codes", "Counter card, Annapurna Meals", "No QR codes yet"],
  ["Areas", "/areas?view=map", "5 of 6 tablets online", "No areas yet"],
  ["Settings", "/settings", "Reset demo data", "0 tablets"],
  ["Settings", "/settings", "Google Maps key", "0 tablets"],
  ["Analytics", "/analytics?tab=qr&range=30", "coffee.mp4", "No campaigns to show"],
  ["Analytics", "/analytics?tab=tablets", "Where the tablets are", "No tablets yet"],
  ["QrCodes", "/qr-codes", "Annapurna Meals, ad 2", "No QR codes yet"],
];
it.each(cases)("%s at %s renders with and without data", (name, url, full, none) => {
  const El = P[name];
  expect(page(<El />, url, demoData())).satisfy((h: string) => h.includes(full), full);
  expect(page(<El />, url, empty)).satisfy((h: string) => h.includes(none), none);
});
it("report shows the exact count, and says when a campaign is gone", () => {
  const El = P.CampaignReport;
  expect(page(<El />, "/campaigns/demo-tyre", demoData(), "/campaigns/:id")).toContain("6,420");
  expect(page(<El />, "/campaigns/nope", demoData(), "/campaigns/:id")).toContain("Campaign not found");
});
it("a report shows every ad's own scans, and their total", () => {
  const data = demoData(), id = "demo-tiffin", ads = data.adScans[id], total = Object.values(ads).reduce((a, b) => a + b, 0), h = page(<P.CampaignReport />, `/campaigns/${id}`, data, "/campaigns/:id");
  expect(Object.keys(ads)).toHaveLength(2);
  for (const n of [...Object.values(ads), total]) expect(h).toContain(`>${n}`);
  expect(h).toContain("example.com/filter-coffee"); expect(h).toContain("All ads together");
});
it("a tablet without an area or a position is not hidden", () => {
  const data = demoData(); data.tablets.push(readTablet("venky", { paired: true }, { lastSeenAt: Date.now(), locationState: "off" }));
  const list = page(<P.Areas />, "/areas", data); expect(list).toContain("Not in an area"); expect(list).toContain(">venky<"); expect(list).toContain("Choose an area");
  const map = page(<P.Areas />, "/areas?view=map", data); expect(map).toContain("Not on the map"); expect(map).toContain("Location switched off");
  expect(page(<P.Tablets />, "/tablets?view=map", data)).toContain("Location switched off");
  data.areas = []; data.tablets = data.tablets.slice(-1); expect(page(<P.Areas />, "/areas", data)).toContain(">venky<"); // the very first tablet, before any area exists
});
it("the QR code maker opens without signing in", async () => { const { QrMaker } = await import("./QrMaker"); expect(page(<QrMaker />, "/qr", empty)).toContain("UPI payment"); });
it("a missing area shows as deleted", () => expect(page(<P.CampaignReport />, "/campaigns/demo-flats", demoData(), "/campaigns/:id")).toContain("Deleted area"));
