import { Copy, Download, ExternalLink, Pencil, QrCode as QrIcon } from "lucide-react";
import { useMemo } from "react";
import { adCodes, plural, type AdCode, type Campaign } from "../lib/domain";
import { QUIET, qrPath, qrPng, qrRows, qrSvg } from "../lib/qr";
import { scanLink, source } from "../lib/source";
import { campaignScans, fileName } from "../lib/stats";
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

export interface Shown { name: string; /** The counted address inside the code. */ url: string; opens: string }
function useSave() {
  const { toast } = useStore();
  return {
    svg: (c: Shown) => saveBlob(`qr-${slug(c.name)}.svg`, new Blob([qrSvg(c.url)], { type: "image/svg+xml" })),
    png: (c: Shown) => { qrPng(c.url).then((b) => saveBlob(`qr-${slug(c.name)}.png`, b)).catch((e) => toast(messageOf(e), true)); },
    copy: (c: Shown) => { navigator.clipboard.writeText(c.url).then(() => toast("Tracked link copied"), () => toast("The link could not be copied. Select it above instead.", true)); },
  };
}
const where = () => source.kind === "demo" ? " This is the demo, so scans from a phone are not counted here. Codes made in the live panel are counted from any phone." : local() && " This address is on your computer, so a phone cannot open it.";
export function QrDialog({ code: c, onClose }: { code: Shown; onClose(): void }) {
  const save = useSave();
  return <Dialog title={`QR code for ${c.name}`} onClose={onClose} footer={<>
    <button className="btn" onClick={() => save.svg(c)}><Download />SVG</button>
    <button className="btn btn-primary" onClick={() => save.png(c)}><Download />Download PNG</button></>}>
    <div className="qr-box"><QrImage text={c.url} label={`QR code for ${c.name}`} /></div>
    <dl className="facts sum"><dt>Opens</dt><dd>{c.opens}</dd><dt>Counted at</dt><dd>{c.url}</dd></dl>
    <div className="filters" style={{ margin: "14px 0 0" }}><button className="btn" onClick={() => save.copy(c)}><Copy />Copy link</button><a className="btn" href={c.url} target="_blank" rel="noreferrer"><ExternalLink />Test it</a></div>
    <p className="hint" style={{ marginTop: 14 }}>Every scan is counted, then the person goes on to what it opens. You can change that later without making a new code.{where()}</p>
  </Dialog>;
}
export const adCode = (c: Campaign, a: AdCode): Shown => ({ name: `${c.name}, ad ${a.n}`, url: scanLink(c.id, a.id), opens: a.opens });
/** The QR code of every ad in a campaign. */
export function CampaignCodes({ campaign: c, onEdit, onClose }: { campaign: Campaign; onEdit?(): void; onClose(): void }) {
  const save = useSave(), { data } = useStore(), by = data?.adScans[c.id] ?? {}, ads = adCodes(c), { total } = campaignScans((data?.days ?? []).filter((d) => d.campaignId === c.id), by);
  return <Dialog wide title={`QR codes for ${c.name}`} onClose={onClose} footer={<>{onEdit && <button className="btn" onClick={onEdit}><Pencil />Change links</button>}<button className="btn btn-primary" onClick={onClose}>Done</button></>}>
    <p className="muted" style={{ marginBottom: 6 }}>{plural(total, "scan")} in this campaign, all ads together. Each ad shows its own code on the tablets.</p>
    <ul className="rows ad-codes">{ads.map((a) => { const x = adCode(c, a); return <li key={a.id}>
      {a.opens ? <span className="qr-tile"><QrImage text={x.url} label={`QR code for ad ${a.n}`} /></span> : <span className="qr-tile none"><QrIcon /></span>}
      <div><span className="name">{fileName(a.url)}</span><p>{a.opens ? <>Opens <a href={a.opens} target="_blank" rel="noreferrer">{host(a.opens)}</a></> : "No link yet, so this ad shows no code"}</p>{a.opens && <p>{plural(by[a.id] ?? 0, "scan")}</p>}</div>
      {a.opens && <span className="btns"><button className="btn" onClick={() => save.png(x)}><Download />PNG</button><button className="btn" onClick={() => save.svg(x)}>SVG</button><button className="icon-btn" aria-label={`Copy the link of ad ${a.n}`} title="Copy link" onClick={() => save.copy(x)}><Copy /></button><a className="icon-btn" aria-label={`Test the code of ad ${a.n}`} title="Test it" href={x.url} target="_blank" rel="noreferrer"><ExternalLink /></a></span>}
    </li>; })}</ul>
    {source.kind === "demo" || local() ? <p className="hint">{where()}</p> : null}
  </Dialog>;
}
