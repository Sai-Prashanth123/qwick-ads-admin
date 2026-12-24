import { cleanLink, linkError, type AppData } from "./domain";

type Known = Pick<AppData, "codes" | "campaigns">;
/**
 * The page a QR code leads to, from the text inside its picture. The ad then shows our own code to the same page, because
 * only a code that passes through the panel can be counted.
 */
export function linkFromQr(text: string, data: Known, origin = location.origin): { link: string } | { error: string } {
  const s = text.trim(), own = ownCode(s, origin);
  if (own) {
    const code = data.codes.find((c) => c.id === own.id), c = data.campaigns.find((x) => x.id === own.id), to = code ? code.target : c && (c.adLinks[own.ad] || c.checkoutUrl);
    return to && /^https?:/i.test(to) ? { link: to } : { error: "This Qwick Ads code does not open a web page. Type the link instead." };
  }
  if (/^upi:/i.test(s)) return { error: "This is a UPI payment code. It is read by the payment app itself, so its scans cannot be counted. Use a link to the shop or its payment page." };
  if (/^(tel|mailto|smsto|sms|wifi|geo|begin:vcard|mecard)[:;]?/i.test(s)) return { error: "This code does not open a web page. Use a code with a web link, or type the link." };
  if (/\s/.test(s) || linkError(s) || !s) return { error: "This code holds text, not a web link. Type the link instead." };
  return { link: cleanLink(s) };
}
function ownCode(s: string, origin: string) {
  try { const u = new URL(s), m = /^\/q\/([^/]+)\/?$/.exec(u.pathname); return m && (u.origin === origin || u.hostname === "admin.qwickads.com") ? { id: decodeURIComponent(m[1]), ad: u.searchParams.get("a") ?? "" } : null; } catch { return null; }
}
/** Finds the QR code in a picture. Photos are tried in a few sizes, because very large and very small codes are easy to miss. */
export async function readQr(file: Blob): Promise<string | null> {
  const img = await picture(file), { default: jsQR } = await import("jsqr"), big = Math.max(img.width, img.height);
  for (const side of [...new Set([Math.min(big, 1000), Math.min(big, 1800), 500, big * 3 <= 1000 ? big * 3 : 700])]) {
    const k = side / big, pad = Math.round(side * 0.06), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const cv = Object.assign(document.createElement("canvas"), { width: w + pad * 2, height: h + pad * 2 }), g = cv.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, pad, pad, w, h); // see-through pictures and codes without a margin need the white
    const r = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
    if (r) return r.binaryData.length ? new TextDecoder().decode(new Uint8Array(r.binaryData)) : r.data;
  }
  return null;
}
function picture(file: Blob): Promise<HTMLImageElement> {
  return new Promise((ok, no) => {
    const i = new Image(), u = URL.createObjectURL(file), end = () => setTimeout(() => URL.revokeObjectURL(u), 5000);
    i.onload = () => { end(); if (i.width) ok(i); else no(new Error("This picture has no size. Use a PNG or JPG.")); };
    i.onerror = () => { end(); no(new Error("This file is not a picture. Use a PNG or JPG of the QR code.")); };
    i.src = u;
  });
}
