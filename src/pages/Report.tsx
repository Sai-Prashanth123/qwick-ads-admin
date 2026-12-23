import { Link2, Pencil, Play, Plus, QrCode, Printer, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCampaignActions } from "../components/campaign-actions";
import { Columns, dayPoints } from "../components/charts";
import { Player } from "../components/Player";
import { host, QrDialog, QrImage } from "../components/qr";
import { Brand, ThemeSwitch } from "../components/Shell";
import { CampaignStatus, Dialog, Empty, Menu, VideoThumb } from "../components/ui";
import { ago, areaNames, areasOf, clientDevice, coversAll, dateKey, DAY, fmt, fmtDateTime, linkOf, mapUrl, plural, progress, reach, timeLeft, type Area, type Campaign, type ClientDevice } from "../lib/domain";
import { scanLink, source, type Report as ReportData } from "../lib/source";
import { creatives, dayKeys, fileName, fmtRate, perDay, scanRate, sum, type Day } from "../lib/stats";
import { messageOf, useData, useNow, useStore } from "../lib/store";
import { LinkTag } from "./Tablets";

/** The tablets a campaign plays on. This is what the client sees, so positions are approximate. */
function Devices({ devices, areas, now }: { devices: ClientDevice[]; areas: Area[]; now: number }) {
  const [all, setAll] = useState(false), rank = { Online: 0, Offline: 1, "Not reporting": 2 };
  const rows = [...devices].sort((a, b) => rank[linkOf(a, now)] - rank[linkOf(b, now)] || a.id.localeCompare(b.id, "en", { numeric: true })), online = rows.filter((d) => linkOf(d, now) === "Online").length;
  return <section className="panel flush"><div className="sec-head pad"><h2>Tablets</h2><span className="muted">{rows.length ? `${online} of ${rows.length} online now` : ""}</span></div>
    {rows.length ? <table className="cards"><thead><tr><th>Tablet</th><th>Status</th><th>Last active</th><th>Area</th><th>Location</th></tr></thead><tbody>{(all ? rows : rows.slice(0, 8)).map((d) => <tr key={d.id}><td className="main name-cell"><span className="name">{d.id}</span><small>{d.model || "Model not reported"}</small></td><td data-l="Status"><LinkTag t={d} now={now} /></td><td data-l="Last active">{ago(d.lastSeenAt, now)}</td><td data-l="Area">{areasOf(d.id, areas).map((a) => a.name).join(", ") || <span className="muted">Not in an area</span>}</td><td data-l="Location">{d.lat !== null && d.lng !== null ? <a href={mapUrl(d.lat, d.lng)} target="_blank" rel="noreferrer">See on map</a> : <span className="muted">Not reported</span>}</td></tr>)}</tbody></table> : <p className="muted pad">No tablet is showing this campaign yet.</p>}
    {rows.length > 8 && <p className="pad no-print"><button className="link" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length} tablets`}</button></p>}
    {rows.some((d) => d.lat !== null) && <p className="hint pad">Locations are the last known position, rounded to about 1 km.</p>}</section>;
}

function Body({ c, areas, devices, days, onAdd, onRemove }: { c: Campaign; areas: Area[]; devices: ClientDevice[]; days: Day[]; onAdd?(): void; onRemove?(url: string): void }) {
  const [watch, setWatch] = useState<string | null>(null);
  const today = dateKey(), span30 = Math.min(30, Math.max(7, Math.ceil((Date.now() - c.startDate) / DAY) + 1));
  const { keys, plays, vids, scans } = useMemo(() => { const keys = dayKeys(span30); return { keys, plays: perDay(days, keys, "plays"), vids: creatives([c], days, []).filter((x) => x.url || x.plays), scans: sum(days, "scans") }; }, [c, days, span30, today]);
  const most = Math.max(1, ...vids.map((x) => x.plays)), counted = sum(days, "plays");
  const now = useNow(1000), p = progress(c), names = areaNames(c, areas);
  const span = c.endDate - c.startDate, gone = c.endDate && span > 0 ? Math.min(100, Math.max(0, ((now - c.startDate) / span) * 100)) : null;
  const clips = c.videoUrls.filter(Boolean).map((u, i) => ({ key: `${i}-${u}`, url: u, title: fileName(u), note: `Ad ${i + 1} of ${c.videoUrls.length}` }));
  return <>
    <section className="panel stage" aria-label="Results">
      <div className="stage-main">
        <p className="muted">Recorded plays</p><p className="big">{fmt(c.totalViews)}</p>
        {p !== null ? <div className="goal"><div className="bar"><i style={{ width: `${p}%` }} /></div><p>{Math.floor(p)}% of the {fmt(c.targetViews)} target. {c.totalViews >= c.targetViews ? "Target reached." : `${fmt(c.targetViews - c.totalViews)} to go.`}</p></div>
          : <p className="muted goal">No target was set for this campaign.</p>}
        <dl className="kpis three"><div><dt>Status</dt><dd><CampaignStatus c={c} now={now} /></dd></div><div><dt>Time left</dt><dd>{timeLeft(c.endDate, now, true)}</dd></div><div><dt>Tablets</dt><dd>{fmt(devices.length)}</dd></div></dl>
      </div>
      {clips.length > 0 && <div className="stage-side"><h2>What passengers see</h2><Player clips={clips} /></div>}
    </section>
    <div className="two">
      <section className="panel"><div className="sec-head"><h2>Ads in this campaign</h2>{onAdd && <button className="btn no-print" onClick={onAdd}><Plus />Add ad</button>}</div>{vids.length ? <ul className="rows top-clips">{vids.map((x) => <li key={x.key}><VideoThumb url={x.url} /><div><span className="name">{x.name}</span><div className="rail" aria-hidden><i style={{ width: `${(x.plays / most) * 100}%` }} /></div></div><b>{fmt(x.plays)} <small>{x.plays === 1 ? "play" : "plays"}</small></b>{x.url && <span className="btns no-print"><button className="icon-btn" aria-label={`Watch ${x.name}`} onClick={() => setWatch(x.url)}><Play /></button>{onRemove && <button className="icon-btn" aria-label={`Remove ${x.name}`} title={c.videoUrls.length < 2 ? "A campaign needs at least one ad" : undefined} disabled={c.videoUrls.length < 2} onClick={() => onRemove(x.url)}><Trash2 /></button>}</span>}</li>)}</ul> : <p className="muted">This campaign has no ads.</p>}
        {!counted && c.totalViews > 0 && <p className="hint" style={{ marginTop: 10 }}>These plays were recorded before plays were counted for each ad.</p>}</section>
      <section className="panel"><div className="sec-head"><h2>QR code</h2></div>{c.checkoutUrl ? <div className="qr-row"><QrImage text={scanLink(c.id)} label={`QR code for ${c.name}`} /><dl><div><dt>Scans</dt><dd>{fmt(scans)}</dd></div><div><dt>Scans per 1,000 plays</dt><dd>{fmtRate(scanRate(scans, counted))}</dd></div><div><dt>Opens</dt><dd className="site"><a href={c.checkoutUrl} target="_blank" rel="noreferrer">{host(c.checkoutUrl)}</a></dd></div></dl></div> : <p className="muted">This campaign has no link, so there is no QR code to scan.</p>}</section>
    </div>
    {counted > 0 && <section className="panel"><Columns title="Plays by day" unit="plays" points={dayPoints(keys, plays, today)} /></section>}
    <div className="two">
      <section className="panel"><div className="sec-head"><h2>Schedule</h2></div>
        {gone !== null && <div className="goal"><div className="bar"><i style={{ width: `${gone}%` }} /></div><p className="muted">{Math.floor(gone)}% of the scheduled time has passed</p></div>}
        <dl className="facts"><dt>Started</dt><dd>{fmtDateTime(c.startDate)}</dd><dt>{c.endDate && now > c.endDate ? "Ended" : "Ends"}</dt><dd>{c.endDate ? fmtDateTime(c.endDate) : "No end date"}</dd><dt>Created</dt><dd>{fmtDateTime(c.createdAt)}</dd></dl>
      </section>
      <section className="panel"><div className="sec-head"><h2>Where it plays</h2></div>{coversAll(c) ? <p>All tablets ({fmt(devices.length)} registered)</p>
        : <ul className="rows">{names.map((n, i) => { const a = areas.find((x) => x.id === c.areaIds[i]); return <li key={i}><span className={a ? "name" : "muted"}>{n}</span><span className="muted">{a ? plural(a.devices.length, "tablet") : ""}</span></li>; })}</ul>}</section>
    </div>
    <Devices devices={devices} areas={areas} now={now} />
    {watch && <Dialog wide title="Ad preview" onClose={() => setWatch(null)}><VideoThumb url={watch} controls /></Dialog>}
  </>;
}

export function CampaignReport() {
  const { id } = useParams(), data = useData(), { toast, run, confirm } = useStore(), go = useNavigate();
  const act = useCampaignActions(() => go("/campaigns", { replace: true })), [link, setLink] = useState<string | null>(null), [code, setCode] = useState(false);
  const c = data.campaigns.find((x) => x.id === id), days = useMemo(() => data.days.filter((d) => d.campaignId === id), [data.days, id]);
  if (!c) return <Empty title="Campaign not found" action={<Link className="btn" to="/campaigns">See all campaigns</Link>}>It may have been deleted.</Empty>;
  const copy = async () => {
    const url = `${location.origin}/report/${encodeURIComponent(c.id)}`;
    try { await navigator.clipboard.writeText(url); toast(source.kind === "demo" ? "Link copied. Demo links open only in this browser." : "Client link copied"); } catch { setLink(url); }
  };
  return <>
    <div className="page-head"><div><Link className="crumb no-print" to="/campaigns">Campaigns</Link><h1>{c.name}</h1></div>
      <span className="no-print filters" style={{ margin: 0 }}><button className="btn" onClick={() => act.edit(c)}><Pencil />Edit</button>{c.checkoutUrl && <button className="btn" onClick={() => setCode(true)}><QrCode />QR code</button>}<button className="btn" onClick={() => print()}><Printer />Print or save PDF</button><button className="btn btn-primary" onClick={() => void copy()}><Link2 />Copy client link</button><Menu label="More actions" items={act.items(c, true)} /></span></div>
    {!reach(c.areaIds, data).length && <div className="notice bad no-print"><span>This campaign reaches no tablets. Choose an area that has tablets in it.</span><button className="btn" onClick={() => act.edit(c)}>Choose areas</button></div>}
    <Body c={c} areas={data.areas.map((a) => ({ ...a, devices: reach([a.id], data) }))} devices={data.tablets.filter((t) => reach(c.areaIds, data).includes(t.id)).map(clientDevice)} days={days} onAdd={() => act.addAd(c)} onRemove={async (url) => {
      const videoUrls = c.videoUrls.filter((u) => u !== url);
      if (await confirm({ title: "Remove this ad?", action: "Remove ad", danger: true, body: `${fileName(url)} stops playing in cabs. The plays it already has stay in the report.` })) void run(() => source.patchCampaign(c.id, { videoUrls, videoUrl: videoUrls[0] }), "Ad removed");
    }} />
    {act.dialogs}{code && <QrDialog campaign={c} onClose={() => setCode(false)} />}{link && <Dialog title="Client link" onClose={() => setLink(null)}><p style={{ marginBottom: 10 }}>Copy this link and send it to the client.</p><input readOnly autoFocus style={{ width: "100%" }} value={link} onFocus={(e) => e.target.select()} aria-label="Client link" /></Dialog>}
  </>;
}

export function PublicReport() {
  const { id = "" } = useParams();
  const [r, setR] = useState<ReportData | null>(), [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { setError(null); source.report(id).then(setR).catch((e) => setError(messageOf(e))); }, [id]);
  // Keeps a report left open on a client's screen up to date.
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) source.report(id).then(setR).catch(() => {}); }, 5 * 60_000); return () => clearInterval(t); }, [load, id]);
  useEffect(() => { document.title = r ? `${r.campaign.name} report | Qwick Ads` : "Campaign report | Qwick Ads"; }, [r]);
  return <div className="public"><header className="public-top"><Brand /><div className="public-end no-print"><ThemeSwitch />{r && <button className="btn" onClick={() => print()}><Printer />Print or save PDF</button>}</div></header>
    {error ? <Empty title="The report could not be loaded" action={<button className="btn btn-primary" onClick={load}>Try again</button>}>{error}</Empty>
      : r === undefined ? <div className="skel" role="status" aria-label="Loading"><i /><i /><i /></div>
      : r === null ? <Empty title="Report not found">This campaign may have been removed. Ask your Qwick Ads contact for a new link.</Empty>
      : <main style={{ padding: 0 }}><h1 style={{ marginBottom: 24 }}>{r.campaign.name}</h1><Body c={r.campaign} areas={r.areas} devices={r.devices} days={r.days} /></main>}</div>;
}
