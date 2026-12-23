import { Copy, Download, ExternalLink } from "lucide-react";
import { useMemo } from "react";
import type { Campaign } from "../lib/domain";
import { QUIET, qrPath, qrPng, qrRows, qrSvg } from "../lib/qr";
import { scanLink, source } from "../lib/source";
import { messageOf, useStore } from "../lib/store";
import { Dialog } from "./ui";

export function QrImage({ text, color = "#000000", label }: { text: string; color?: string; label: string }) {
  const { d, n } = useMemo(() => { const r = qrRows(text); return { d: qrPath(r), n: r.length + QUIET * 2 }; }, [text]);
  return <svg className="qr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff" /><path d={d} fill={color} /></svg>;
}
export function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 50) || "code";
export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
/** An address on this computer cannot be opened by a phone. */
const local = () => /^(localhost|127\.|\[::1\])/.test(location.hostname);

export function QrDialog({ campaign: c, onClose }: { campaign: Pick<Campaign, "id" | "name" | "checkoutUrl">; onClose(): void }) {
  const { toast } = useStore(), url = scanLink(c.id), name = `qr-${slug(c.name)}`;
  return <Dialog title={`QR code for ${c.name}`} onClose={onClose} footer={<>
    <button className="btn" onClick={() => saveBlob(`${name}.svg`, new Blob([qrSvg(url)], { type: "image/svg+xml" }))}><Download />SVG</button>
    <button className="btn btn-primary" onClick={() => { qrPng(url).then((b) => saveBlob(`${name}.png`, b)).catch((e) => toast(messageOf(e), true)); }}><Download />Download PNG</button></>}>
    <div className="qr-box"><QrImage text={url} label={`QR code for ${c.name}`} /></div>
    <dl className="facts sum"><dt>Opens</dt><dd>{c.checkoutUrl}</dd><dt>Counted at</dt><dd>{url}</dd></dl>
    <div className="filters" style={{ margin: "14px 0 0" }}><button className="btn" onClick={() => { navigator.clipboard.writeText(url).then(() => toast("Tracked link copied"), () => toast("The link could not be copied. Select it above instead.", true)); }}><Copy />Copy link</button><a className="btn" href={url} target="_blank" rel="noreferrer"><ExternalLink />Test it</a></div>
    <p className="hint" style={{ marginTop: 14 }}>Every scan is counted, then the person goes on to what it opens. You can change that later without making a new code.
      {source.kind === "demo" ? " This is the demo, so scans from a phone are not counted here. Codes made in the live panel are counted from any phone." : local() && " This address is on your computer, so a phone cannot open it."}</p>
  </Dialog>;
}
