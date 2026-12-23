import { Copy, ExternalLink, Mail, MessageCircle, Share2 } from "lucide-react";
import { statusOf, type Campaign } from "../lib/domain";
import { source } from "../lib/source";
import { useStore } from "../lib/store";
import { Dialog } from "./ui";

export const reportLink = (id: string) => `${location.origin}/report/${encodeURIComponent(id)}`;

/** Sends the client the link to their own report. It opens without an account. */
export function ShareDialog({ campaign: c, onClose }: { campaign: Campaign; onClose(): void }) {
  const { toast } = useStore(), url = reportLink(c.id), text = `${c.name}: live report of your Qwick Ads campaign\n${url}`, demo = source.kind === "demo", stuck = demo && !c.id.startsWith("demo-");
  const copy = () => navigator.clipboard.writeText(url).then(() => toast("Report link copied"), () => toast("The link could not be copied. Select it above instead.", true));
  return <Dialog title={`Share ${c.name}`} onClose={onClose} footer={<><a className="btn" href={url} target="_blank" rel="noreferrer"><ExternalLink />Open report</a><button className="btn btn-primary" onClick={() => void copy()}><Copy />Copy link</button></>}>
    <div className="stack">
      {demo && <div className="notice"><span>{stuck ? "You made this campaign in the demo, so the link opens only in this browser. To share it with a client, create the campaign in the live panel." : "This is an example campaign. The link opens a report with made-up numbers."}</span></div>}
      <label className="field"><span className="label">Report link</span><input readOnly value={url} onFocus={(e) => e.target.select()} /></label>
      <div className="filters" style={{ margin: 0 }}>
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp</a>
        <a className="btn" href={`mailto:?subject=${encodeURIComponent(`${c.name} campaign report`)}&body=${encodeURIComponent(text)}`}><Mail />Email</a>
        {"share" in navigator && <button className="btn" onClick={() => { navigator.share({ title: `${c.name} campaign report`, url }).catch(() => { /* closed without sharing */ }); }}><Share2 />More</button>}
      </div>
      <p className="hint">Anyone with the link can see this campaign's plays, scans, ads and tablets, and nothing else in the panel. It keeps up to date by itself{statusOf(c) === "Expired" ? "" : " while the campaign runs"}, and stops working if you delete the campaign.</p>
    </div></Dialog>;
}
