import { Download, Play, QrCode } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Columns, dayPoints, Delta, hourName, hourPoints, Spark, WeekMap } from "../components/charts";
import { CampaignForm } from "../components/forms";
import { ClientMap } from "../components/ClientMap";
import { CampaignCodes, host } from "../components/qr";
import { CampaignStatus, Dialog, Empty, Pick, sortBy, Th, useFilters, VideoThumb } from "../components/ui";
import { adCodes, ago, areasOf, dateKey, download, fmt, hasCode, linkOf, playsToday, plural, reach, statusOf, sumPlays, toCsv, type Campaign } from "../lib/domain";
import { before, between, change, creatives, dayKeys, fileName, fmtRate, perDay, perHour, RANGES, scanRate, sum, weekGrid, type Day } from "../lib/stats";
import { useData, useNow } from "../lib/store";
import { LinkTag } from "./Tablets";

const TABS = [["", "Overview"], ["videos", "Ads"], ["qr", "QR codes"], ["tablets", "Tablets"]];
const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");
const urlOf = (c: Campaign) => `/campaigns/${encodeURIComponent(c.id)}`;

export function Analytics() {
  const data = useData(), f = useFilters(), now = useNow(60_000);
  const tab = TABS.some(([t]) => t === f.get("tab")) ? f.get("tab") : "", range = RANGES.some(([r]) => r === f.get("range")) ? Number(f.get("range")) : 7;
  const only = data.campaigns.find((c) => c.id === f.get("campaign")), today = dateKey(new Date(now));
  const s = useMemo(() => {
    const at = new Date(`${today}T${String(new Date(now).getHours()).padStart(2, "0")}:00:00`), keys = dayKeys(range, 0, at), days = between(data.days, keys, only?.id);
    return { keys, days, plays: sum(days, "plays"), scans: sum(days, "scans"), wasPlays: before(data.days, range, "plays", only?.id, at), wasScans: before(data.days, range, "scans", only?.id, at) };
  }, [data.days, range, only?.id, today, now]);
  const cs = only ? [only] : data.campaigns, than = range === 1 ? "yesterday by this time" : `the ${range} days before`;
  const view = { ...s, cs, than, range, today, now };
  return <>
    <div className="page-head"><h1>Analytics</h1><Export v={view} tab={tab} /></div>
    <div className="tabs" role="group" aria-label="Section">{TABS.map(([t, l]) => <button key={l} aria-pressed={tab === t} onClick={() => f.set({ tab: t, sort: "" })}>{l}</button>)}</div>
    {tab === "tablets" ? <Fleet now={now} /> : <>
      <div className="filters scope"><div className="seg words" role="group" aria-label="Period">{RANGES.map(([r, l]) => <button key={r} aria-pressed={String(range) === r} onClick={() => f.set({ range: r })}>{l}</button>)}</div>
        <Pick label="Campaign" value={only?.id ?? ""} onChange={(v) => f.set({ campaign: v })} options={[["", "All campaigns"], ...data.campaigns.map((c) => [c.id, c.name] as [string, string])]} /></div>
      {!data.campaigns.length ? <div className="panel"><Empty title="No campaigns to show" action={<Link className="btn" to="/campaigns">Go to campaigns</Link>}>Plays and scans appear here once a campaign runs.</Empty></div>
        : tab === "videos" ? <Videos v={view} /> : tab === "qr" ? <Codes v={view} /> : <Overview v={view} />}
    </>}
  </>;
}

interface View { keys: string[]; days: Day[]; plays: number; scans: number; wasPlays: number | null; wasScans: number | null; cs: Campaign[]; than: string; range: number; today: string; now: number }
const row = (v: View, c: Campaign) => { const d = v.days.filter((x) => x.campaignId === c.id), plays = sum(d, "plays"), scans = sum(d, "scans"); return { c, plays, scans, rate: scanRate(scans, plays), trend: perDay(d, v.keys, "plays"), scanTrend: perDay(d, v.keys, "scans") }; };
const busiest = (hours: number[]) => { const m = Math.max(...hours); return m ? hours.indexOf(m) : null; };
const between2 = (h: number | null) => (h === null ? "–" : `${hourName(h)} to ${hourName((h + 1) % 24)}`);

function Trend({ v, metric }: { v: View; metric: "plays" | "scans" }) {
  const name = metric === "plays" ? "Plays" : "QR scans";
  return v.range === 1 ? <Columns title={`${name} by hour today`} unit={metric} points={hourPoints(perHour(v.days, metric))} />
    : <Columns title={`${name} by day`} unit={metric} points={dayPoints(v.keys, perDay(v.days, v.keys, metric), v.today)} hint="Today is lighter because it is not over yet." />;
}

function Overview({ v }: { v: View }) {
  const f = useFilters(), rows = sortBy(v.cs.map((c) => row(v, c)), f, { name: (r) => r.c.name, plays: (r) => r.plays, scans: (r) => r.scans, rate: (r) => r.rate ?? -1 }, "-plays");
  const most = Math.max(1, ...rows.map((r) => r.plays)), grid = useMemo(() => weekGrid(v.days, v.keys), [v.days, v.keys]);
  const played = creatives(v.cs, v.days, []).filter((x) => x.plays).sort((a, b) => b.plays - a.plays), withPlays = new Set(v.days.filter((d) => d.plays).map((d) => d.date)).size;
  return <>
    <section className="panel report-top" aria-label="Summary"><div className="lead">
      <div><p className="muted">Plays</p><p className="big">{fmt(v.plays)}</p><Delta pct={change(v.plays, v.wasPlays)} than={v.than} /></div>
      <dl><div><dt>QR scans</dt><dd>{fmt(v.scans)}</dd></div><div><dt>Scans per 1,000 plays</dt><dd>{fmtRate(scanRate(v.scans, v.plays))}</dd></div><div><dt>Average plays a day</dt><dd>{fmt(Math.round(v.plays / Math.max(1, withPlays)))}</dd></div><div><dt>Busiest hour</dt><dd>{between2(busiest(perHour(v.days, "plays")))}</dd></div></dl></div>
      <Trend v={v} metric="plays" /></section>
    <div className="two">
      <section className="panel">{v.range === 1 ? <Trend v={v} metric="scans" /> : <><div className="sec-head"><h2>When ads play</h2></div><WeekMap grid={grid} /></>}</section>
      <section className="panel"><div className="sec-head"><h2>Most played ads</h2><button className="link" onClick={() => f.set({ tab: "videos", sort: "" })}>All ads</button></div>
        {played.length ? <ul className="rows top-clips">{played.slice(0, 5).map((x) => <li key={x.key}><VideoThumb url={x.url} /><div><Link to={urlOf(x.campaign)}>{x.name}</Link><small>{x.campaign.name}</small></div><b>{fmt(x.plays)}</b></li>)}</ul> : <p className="muted">No ad has played in this period.</p>}</section>
    </div>
    <section className="panel flush"><div className="sec-head pad"><h2>Campaigns</h2></div>
      <table className="cards"><thead><tr><Th id="name" f={f} or="-plays">Campaign</Th><th>Status</th><Th id="plays" f={f} or="-plays" num>Plays</Th><th className="num">Share</th><Th id="scans" f={f} or="-plays" num>QR scans</Th><Th id="rate" f={f} or="-plays" num>Scans per 1,000</Th>{v.range > 1 && <th>Trend</th>}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.c.id}><td className="main name-cell"><Link to={urlOf(r.c)}>{r.c.name}</Link></td><td data-l="Status"><CampaignStatus c={r.c} now={v.now} /></td><td data-l="Plays" className="num"><span className="meter"><span className="rail" aria-hidden><i style={{ width: `${(r.plays / most) * 100}%` }} /></span>{fmt(r.plays)}</span></td><td data-l="Share" className="num">{share(r.plays, v.plays)}</td><td data-l="QR scans" className="num">{hasCode(r.c) || r.scans ? fmt(r.scans) : <span className="muted">No link</span>}</td><td data-l="Scans per 1,000" className="num">{r.c.checkoutUrl || r.scans ? fmtRate(r.rate) : "–"}</td>{v.range > 1 && <td data-l="Trend"><Spark values={r.trend} /></td>}</tr>)}</tbody></table></section>
  </>;
}

function Videos({ v }: { v: View }) {
  const f = useFilters(), [watch, setWatch] = useState<string | null>(null);
  const all = useMemo(() => creatives(v.cs, v.days, v.keys), [v.cs, v.days, v.keys]), known = all.reduce((n, x) => n + x.plays, 0);
  const rows = sortBy(all.filter((x) => x.url || x.plays || x.scans), f, { name: (x) => x.name, campaign: (x) => x.campaign.name, plays: (x) => x.plays, scans: (x) => x.scans, share: (x) => x.share }, "-plays");
  const played = rows.filter((x) => x.plays), most = Math.max(1, ...rows.map((x) => x.plays)), best = [...played].sort((a, b) => b.plays - a.plays)[0], idle = rows.filter((x) => !x.plays && statusOf(x.campaign, v.now) === "Running").length;
  return <>
    <dl className="panel metrics"><div><dt>Ad plays</dt><dd>{fmt(known)}</dd></div><div><dt>Ads played</dt><dd>{fmt(played.length)}</dd></div><div><dt>Most played</dt><dd className="words" title={best?.name}>{best?.name ?? "–"}</dd></div><div><dt>Running, not played</dt><dd>{fmt(idle)}</dd></div></dl>
    <section className="panel flush">{!rows.length ? <Empty title="No ads yet">Add an ad to a campaign to see how often it plays.</Empty> :
      <table className="cards"><thead><tr><Th id="name" f={f} or="-plays">Ad</Th><Th id="campaign" f={f} or="-plays">Campaign</Th><Th id="plays" f={f} or="-plays" num>Plays</Th><Th id="scans" f={f} or="-plays" num>QR scans</Th><Th id="share" f={f} or="-plays" num>Share of campaign</Th>{v.range > 1 && <th>Trend</th>}<th className="act"><span className="sr">Watch</span></th></tr></thead>
        <tbody>{rows.map((x) => <tr key={x.key}><td className="main"><div className="name-cell"><VideoThumb url={x.url} /><div><span className={x.url ? "name" : "muted"}>{x.name}</span></div></div></td><td data-l="Campaign"><Link className="plain" to={urlOf(x.campaign)}>{x.campaign.name}</Link></td><td data-l="Plays" className="num"><span className="meter"><span className="rail" aria-hidden><i style={{ width: `${(x.plays / most) * 100}%` }} /></span>{fmt(x.plays)}</span></td><td data-l="QR scans" className="num">{x.scans || adCodes(x.campaign).some((a) => a.id === x.id && a.opens) ? fmt(x.scans) : <span className="muted">No link</span>}</td><td data-l="Share of campaign" className="num">{x.plays ? `${Math.round(x.share)}%` : "–"}</td>{v.range > 1 && <td data-l="Trend"><Spark values={x.trend} /></td>}
          <td className="act">{x.url && <button className="icon-btn" aria-label={`Watch ${x.name}`} onClick={() => setWatch(x.url)}><Play /></button>}</td></tr>)}</tbody></table>}
      {v.plays > known && <p className="hint pad">{plural(v.plays - known, "play")} came from tablets that did not say which ad it was, so {v.plays - known === 1 ? "it is" : "they are"} not listed here.</p>}</section>
    {watch && <Dialog wide title="Ad preview" onClose={() => setWatch(null)}><VideoThumb url={watch} controls /></Dialog>}
  </>;
}

function Codes({ v }: { v: View }) {
  const f = useFilters(), [code, setCode] = useState<Campaign | null>(null), [edit, setEdit] = useState<Campaign | null>(null);
  const rows = sortBy(v.cs.map((c) => row(v, c)), f, { name: (r) => r.c.name, scans: (r) => (hasCode(r.c) || r.scans ? r.scans : -1), plays: (r) => r.plays, rate: (r) => r.rate ?? -1 }, "-scans");
  const every = v.cs.flatMap(adCodes), linked = every.filter((a) => a.opens).length;
  // Only plays that could show a code count towards the rate.
  const shown = rows.filter((r) => hasCode(r.c) || r.scans).reduce((n, r) => n + r.plays, 0);
  return <>
    <section className="panel report-top" aria-label="Summary"><div className="lead">
      <div><p className="muted">QR scans</p><p className="big">{fmt(v.scans)}</p><Delta pct={change(v.scans, v.wasScans)} than={v.than} /></div>
      <dl><div><dt>Scans per 1,000 plays</dt><dd>{fmtRate(scanRate(v.scans, shown))}</dd></div><div><dt>Ads with a code</dt><dd>{linked} of {every.length}</dd></div><div><dt>Busiest hour for scans</dt><dd>{between2(busiest(perHour(v.days, "scans")))}</dd></div></dl></div>
      <Trend v={v} metric="scans" /></section>
    {v.range > 1 && <section className="panel"><Columns title="QR scans by time of day" unit="scans" height={170} points={hourPoints(perHour(v.days, "scans"))} /></section>}
    <section className="panel flush"><div className="sec-head pad"><h2>Scans by campaign and ad</h2><a href="/qr" target="_blank" rel="noreferrer">QR code maker for brands</a></div>
      <table className="cards"><thead><tr><Th id="name" f={f} or="-scans">Campaign and its ads</Th><th>Opens</th><Th id="scans" f={f} or="-scans" num>Scans</Th><Th id="plays" f={f} or="-scans" num>Plays</Th><Th id="rate" f={f} or="-scans" num>Scans per 1,000</Th>{v.range > 1 && <th>Trend</th>}<th className="act wide-act"><span className="sr">Code</span></th></tr></thead>
        <tbody>{rows.map((r) => { const d = v.days.filter((x) => x.campaignId === r.c.id), codes = adCodes(r.c), of = (id: string, m: "adScans" | "videos") => d.reduce((n, x) => n + (x[m][id] ?? 0), 0), rest = r.scans - codes.reduce((n, a) => n + of(a.id, "adScans"), 0), has = hasCode(r.c) || r.scans > 0;
          return <Fragment key={r.c.id}><tr><td className="main name-cell"><Link to={urlOf(r.c)}>{r.c.name}</Link></td><td data-l="Opens" >{codes.length > 1 ? <span className="muted">{plural(codes.length, "ad")}</span> : codes[0]?.opens ? <span className="clip" title={codes[0].opens}>{host(codes[0].opens)}</span> : <span className="muted">No link yet</span>}</td><td data-l="Scans" className="num"><b>{has ? fmt(r.scans) : "–"}</b></td><td data-l="Plays" className="num">{fmt(r.plays)}</td><td data-l="Scans per 1,000" className="num">{has ? fmtRate(r.rate) : "–"}</td>{v.range > 1 && <td data-l="Trend"><Spark values={r.scanTrend} /></td>}
            <td className="act wide-act">{hasCode(r.c) ? <button className="btn" onClick={() => setCode(r.c)}><QrCode />Codes</button> : <button className="btn" onClick={() => setEdit(r.c)}>Add link</button>}</td></tr>
            {codes.length > 1 && codes.map((a) => { const n = of(a.id, "adScans"), plays = of(a.id, "videos"); return <tr key={a.id} className="ad-row"><td className="main name-cell">{fileName(a.url)}</td><td data-l="Opens">{a.opens ? <span className="clip" title={a.opens}>{host(a.opens)}</span> : <span className="muted">No link yet</span>}</td><td data-l="Scans" className="num">{a.opens || n ? fmt(n) : "–"}</td><td data-l="Plays" className="num">{fmt(plays)}</td><td data-l="Scans per 1,000" className="num">{a.opens || n ? fmtRate(scanRate(n, plays)) : "–"}</td>{v.range > 1 && <td />}<td /></tr>; })}
            {rest > 0 && <tr className="ad-row"><td className="main name-cell">Other codes</td><td data-l="Opens" className="muted">Printed codes and removed ads</td><td data-l="Scans" className="num">{fmt(rest)}</td><td /><td />{v.range > 1 && <td />}<td /></tr>}</Fragment>; })}</tbody></table>
      <p className="hint pad">A scan is counted each time a phone opens the code. One person scanning twice counts twice.</p></section>
    {code && <CampaignCodes campaign={code} onEdit={() => { setEdit(code); setCode(null); }} onClose={() => setCode(null)} />}{edit && <CampaignForm campaign={edit} focusLink onClose={() => setEdit(null)} />}
  </>;
}

function Fleet({ now }: { now: number }) {
  const { tablets: ts, areas: all, mapsKey } = useData(), count = (s: string) => ts.filter((t) => linkOf(t, now) === s).length;
  const on = count("Online"), off = count("Offline"), none = count("Not reporting"), active = ts.filter((t) => playsToday(t) > 0);
  const areas = all.map((a) => { const ids = reach([a.id], { tablets: ts, areas: all }), mine = ts.filter((t) => ids.includes(t.id)); return { ...a, plays: sumPlays(mine), size: mine.length, on: mine.filter((t) => linkOf(t, now) === "Online").length }; }).sort((a, b) => b.plays - a.plays);
  const amax = Math.max(1, ...areas.map((a) => a.plays)), top = [...active].sort((a, b) => playsToday(b) - playsToday(a)).slice(0, 10), low = ts.filter((t) => t.battery !== null && t.battery < 20 && !t.charging);
  const versions = Object.entries(ts.reduce<Record<string, number>>((o, t) => { if (t.appVersion) o[t.appVersion] = (o[t.appVersion] ?? 0) + 1; return o; }, {})).sort((a, b) => b[0].localeCompare(a[0], "en", { numeric: true }));
  if (!ts.length) return <div className="panel"><Empty title="No tablets yet" action={<Link className="btn" to="/tablets">Go to tablets</Link>}>Add a tablet and connect its app to see its status here.</Empty></div>;
  return <>
    <dl className="panel metrics"><div><dt>Online now</dt><dd>{fmt(on)}</dd></div><div><dt>Offline</dt><dd>{fmt(off)}</dd></div><div><dt>Played today</dt><dd>{fmt(active.length)}</dd></div><div><dt>Plays today</dt><dd>{fmt(sumPlays(ts))}</dd></div></dl>
    <div className="two">
      <section className="panel"><div className="sec-head"><h2>Plays today by area</h2></div>{areas.length ? <ul className="hbars">{areas.map((a) => <li key={a.id} title={`${a.on} of ${plural(a.size, "tablet")} online`}><Link to={`/areas?open=${encodeURIComponent(a.id)}`}>{a.name}</Link><div className="rail"><i style={{ width: `${(a.plays / amax) * 100}%` }} /></div><span>{fmt(a.plays)}</span></li>)}</ul> : <p className="muted">No areas yet.</p>}<p className="hint" style={{ marginTop: 10 }}>A tablet in two areas counts in both, so these can add up to more than today's total.</p></section>
      <section className="panel"><div className="sec-head"><h2>Health</h2></div><ul className="rows health"><li><Link to="/tablets?link=Offline&sort=last">Offline</Link><b>{fmt(off)}</b></li><li><Link to="/tablets?link=Not+reporting">Never reported</Link><b>{fmt(none)}</b></li><li><Link to="/tablets?activity=idle">No plays today</Link><b>{fmt(ts.length - active.length)}</b></li><li><span>Low battery when last seen</span><b>{fmt(low.length)}</b></li>{versions.map(([ver, n], i) => <li key={ver}><span>App {ver}{i === 0 && versions.length > 1 && <span className="muted"> (newest)</span>}</span><b>{fmt(n)}</b></li>)}</ul></section>
    </div>
    <section className="panel flush"><div className="sec-head pad"><h2>Where the tablets are</h2><Link to="/tablets?view=map">Full map</Link></div><ClientMap tablets={ts} mapsKey={mapsKey} now={now} /></section>
    <section className="panel flush"><div className="sec-head pad"><h2>Busiest tablets today</h2><Link to="/tablets?sort=-plays">All tablets</Link></div>{top.length ? <table className="cards"><thead><tr><th>Tablet</th><th>Areas</th><th>Status</th><th>Last active</th><th className="num">Plays today</th></tr></thead><tbody>{top.map((t) => <tr key={t.id}><td className="main name-cell"><Link to={`/tablets?open=${encodeURIComponent(t.id)}`}>{t.id}</Link></td><td data-l="Areas">{areasOf(t.id, all).map((a) => a.name).join(", ") || <span className="muted">Not in an area</span>}</td><td data-l="Status"><LinkTag t={t} now={now} /></td><td data-l="Last active">{ago(t.lastSeenAt, now)}</td><td data-l="Plays today" className="num">{fmt(playsToday(t))}</td></tr>)}</tbody></table> : <p className="muted pad">No tablet has played an ad yet today.</p>}</section>
  </>;
}

/** Saves what the open section shows. */
function Export({ v, tab }: { v: View; tab: string }) {
  const { tablets, areas } = useData(), rate = (r: number | null) => (r === null ? "" : Math.round(r * 10) / 10);
  const rows = (): (string | number)[][] => tab === "videos"
    ? [["Ad", "Link", "Campaign", "Plays", "QR scans", "Share of campaign %"], ...creatives(v.cs, v.days, []).map((x) => [x.name, x.url, x.campaign.name, x.plays, x.scans, Math.round(x.share)])]
    : tab === "qr" ? [["Campaign", "Ad", "Opens", "Scans", "Plays", "Scans per 1,000 plays"], ...v.cs.flatMap((c) => { const r = row(v, c), by = creatives([c], v.days, []); return [[c.name, "All ads", "", r.scans, r.plays, rate(r.rate)], ...adCodes(c).map((a) => { const x = by.find((y) => y.id === a.id); return [c.name, fileName(a.url), a.opens, x?.scans ?? 0, x?.plays ?? 0, rate(scanRate(x?.scans ?? 0, x?.plays ?? 0))]; })]; })]
    : tab === "tablets" ? [["Tablet", "Areas", "Status", "Last active", "Plays today"], ...tablets.map((t) => [t.id, areasOf(t.id, areas).map((a) => a.name).join("; "), linkOf(t, v.now), t.lastSeenAt ? new Date(t.lastSeenAt).toISOString() : "", playsToday(t)])]
    : [["Date", "Campaign", "Plays", "QR scans"], ...v.keys.flatMap((k) => v.days.filter((d) => d.date === k).map((d) => [k, v.cs.find((c) => c.id === d.campaignId)?.name ?? "", d.plays, d.scans]))];
  return <button className="btn" onClick={() => download(`qwick-${tab || "daily"}-${v.today}.csv`, toCsv(rows()), "text/csv")}><Download />Export CSV</button>;
}
