import { Pencil, Play, Plus, QrCode, Printer, Share2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CampaignArrivals } from "../components/Arrivals";
import { useCampaignActions } from "../components/campaign-actions";
import { Columns, dayPoints } from "../components/charts";
import { Player } from "../components/Player";
import { ClientMap } from "../components/ClientMap";
import { host, QrImage } from "../components/qr";
import { Brand, ThemeSwitch } from "../components/Shell";
import { CampaignStatus, Dialog, Empty, Menu, VideoThumb } from "../components/ui";
import { adCodes, ago, areaNames, areasOf, coversAll, dateKey, DAY, fmt, fmtDateTime, linkOf, mapUrl, plural, progress, reach, timeLeft, type Area, type Campaign, type ClientDevice } from "../lib/domain";
import { scanLink, source, type Report as ReportData } from "../lib/source";
import { campaignScans, creatives, dayKeys, fileName, fmtRate, perDay, scanRate, sum, type Day } from "../lib/stats";
import { messageOf, useData, useNow, useStore } from "../lib/store";
import { LinkTag } from "./Tablets";

/** The tablets a campaign plays on, on a map and as a list. What the client sees is rounded, because anyone with the link can open it. */
function Devices({ devices, areas, now, mapsKey, rough }: { devices: ClientDevice[]; areas: Area[]; now: number; mapsKey: string; rough: boolean }) {
  const [all, setAll] = useState(false), rank = { Online: 0, Offline: 1, "Not reporting": 2 };
  const rows = [...devices].sort((a, b) => rank[linkOf(a, now)] - rank[linkOf(b, now)] || a.id.localeCompare(b.id, "en", { numeric: true })), online = rows.filter((d) => linkOf(d, now) === "Online").length;
  return <section className="panel flush"><div className="sec-head pad"><h2>Tablets</h2><span className="muted">{rows.length ? `${online} of ${rows.length} online now` : ""}</span></div>
    {rows.length > 0 && <ClientMap tablets={rows} mapsKey={mapsKey} now={now} rough={rough} />}
    {rows.length ? <table className="cards"><thead><tr><th>Tablet</th><th>Status</th><th>Last active</th><th>Area</th><th>Location</th></tr></thead><tbody>{(all ? rows : rows.slice(0, 8)).map((d) => <tr key={d.id}><td className="main name-cell"><span className="name">{d.id}</span><small>{d.model || "Model not reported"}</small></td><td data-l="Status"><LinkTag t={d} now={now} /></td><td data-l="Last active">{ago(d.lastSeenAt, now)}</td><td data-l="Area">{areasOf(d.id, areas).map((a) => a.name).join(", ") || <span className="muted">Not in an area</span>}</td><td data-l="Location">{d.lat !== null && d.lng !== null ? <><a href={mapUrl(d.lat, d.lng)} target="_blank" rel="noreferrer">See on map</a>{d.locationAt > 0 && <small className="when">{ago(d.locationAt, now)}</small>}</> : <span className="muted">Not reported</span>}</td></tr>)}</tbody></table> : <p className="muted pad">No tablet is showing this campaign yet.</p>}
    {rows.length > 8 && <p className="pad no-print"><button className="link" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length} tablets`}</button></p>}
    {rows.some((d) => d.lat !== null) && <p className="hint pad">{rough ? "Locations are the last ones the tablets reported, rounded to about 1 km. They update by themselves." : "You see exact locations. Clients who open the shared report see them rounded to about 1 km."}</p>}</section>;
}

function Body({ c, areas, devices, days, adScans, mapsKey, rough, onAdd, onRemove }: { c: Campaign; mapsKey: string; rough: boolean; adScans: Record<string, number>; areas: Area[]; devices: ClientDevice[]; days: Day[]; onAdd?(): void; onRemove?(url: string): void }) {
  const [watch, setWatch] = useState<string | null>(null);
  const today = dateKey(), span30 = Math.min(30, Math.max(7, Math.ceil((Date.now() - c.startDate) / DAY) + 1));
  const { keys, plays, vids } = useMemo(() => { const keys = dayKeys(span30); return { keys, plays: perDay(days, keys, "plays"), vids: creatives([c], days, []).filter((x) => x.url || x.plays) }; }, [c, days, span30, today]);
  const scans = campaignScans(days, adScans), codes = adCodes(c), removed = Object.entries(adScans).filter(([id]) => !codes.some((a) => a.id === id)).reduce((n, [, x]) => n + x, 0);
  const most = Math.max(1, ...vids.map((x) => x.plays)), counted = sum(days, "plays");
  const now = useNow(1000), slow = useNow(), p = progress(c), names = areaNames(c, areas);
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
      <section className="panel"><div className="sec-head"><h2>Ads in this campaign</h2>{onAdd && <button className="btn no-print" onClick={onAdd}><Plus />Add ad</button>}</div>{vids.length ? <ul className="rows top-clips">{vids.map((x) => <li key={x.key}><VideoThumb url={x.url} /><div><span className="name">{x.name}</span><div className="rail" aria-hidden><i style={{ width: `${(x.plays / most) * 100}%` }} /></div></div><b>{fmt(x.plays)} <small>{x.plays === 1 ? "play" : "plays"}</small>{(codes.some((a) => a.id === x.id && a.opens) || adScans[x.id] > 0) && <small className="ad-scans">{plural(adScans[x.id] ?? 0, "scan")}</small>}</b>{x.url && <span className="btns no-print"><button className="icon-btn" aria-label={`Watch ${x.name}`} onClick={() => setWatch(x.url)}><Play /></button>{onRemove && <button className="icon-btn" aria-label={`Remove ${x.name}`} title={c.videoUrls.length < 2 ? "A campaign needs at least one ad" : undefined} disabled={c.videoUrls.length < 2} onClick={() => onRemove(x.url)}><Trash2 /></button>}</span>}</li>)}</ul> : <p className="muted">This campaign has no ads.</p>}
        {!counted && c.totalViews > 0 && <p className="hint" style={{ marginTop: 10 }}>These plays were recorded before plays were counted for each ad.</p>}</section>
      <section className="panel"><div className="sec-head"><h2>QR scans</h2></div><p className="big">{fmt(scans.total)}</p><p className="muted">{codes.length > 1 ? "All ads together" : "Scans of this ad's code"}{scans.total > 0 && counted > 0 && `, ${fmtRate(scanRate(scans.total, counted))} for every 1,000 plays`}</p>
        <ul className="rows ad-codes">{codes.map((a) => <li key={a.id}>{a.opens ? <span className="qr-tile"><QrImage text={scanLink(c.id, a.id)} label={`QR code for ad ${a.n}`} /></span> : <span className="qr-tile none"><QrCode /></span>}<div><span className="name">{fileName(a.url)}</span><p>{a.opens ? <>Opens <a href={a.opens} target="_blank" rel="noreferrer">{host(a.opens)}</a></> : "No QR code"}</p></div><b>{fmt(adScans[a.id] ?? 0)} <small>{adScans[a.id] === 1 ? "scan" : "scans"}</small></b></li>)}
          {removed > 0 && <li><div><span className="name">Ads since removed</span></div><b>{fmt(removed)} <small>{removed === 1 ? "scan" : "scans"}</small></b></li>}{scans.other > 0 && <li><div><span className="name">Printed campaign code</span><p>Scans that do not name an ad</p></div><b>{fmt(scans.other)} <small>{scans.other === 1 ? "scan" : "scans"}</small></b></li>}</ul></section>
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
    {!rough && <CampaignArrivals c={c} />}
    <Devices devices={devices} areas={areas} now={slow} mapsKey={mapsKey} rough={rough} />
    {watch && <Dialog wide title="Ad preview" onClose={() => setWatch(null)}><VideoThumb url={watch} controls /></Dialog>}
  </>;
}

export function CampaignReport() {
  const { id } = useParams(), data = useData(), { run, confirm } = useStore(), go = useNavigate();
  const act = useCampaignActions(() => go("/campaigns", { replace: true }));
  const c = data.campaigns.find((x) => x.id === id), days = useMemo(() => data.days.filter((d) => d.campaignId === id), [data.days, id]);
  if (!c) return <Empty title="Campaign not found" action={<Link className="btn" to="/campaigns">See all campaigns</Link>}>It may have been deleted.</Empty>;
  return <>
    <div className="page-head"><div><Link className="crumb no-print" to="/campaigns">Campaigns</Link><h1>{c.name}</h1></div>
      <span className="no-print filters" style={{ margin: 0 }}><button className="btn" onClick={() => act.edit(c)}><Pencil />Edit</button><button className="btn" onClick={() => act.codes(c)}><QrCode />QR codes</button><button className="btn" onClick={() => print()}><Printer />Print or save PDF</button><button className="btn btn-primary" onClick={() => act.share(c)}><Share2 />Share</button><Menu label="More actions" items={act.items(c, true)} /></span></div>
    {!reach(c.areaIds, data).length && <div className="notice bad no-print"><span>This campaign reaches no tablets. Choose an area that has tablets in it.</span><button className="btn" onClick={() => act.edit(c)}>Choose areas</button></div>}
    <Body c={c} areas={data.areas.map((a) => ({ ...a, devices: reach([a.id], data) }))} devices={data.tablets.filter((t) => reach(c.areaIds, data).includes(t.id))} mapsKey={data.mapsKey} rough={false} days={days} adScans={data.adScans[c.id] ?? {}} onAdd={() => act.addAd(c)} onRemove={async (url) => {
      const videoUrls = c.videoUrls.filter((u) => u !== url);
      if (await confirm({ title: "Remove this ad?", action: "Remove ad", danger: true, body: `${fileName(url)} stops playing in cabs. The plays it already has stay in the report.` })) void run(() => source.patchCampaign(c.id, { videoUrls, videoUrl: videoUrls[0] }), "Ad removed");
    }} />
    {act.dialogs}
  </>;
}

export function PublicReport() {
  const { id = "" } = useParams();
  const [r, setR] = useState<ReportData | null>(), [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { setError(null); source.report(id).then(setR).catch((e) => setError(messageOf(e))); }, [id]);
  // Keeps a report left open on a client's screen up to date.
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) source.report(id).then(setR).catch(() => {}); }, 30_000); return () => clearInterval(t); }, [load, id]);
  useEffect(() => { document.title = r ? `${r.campaign.name} report | Qwick Ads` : "Campaign report | Qwick Ads"; }, [r]);
  return <div className="public"><header className="public-top"><Brand /><div className="public-end no-print"><ThemeSwitch />{r && <button className="btn" onClick={() => print()}><Printer />Print or save PDF</button>}</div></header>
    {error ? <Empty title="The report could not be loaded" action={<button className="btn btn-primary" onClick={load}>Try again</button>}>{error}</Empty>
      : r === undefined ? <div className="skel" role="status" aria-label="Loading"><i /><i /><i /></div>
      : r === null ? <Empty title="Report not found">This campaign may have been removed. Ask your Qwick Ads contact for a new link.</Empty>
      : <main style={{ padding: 0 }}><h1 style={{ marginBottom: 24 }}>{r.campaign.name}</h1>{r.example && <div className="notice no-print"><span>This is an example from the demo. The numbers are made up.</span></div>}<Body c={r.campaign} areas={r.areas} devices={r.devices} mapsKey={r.mapsKey} rough days={r.days} adScans={r.adScans} /></main>}</div>;
}
