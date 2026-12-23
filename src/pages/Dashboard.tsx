import { Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CampaignForm } from "../components/forms";
import { Empty } from "../components/ui";
import { areasOf, DAY, fmt, fmtDateTime, HOUR, playsToday, plural, reach, statusOf, STATUSES, sumPlays, timeLeft, type Campaign } from "../lib/domain";
import { useData, useNow } from "../lib/store";

const BACK = 7, AHEAD = 21;
/** When each campaign runs, against today. Bars fill up as their time passes. */
function Schedule({ campaigns, now }: { campaigns: Campaign[]; now: number }) {
  const from = now - BACK * DAY, to = now + AHEAD * DAY, x = (ms: number) => Math.min(100, Math.max(0, ((ms - from) / (to - from)) * 100));
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const ticks = [-7, 7, 14, 21].map((n) => { const d = new Date(day); d.setDate(d.getDate() + n); return d; }).filter((d) => +d > from + DAY / 2 && +d < to - DAY / 2);
  const rows = campaigns.filter((c) => c.startDate < to && (!c.endDate || c.endDate > from))
    .sort((a, b) => STATUSES.indexOf(statusOf(a, now)) - STATUSES.indexOf(statusOf(b, now)) || (a.endDate || Infinity) - (b.endDate || Infinity));
  const shown = rows.slice(0, 12);
  if (!rows.length) return <Empty title="Nothing scheduled" action={<Link className="btn" to="/campaigns">See all campaigns</Link>}>No campaign ran in the last week or is due to run in the next three.</Empty>;
  return <>
    <div className="board">
      <div className="board-days" aria-hidden><span /><div className="track">{ticks.map((d) => <span key={+d} style={{ left: `${x(+d)}%` }}>{d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>)}<span className="now-l" style={{ left: `${x(now)}%` }}>Now</span></div><span /></div>
      {shown.map((c) => {
        const s = statusOf(c, now), end = c.endDate || to, l = x(c.startDate), r = x(end), done = now >= end ? 100 : Math.max(0, ((x(now) - l) / (r - l || 1)) * 100);
        const url = `/campaigns/${encodeURIComponent(c.id)}`;
        return <div className="board-row" key={c.id}><Link to={url}>{c.name}</Link>
          <div className="track">{ticks.map((d) => <span key={+d} className="tick" style={{ left: `${x(+d)}%` }} />)}
            <Link to={url} tabIndex={-1} aria-hidden title={`${fmtDateTime(c.startDate)} to ${c.endDate ? fmtDateTime(c.endDate) : "no end date"}`} className={`run s-${s.split(" ")[0].toLowerCase()} ${c.startDate < from ? "cut-l" : ""} ${end >= to ? "cut-r" : ""}`} style={{ left: `${l}%`, width: `${Math.max(0.6, r - l)}%` }}><i style={{ width: `${done}%` }} /></Link>
            <span className="now" style={{ left: `${x(now)}%` }} /></div>
          <span>{s === "Running" ? timeLeft(c.endDate, now, true) : s === "Expired" ? "Ended" : s === "Paused" ? "Paused" : "Target met"}</span></div>;
      })}
    </div>
    <div className="legend"><span><i style={{ background: "var(--violet)" }} />Time run</span><span><i style={{ background: "var(--violet-mid)" }} />Time left</span><span><i style={{ background: "#a98a55" }} />Paused</span><span><i style={{ background: "#9aa4af" }} />Ended</span>{rows.length > shown.length && <Link to="/campaigns">{rows.length - shown.length} more</Link>}</div>
  </>;
}

export function Dashboard() {
  const data = useData(), now = useNow(1000), [adding, setAdding] = useState(false);
  const { tablets: ts, campaigns: cs } = data;
  const active = ts.filter((t) => playsToday(t) > 0), running = cs.filter((c) => statusOf(c, now) === "Running");
  const loose = ts.filter((t) => !areasOf(t.id, data.areas).length), idle = ts.length - active.length;
  const alerts: { text: string; note: string; to: string; go: string }[] = [];
  const unreached = running.filter((c) => !reach(c.areaIds, data).length), ending = running.filter((c) => c.endDate && c.endDate - now < 48 * HOUR);
  if (unreached.length) alerts.push({ text: `${plural(unreached.length, "running campaign")} ${unreached.length === 1 ? "reaches" : "reach"} no tablets`, note: unreached.map((c) => c.name).join(", "), to: "/campaigns?status=Running&only=unreached", go: "Fix" });
  if (ending.length) alerts.push({ text: `${plural(ending.length, "campaign")} ${ending.length === 1 ? "ends" : "end"} within 48 hours`, note: ending.map((c) => c.name).join(", "), to: "/campaigns?only=ending", go: "Review" });
  if (idle) alerts.push({ text: `${plural(idle, "tablet")} ${idle === 1 ? "has" : "have"} no plays today`, note: "The cab may be off the road, or the tablet offline", to: "/tablets?activity=idle&sort=last", go: "See tablets" });
  if (loose.length) alerts.push({ text: `${plural(loose.length, "tablet")} ${loose.length === 1 ? "is" : "are"} not in an area`, note: "These only get campaigns set to all tablets", to: "/tablets?area=none", go: "Assign" });
  return <>
    <div className="page-head"><h1>Dashboard</h1><button className="btn btn-primary" onClick={() => setAdding(true)}><Plus />New campaign</button></div>
    <dl className="metrics">
      <Link to="/tablets"><dt>Tablets</dt><dd>{fmt(ts.length)}</dd></Link><Link to="/tablets?activity=active"><dt>Active today</dt><dd>{fmt(active.length)}</dd></Link><Link to="/tablets?activity=idle"><dt>No plays today</dt><dd>{fmt(idle)}</dd></Link><Link to="/campaigns?status=Running"><dt>Running campaigns</dt><dd>{fmt(running.length)}</dd></Link><Link to="/analytics"><dt>Plays today</dt><dd>{fmt(sumPlays(ts))}</dd></Link>
    </dl>
    <section className="sec"><div className="sec-head"><h2>Campaign schedule</h2><Link to="/campaigns">All campaigns</Link></div>{cs.length ? <Schedule campaigns={cs} now={now} /> : <Empty title="No campaigns yet" action={<button className="btn btn-primary" onClick={() => setAdding(true)}>Create a campaign</button>}>Your campaigns will appear here on a timeline.</Empty>}</section>
    <div className="sec two">
      <section><div className="sec-head"><h2>Needs attention</h2></div>{alerts.length ? <ul className="rows">{alerts.map((a) => <li key={a.to}><div><span className="name">{a.text}</span><p>{a.note}</p></div><Link to={a.to}>{a.go}</Link></li>)}</ul> : <p className="muted">Nothing right now. Every running campaign reaches tablets and all tablets have played today.</p>}</section>
      <section><div className="sec-head"><h2>Busiest tablets today</h2><Link to="/tablets?sort=-plays">All tablets</Link></div>{active.length ? <ul className="rows">{[...active].sort((a, b) => playsToday(b) - playsToday(a)).slice(0, 6).map((t) => <li key={t.id}><Link to={`/tablets?open=${encodeURIComponent(t.id)}`}>{t.id}</Link><span className="muted">{areasOf(t.id, data.areas).map((a) => a.name).join(", ")}</span><span className="name">{plural(playsToday(t), "play")}</span></li>)}</ul> : <p className="muted">No tablet has played an ad yet today.</p>}</section>
    </div>
    {adding && <CampaignForm onClose={() => setAdding(false)} />}
  </>;
}
