import { Download } from "lucide-react";
import { Link } from "react-router-dom";
import { Empty, Pick, sortBy, useFilters } from "../components/ui";
import { areasOf, dateKey, download, fmt, fmtDate, hasTarget, isAdminTablet, playsToday, reach, statusOf, STATUSES, sumPlays, toCsv } from "../lib/domain";
import { useData, useNow } from "../lib/store";

export function Analytics() {
  const data = useData(), now = useNow(), f = useFilters(), status = f.get("status");
  const cs = sortBy(data.campaigns.filter((c) => !status || statusOf(c, now) === status), f, { plays: (c) => c.totalViews, name: (c) => c.name, start: (c) => c.startDate }, "-plays");
  const max = Math.max(1, ...data.campaigns.map((c) => c.totalViews)), total = data.campaigns.reduce((n, c) => n + c.totalViews, 0);
  const active = data.tablets.filter((t) => playsToday(t) > 0), idle = data.tablets.length - active.length;
  const areas = data.areas.map((a) => { const ids = reach([a.id], data); return { ...a, plays: sumPlays(data.tablets.filter((t) => ids.includes(t.id))) }; }).sort((a, b) => b.plays - a.plays);
  const amax = Math.max(1, ...areas.map((a) => a.plays)), top = [...active].sort((a, b) => playsToday(b) - playsToday(a)).slice(0, 10);
  return <>
    <div className="page-head"><h1>Analytics</h1><button className="btn" disabled={!cs.length} onClick={() => download(`campaigns-${dateKey()}.csv`, toCsv([["Campaign", "Status", "Plays", "Target", "Started", "Ends"], ...cs.map((c) => [c.name, statusOf(c, now), c.totalViews, hasTarget(c.targetViews) ? c.targetViews : "", fmtDate(c.startDate), c.endDate ? fmtDate(c.endDate) : "No end date"])]), "text/csv")}><Download />Export CSV</button></div>
    <dl className="panel metrics"><div><dt>Plays today</dt><dd>{fmt(sumPlays(data.tablets))}</dd></div><div><dt>Plays, all campaigns</dt><dd>{fmt(total)}</dd></div><div><dt>Campaigns</dt><dd>{fmt(data.campaigns.length)}</dd></div><div><dt>Tablets</dt><dd>{fmt(data.tablets.length)}</dd></div></dl>
    <section className="panel"><div className="sec-head"><h2>Plays by campaign</h2><span className="filters" style={{ marginBottom: 0 }}><Pick label="Status" value={status} onChange={(v) => f.set({ status: v })} options={[["", "Any status"], ...STATUSES.map((s) => [s, s] as [string, string])]} /><Pick label="Sort" value={f.get("sort", "-plays")} onChange={(v) => f.set({ sort: v })} options={[["-plays", "Most plays"], ["plays", "Fewest plays"], ["name", "Name"], ["-start", "Newest"]]} /></span></div>
      {cs.length ? <ul className="hbars">{cs.map((c) => <li key={c.id}><Link to={`/campaigns/${encodeURIComponent(c.id)}`}>{c.name}</Link><div className="rail"><i className={statusOf(c, now) === "Running" ? "" : "off"} style={{ width: `${(c.totalViews / max) * 100}%` }} /></div><span title={statusOf(c, now)}>{fmt(c.totalViews)}</span></li>)}</ul> : <Empty title="No campaigns to show" action={status ? <button className="btn" onClick={f.clear}>Clear filter</button> : undefined}>{status ? "None have this status." : "Plays appear here once a campaign runs."}</Empty>}
      <p className="hint" style={{ marginTop: 10 }}>Violet bars are running now, grey ones are not. Only running totals and today's count are stored, so a day-by-day chart is not available.</p></section>
    <div className="two">
      <section className="panel"><div className="sec-head"><h2>Plays today by area</h2></div>{areas.length ? <ul className="hbars">{areas.map((a) => <li key={a.id}><Link to={`/areas?open=${encodeURIComponent(a.id)}`}>{a.name}</Link><div className="rail"><i style={{ width: `${(a.plays / amax) * 100}%` }} /></div><span>{fmt(a.plays)}</span></li>)}</ul> : <p className="muted">No areas yet.</p>}<p className="hint" style={{ marginTop: 10 }}>A tablet in two areas counts in both, so these can add up to more than today's total.</p></section>
      <section className="panel"><div className="sec-head"><h2>Tablets today</h2></div>{data.tablets.length > 0 && <div className="split" aria-hidden><i style={{ flex: active.length }} /><i style={{ flex: idle }} /></div>}<dl className="kpis pairup"><Link to="/tablets?activity=active"><dt>Active</dt><dd>{fmt(active.length)}</dd></Link><Link to="/tablets?activity=idle"><dt>No plays today</dt><dd>{fmt(idle)}</dd></Link></dl></section>
    </div>
    <section className="panel"><div className="sec-head"><h2>Top 10 tablets today</h2></div>{top.length ? <table className="cards"><thead><tr><th>Tablet</th><th>Areas</th><th>Role</th><th className="num">Plays today</th></tr></thead><tbody>{top.map((t) => <tr key={t.id}><td className="main name-cell"><Link to={`/tablets?open=${encodeURIComponent(t.id)}`}>{t.id}</Link></td><td data-l="Areas">{areasOf(t.id, data.areas).map((a) => a.name).join(", ") || <span className="muted">Not in an area</span>}</td><td data-l="Role">{isAdminTablet(t) ? "Admin" : "User"}</td><td data-l="Plays today" className="num">{fmt(playsToday(t))}</td></tr>)}</tbody></table> : <p className="muted">No tablet has played an ad yet today.</p>}</section>
  </>;
}
