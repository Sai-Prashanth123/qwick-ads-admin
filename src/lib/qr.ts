import qrcode from "qrcode-generator";

/** Rows of dark and light squares. Text is stored as UTF-8, so Hindi or Telugu scans correctly. */
export function qrRows(text: string): boolean[][] {
  qrcode.stringToBytes = (s: string) => [...new TextEncoder().encode(s)];
  const q = qrcode(0, "M");
  q.addData(text, "Byte"); q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => q.isDark(y, x)));
}
/** Scanners need a clear margin of four squares. */
export const QUIET = 4;
export function qrPath(rows: boolean[][]): string {
  let d = "";
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x]) { let w = 1; while (r[x + w]) w++; d += `M${x + QUIET} ${y + QUIET}h${w}v1h-${w}z`; x += w; } });
  return d;
}
const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function qrSvg(text: string, color = "#000000", label = ""): string {
  const rows = qrRows(text), n = rows.length + QUIET * 2, h = n + (label ? 5 : 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${h}" width="${n * 20}" height="${h * 20}"><rect width="${n}" height="${h}" fill="#fff"/><path shape-rendering="crispEdges" fill="${esc(color)}" d="${qrPath(rows)}"/>${label ? `<text x="${n / 2}" y="${n + 1.4}" text-anchor="middle" font-family="Instrument Sans Variable,Arial,sans-serif" font-weight="600" font-size="${Math.min(2.8, (n - 4) / (label.length * 0.56)).toFixed(2)}" fill="#0b1622">${esc(label)}</text>` : ""}</svg>`;
}
export async function qrPng(text: string, color?: string, label?: string): Promise<Blob> {
  const img = new Image(), url = URL.createObjectURL(new Blob([qrSvg(text, color, label)], { type: "image/svg+xml" }));
  try {
    img.src = url; await img.decode();
    const scale = Math.max(1, Math.ceil(1200 / img.naturalWidth)), c = document.createElement("canvas");
    c.width = img.naturalWidth * scale; c.height = img.naturalHeight * scale;
    const g = c.getContext("2d")!; g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The picture could not be made. Try the SVG instead."))), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}
/** Contrast with white, where 21 is black. Pale codes do not scan. */
export function onWhite(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.05);
}

export type Kind = "link" | "whatsapp" | "call" | "upi" | "map" | "wifi" | "text";
type Fields = Record<string, string>;
/** An Indian mobile without its code gets 91 in front. */
function phone(raw: string): string | null {
  const d = raw.replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10 && !raw.trim().startsWith("+")) return /^[6-9]/.test(d) ? `91${d}` : null;
  return d.length >= 11 && d.length <= 15 ? d : null;
}
const wifi = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
/** What the code should hold, or what is wrong and in which field. */
export function qrText(kind: Kind, f: Fields, linkCheck: (s: string) => string | null, clean: (s: string) => string): { text: string } | { field: string; error: string } {
  const v = (k: string) => (f[k] ?? "").trim(), bad = (field: string, error: string) => ({ field, error }), e = encodeURIComponent;
  if (kind === "link") { const err = v("url") ? linkCheck(v("url")) : "Enter a web address"; return err ? bad("url", err) : { text: clean(v("url")) }; }
  if (kind === "whatsapp" || kind === "call") {
    const p = phone(v("phone"));
    if (!p) return bad("phone", v("phone") ? "Enter a 10-digit mobile number, or start with + and the country code" : "Enter a phone number");
    return { text: kind === "call" ? `tel:+${p}` : `https://wa.me/${p}${v("message") ? `?text=${e(v("message"))}` : ""}` };
  }
  if (kind === "upi") {
    if (!/^[\w.-]{2,}@[a-z][a-z0-9.-]+$/i.test(v("vpa"))) return bad("vpa", v("vpa") ? "A UPI ID looks like shop@bank" : "Enter a UPI ID");
    if (!v("payee")) return bad("payee", "Enter the name customers should see");
    const amount = v("amount");
    if (amount && !(/^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) > 0)) return bad("amount", "Enter an amount such as 499, or leave it empty");
    return { text: `upi://pay?pa=${v("vpa")}&pn=${e(v("payee"))}${amount ? `&am=${Number(amount).toFixed(2)}` : ""}&cu=INR${v("note") ? `&tn=${e(v("note"))}` : ""}` };
  }
  if (kind === "map") return v("place") ? { text: `https://www.google.com/maps/search/?api=1&query=${e(v("place"))}` } : bad("place", "Enter the shop name and address");
  if (kind === "wifi") {
    if (!v("ssid")) return bad("ssid", "Enter the network name");
    const pw = f.password ?? "";
    if (pw && pw.length < 8) return bad("password", "Wi-Fi passwords have at least 8 characters");
    return { text: `WIFI:T:${pw ? "WPA" : "nopass"};S:${wifi(v("ssid"))};${pw ? `P:${wifi(pw)};` : ""};` };
  }
  if (!v("text")) return bad("text", "Enter the text to show");
  return v("text").length > 300 ? bad("text", "Keep it under 300 characters so the code stays easy to scan") : { text: v("text") };
}
