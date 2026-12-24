import { describe, expect, it } from "vitest";
import { demoData } from "./demo";
import { adCodes, campaignPatch, creativeId, newCampaign, type CampaignDraft } from "./domain";
import { linkFromQr } from "./qrread";
import { campaignScans } from "./stats";

const data = demoData(), at = "https://admin.qwickads.com", of = (s: string) => linkFromQr(s, data, at), meals = data.campaigns.find((c) => c.id === "demo-tiffin")!;
describe("an uploaded QR code", () => {
  it.each([["https://brand.in/menu?a=1#b", "https://brand.in/menu?a=1#b"], [" brand.in/x ", "https://brand.in/x"], ["https://wa.me/919876543210", "https://wa.me/919876543210"],
    [`${at}/q/demomenu`, "https://example.com/menu"], [`${at}/q/demo-tiffin?a=${creativeId(meals.videoUrls[1])}`, "https://example.com/filter-coffee"], [`${at}/q/demo-tiffin`, "https://example.com/tiffin"]])("%s leads to %s", (s, link) => expect(of(s)).toEqual({ link }));
  it.each([["upi://pay?pa=shop@upi", /UPI/], ["tel:+919876543210", /web page/], ["WIFI:S:x;P:y;;", /web page/], ["BEGIN:VCARD\nN:x", /web page/], ["hello there", /text/], ["", /text/], [`${at}/q/gone`, /does not open/], [`${at}/q/democall`, /does not open/], ["javascript:alert(1)", /text/]])("%s is explained", (s, e) => expect((of(s) as { error: string }).error).toMatch(e as RegExp));
});
describe("a link for each ad", () => {
  const draft: CampaignDraft = { name: "A", videoUrls: ["https://x.in/1.mp4", " https://x.in/2.mp4 "], adLinks: ["one.in", ""], areaIds: ["all"], durationValue: 1, durationUnit: "days", target: null, link: "all.in" };
  const c = newCampaign(draft);
  it("stays with its ad, and the others use the campaign's", () => {
    expect(adCodes(c).map((a) => [a.n, a.opens])).toEqual([[1, "https://one.in"], [2, "https://all.in"]]);
    const moved = { ...c, ...campaignPatch(c, { ...draft, videoUrls: [...draft.videoUrls].reverse(), adLinks: ["", "one.in"] }) };
    expect(adCodes(moved).find((a) => a.url.endsWith("1.mp4"))!.opens).toBe("https://one.in");
    expect(campaignPatch(c, { ...draft, adLinks: ["", ""] }).adLinks).toEqual({});
  });
  it("adds all ads up", () => {
    expect(campaignScans([], { a: 120, b: 80, c: 50 })).toEqual({ total: 250, ads: 250, other: 0 });
    expect(campaignScans(data.days.filter((d) => d.campaignId === meals.id), data.adScans[meals.id]).other).toBe(0);
  });
});
