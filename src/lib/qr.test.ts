import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { cleanLink, linkError } from "./domain";
import { onWhite, QUIET, qrRows, qrSvg, qrText, type Kind } from "./qr";

/** Draws the code as a picture and reads it back with a real scanner. */
function scan(text: string): string | undefined {
  const rows = qrRows(text), px = 4, n = (rows.length + QUIET * 2) * px, img = new Uint8ClampedArray(n * n * 4).fill(255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (rows[Math.floor(y / px) - QUIET]?.[Math.floor(x / px) - QUIET]) img.set([0, 0, 0, 255], (y * n + x) * 4);
  const r = jsQR(img, n, n); return r ? new TextDecoder().decode(new Uint8Array(r.binaryData)) : undefined;
}
const make = (k: Kind, f: Record<string, string>) => qrText(k, f, linkError, cleanLink);
const ok: [Kind, Record<string, string>, string][] = [
  ["link", { url: "brand.in/menu" }, "https://brand.in/menu"],
  ["whatsapp", { phone: "98765 43210", message: "Hi & hello" }, "https://wa.me/919876543210?text=Hi%20%26%20hello"],
  ["whatsapp", { phone: "+91 98765-43210" }, "https://wa.me/919876543210"],
  ["call", { phone: "09876543210" }, "tel:+919876543210"],
  ["upi", { vpa: "shop@okbank", payee: "Ravi & Sons", amount: "499" }, "upi://pay?pa=shop@okbank&pn=Ravi%20%26%20Sons&am=499.00&cu=INR"],
  ["map", { place: "MG Road, Bengaluru" }, "https://www.google.com/maps/search/?api=1&query=MG%20Road%2C%20Bengaluru"],
  ["wifi", { ssid: "Cafe;1", password: 'pa"ss,word' }, 'WIFI:T:WPA;S:Cafe\\;1;P:pa\\"ss\\,word;;'],
  ["wifi", { ssid: "Open" }, "WIFI:T:nopass;S:Open;;"],
  ["text", { text: "दिवाली छूट २०% ₹" }, "दिवाली छूट २०% ₹"],
];
describe("QR codes", () => {
  it.each(ok)("%s %j is right and scans", (k, f, want) => { const r = make(k, f); expect(r).toEqual({ text: want }); expect(scan(want)).toBe(want); });
  it("scans a campaign address and long text", () => { for (const t of ["https://admin.qwickads.com/q/3f0c9a52-8a57-4d2e-9d53-0a3d8c1f7f11", "x".repeat(300)]) expect(scan(t)).toBe(t); });
  it.each([["link", {}, "url"], ["link", { url: "javascript:alert(1)" }, "url"], ["call", { phone: "12345" }, "phone"], ["call", { phone: "1234567890" }, "phone"], ["upi", { vpa: "shop", payee: "A" }, "vpa"], ["upi", { vpa: "a.b@bank", payee: "A", amount: "0" }, "amount"], ["upi", { vpa: "a.b@bank" }, "payee"], ["wifi", { ssid: "a", password: "short" }, "password"], ["text", { text: "x".repeat(301) }, "text"]] as [Kind, Record<string, string>, string][])("%s %j points at %s", (k, f, field) => expect(make(k, f)).toMatchObject({ field }));
  it("cannot carry markup in the label", () => expect(qrSvg("a", "#000000", "<script>&")).not.toContain("<script>"));
  it("knows which colours are too pale", () => { expect(onWhite("#000000")).toBeCloseTo(21); expect(onWhite("#5b18c9")).toBeGreaterThan(4.5); expect(onWhite("#ffff00")).toBeLessThan(2); });
});
