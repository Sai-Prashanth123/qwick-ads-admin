import { Link2, Pencil, Printer } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCampaignActions } from "../components/campaign-actions";
import { Player } from "../components/Player";
import { Brand, ThemeSwitch } from "../components/Shell";
import { CampaignStatus, Dialog, Empty, Menu } from "../components/ui";
import { areaNames, coversAll, fmt, fmtDateTime, plural, progress, reach, timeLeft, type Area, type Campaign } from "../lib/domain";
import { source, type Report as ReportData } from "../lib/source";
import { messageOf, useData, useNow, useStore } from "../lib/store";

const fileName = (u: string) => { try { return decodeURIComponent(new URL(u).pathname.split("/").pop() || u); } catch { return u; } };

function Body({ c, areas, tablets }: { c: Campaign; areas: Area[]; tablets: number | null }) {
  const now = useNow(1000), p = progress(c), names = areaNames(c, areas);
  const reached = coversAll(c) ? tablets : new Set(areas.filter((a) => c.areaIds.includes(a.id)).flatMap((a) => a.devices)).size;
  const span = c.endDate - c.startDate, gone = c.endDate && span > 0 ? Math.min(100, Math.max(0, ((now - c.startDate) / span) * 100)) : null;
  const clips = c.videoUrls.filter(Boolean).map((u, i) => ({ key: `${i}-${u}`, url: u, title: fileName(u), note: `Video ${i + 1} of ${c.videoUrls.length}` }));
  return <>
    <section className="panel stage" aria-label="Results">
      <div className="stage-main">
        <p className="muted">Recorded plays</p><p className="big">{fmt(c.totalViews)}</p>
        {p !== null ? <div className="goal"><div className="bar"><i style={{ width: `${p}%` }} /></div><p>{Math.floor(p)}% of the {fmt(c.targetViews)} target. {c.totalViews >= c.targetViews ? "Target reached." : `${fmt(c.targetViews - c.totalViews)} to go.`}</p></div>
          : <p className="muted goal">No target was set for this campaign.</p>}
        <dl className="kpis three"><div><dt>Status</dt><dd><CampaignStatus c={c} now={now} /></dd></div><div><dt>Time left</dt><dd>{timeLeft(c.endDate, now, true)}</dd></div><div><dt>Tablets</dt><dd>{reached === null ? "All" : fmt(reached)}</dd></div></dl>
      </div>
      {clips.length > 0 && <div className="stage-side"><h2>What passengers see</h2><Player clips={clips} /></div>}
    </section>
    <div className="two">
      <section className="panel"><div className="sec-head"><h2>Schedule</h2></div>
        {gone !== null && <div className="goal"><div className="bar"><i style={{ width: `${gone}%` }} /></div><p className="muted">{Math.floor(gone)}% of the scheduled time has passed</p></div>}
        <dl className="facts"><dt>Started</dt><dd>{fmtDateTime(c.startDate)}</dd><dt>{c.endDate && now > c.endDate ? "Ended" : "Ends"}</dt><dd>{c.endDate ? fmtDateTime(c.endDate) : "No end date"}</dd><dt>Created</dt><dd>{fmtDateTime(c.createdAt)}</dd></dl>
      </section>
      <section className="panel"><div className="sec-head"><h2>Where it plays</h2></div>{coversAll(c) ? <p>All tablets{tablets !== null && ` (${tablets} registered)`}</p>
        : <ul className="rows">{names.map((n, i) => { const a = areas.find((x) => x.id === c.areaIds[i]); return <li key={i}><span className={a ? "name" : "muted"}>{n}</span><span className="muted">{a ? plural(a.devices.length, "tablet") : ""}</span></li>; })}</ul>}</section>
    </div>
  </>;
}

export function CampaignReport() {
  const { id } = useParams(), data = useData(), { toast } = useStore(), go = useNavigate();
  const act = useCampaignActions(() => go("/campaigns", { replace: true })), [link, setLink] = useState<string | null>(null);
  const c = data.campaigns.find((x) => x.id === id);
  if (!c) return <Empty title="Campaign not found" action={<Link className="btn" to="/campaigns">See all campaigns</Link>}>It may have been deleted.</Empty>;
  const copy = async () => {
    const url = `${location.origin}/report/${encodeURIComponent(c.id)}`;
    try { await navigator.clipboard.writeText(url); toast(source.kind === "demo" ? "Link copied. Demo links open only in this browser." : "Client link copied"); } catch { setLink(url); }
  };
  return <>
    <div className="page-head"><div><Link className="crumb no-print" to="/campaigns">Campaigns</Link><h1>{c.name}</h1></div>
      <span className="no-print filters" style={{ margin: 0 }}><button className="btn" onClick={() => act.edit(c)}><Pencil />Edit</button><button className="btn" onClick={() => print()}><Printer />Print or save PDF</button><button className="btn btn-primary" onClick={() => void copy()}><Link2 />Copy client link</button><Menu label="More actions" items={act.items(c, true)} /></span></div>
    {!reach(c.areaIds, data).length && <div className="notice bad no-print"><span>This campaign reaches no tablets. Choose an area that has tablets in it.</span><button className="btn" onClick={() => act.edit(c)}>Choose areas</button></div>}
    <Body c={c} areas={data.areas.map((a) => ({ ...a, devices: reach([a.id], data) }))} tablets={data.tablets.length} />
    {act.dialogs}{link && <Dialog title="Client link" onClose={() => setLink(null)}><p style={{ marginBottom: 10 }}>Copy this link and send it to the client.</p><input readOnly autoFocus style={{ width: "100%" }} value={link} onFocus={(e) => e.target.select()} aria-label="Client link" /></Dialog>}
  </>;
}

export function PublicReport() {
  const { id = "" } = useParams();
  const [r, setR] = useState<ReportData | null>(), [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { setError(null); source.report(id).then(setR).catch((e) => setError(messageOf(e))); }, [id]);
  useEffect(load, [load]);
  useEffect(() => { document.title = r ? `${r.campaign.name} report | Qwick Ads` : "Campaign report | Qwick Ads"; }, [r]);
  return <div className="public"><header className="public-top"><Brand /><div className="public-end no-print"><ThemeSwitch />{r && <button className="btn" onClick={() => print()}><Printer />Print or save PDF</button>}</div></header>
    {error ? <Empty title="The report could not be loaded" action={<button className="btn btn-primary" onClick={load}>Try again</button>}>{error}</Empty>
      : r === undefined ? <div className="skel" role="status" aria-label="Loading"><i /><i /><i /></div>
      : r === null ? <Empty title="Report not found">This campaign may have been removed. Ask your Qwick Ads contact for a new link.</Empty>
      : <main style={{ padding: 0 }}><h1 style={{ marginBottom: 24 }}>{r.campaign.name}</h1><Body c={r.campaign} areas={r.areas} tablets={r.tablets} /></main>}</div>;
}
