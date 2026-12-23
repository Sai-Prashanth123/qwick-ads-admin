import { CalendarClock, MapPinOff, Megaphone, Plus, TabletSmartphone, WifiOff, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CampaignForm } from "../components/forms";
import { Player } from "../components/Player";
import { Empty } from "../components/ui";
import { areasOf, DAY, fmt, fmtDateTime, HOUR, linkOf, playsToday, plural, reach, statusOf, STATUSES, sumPlays, timeLeft, type Campaign } from "../lib/domain";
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
    <div className="legend"><span><i style={{ background: "var(--bar)" }} />Time run</span><span><i style={{ background: "var(--bar-soft)" }} />Time left</span><span><i style={{ background: "var(--paused)" }} />Paused</span><span><i style={{ background: "var(--ended)" }} />Ended</span>{rows.length > shown.length && <Link to="/campaigns">{rows.length - shown.length} more</Link>}</div>
  </>;
}

export function Dashboard() {
  const data = useData(), now = useNow(1000), [adding, setAdding] = useState(false);
  const { tablets: ts, campaigns: cs } = data;
  const active = ts.filter((t) => playsToday(t) > 0), running = cs.filter((c) => statusOf(c, now) === "Running");
  const loose = ts.filter((t) => !areasOf(t.id, data.areas).length), online = ts.filter((t) => linkOf(t, now) === "Online").length, off = ts.filter((t) => linkOf(t, now) === "Offline").length, silent = ts.filter((t) => linkOf(t, now) === "Not reporting" && !playsToday(t)).length;
  const alerts: { icon: LucideIcon; bad?: boolean; text: string; note: string; to: string; go: string }[] = [];
  const unreached = running.filter((c) => !reach(c.areaIds, data).length), ending = running.filter((c) => c.endDate && c.endDate - now < 48 * HOUR);
  if (unreached.length) alerts.push({ icon: Megaphone, bad: true, text: `${plural(unreached.length, "running campaign")} ${unreached.length === 1 ? "reaches" : "reach"} no tablets`, note: unreached.map((c) => c.name).join(", "), to: "/campaigns?status=Running&only=unreached", go: "Fix" });
  if (ending.length) alerts.push({ icon: CalendarClock, text: `${plural(ending.length, "campaign")} ${ending.length === 1 ? "ends" : "end"} within 48 hours`, note: ending.map((c) => c.name).join(", "), to: "/campaigns?only=ending", go: "Review" });
  if (off) alerts.push({ icon: TabletSmartphone, text: `${plural(off, "tablet")} ${off === 1 ? "is" : "are"} offline`, note: "The cab may be off the road, or the tablet has no power or internet", to: "/tablets?link=Offline&sort=last", go: "See tablets" });
  if (silent) alerts.push({ icon: WifiOff, text: `${plural(silent, "tablet")} ${silent === 1 ? "has" : "have"} never reported`, note: "Check that the Qwick Ads app is installed and signed in", to: "/tablets?link=Not+reporting", go: "See tablets" });
  if (loose.length) alerts.push({ icon: MapPinOff, text: `${plural(loose.length, "tablet")} ${loose.length === 1 ? "is" : "are"} not in an area`, note: "These only get campaigns set to all tablets", to: "/tablets?area=none", go: "Assign" });
  const byPlays = [...ts].sort((a, b) => playsToday(b) - playsToday(a)), most = Math.max(1, byPlays[0] ? playsToday(byPlays[0]) : 0);
  const clips = running.filter((c) => c.videoUrl && reach(c.areaIds, data).length).map((c) => ({ key: c.id, url: c.videoUrl, title: c.name, note: `On ${plural(reach(c.areaIds, data).length, "tablet")}, ${fmt(c.totalViews)} plays so far`, to: `/campaigns/${encodeURIComponent(c.id)}` }));
  return <>
    <div className="page-head"><h1>Dashboard</h1><button className="btn btn-primary" onClick={() => setAdding(true)}><Plus />New campaign</button></div>
    <section className="panel stage" aria-label="Today">
      <div className="stage-main">
        <p className="muted">Plays today</p><p className="big">{fmt(sumPlays(ts))}</p>
        {ts.length > 0 && <figure className="fleet"><div aria-hidden>{byPlays.slice(0, 60).map((t) => <Link key={t.id} tabIndex={-1} to={`/tablets?open=${encodeURIComponent(t.id)}`} title={`${t.id}: ${playsToday(t) ? plural(playsToday(t), "play") : "no plays today"}`}><i className={playsToday(t) ? "" : "off"} style={{ height: `${Math.max(5, (playsToday(t) / most) * 100)}%` }} /></Link>)}</div>
          <figcaption>Each bar is one tablet, busiest first{ts.length > 60 && ". Showing the top 60"}</figcaption></figure>}
        <dl className="kpis"><Link to="/tablets"><dt>Tablets</dt><dd>{fmt(ts.length)}</dd></Link><Link to="/tablets?link=Online"><dt>Online now</dt><dd>{fmt(online)}</dd></Link><Link to="/tablets?activity=active"><dt>Played today</dt><dd>{fmt(active.length)}</dd></Link><Link to="/campaigns?status=Running"><dt>Running campaigns</dt><dd>{fmt(running.length)}</dd></Link></dl>
      </div>
      <div className="stage-side"><h2>On tablets now</h2>{clips.length ? <Player clips={clips} /> : <p className="muted">No running campaign is reaching a tablet.</p>}</div>
    </section>
    <div className="two">
      <section className="panel"><div className="sec-head"><h2>Needs attention</h2></div>{alerts.length ? <ul className="rows alerts">{alerts.map(({ icon: Icon, ...a }) => <li key={a.to}><span className={a.bad ? "tile bad" : "tile"}><Icon /></span><div><span className="name">{a.text}</span><p>{a.note}</p></div><Link className="btn" to={a.to}>{a.go}</Link></li>)}</ul> : <p className="muted">Nothing right now. Every running campaign reaches tablets and no tablet is offline.</p>}</section>
      <section className="panel"><div className="sec-head"><h2>Busiest tablets today</h2><Link to="/tablets?sort=-plays">All tablets</Link></div>{active.length ? <ul className="rows ranks">{byPlays.slice(0, 5).filter((t) => playsToday(t)).map((t) => <li key={t.id}><div><Link to={`/tablets?open=${encodeURIComponent(t.id)}`}>{t.id}</Link><small>{areasOf(t.id, data.areas).map((a) => a.name).join(", ") || "Not in an area"}</small></div><div className="rail"><i style={{ width: `${(playsToday(t) / most) * 100}%` }} /></div><b>{fmt(playsToday(t))}</b></li>)}</ul> : <p className="muted">No tablet has played an ad yet today.</p>}</section>
    </div>
    <section className="panel"><div className="sec-head"><h2>Campaign schedule</h2><Link to="/campaigns">All campaigns</Link></div>{cs.length ? <Schedule campaigns={cs} now={now} /> : <Empty title="No campaigns yet" action={<button className="btn btn-primary" onClick={() => setAdding(true)}>Create a campaign</button>}>Your campaigns will appear here on a timeline.</Empty>}</section>
    {adding && <CampaignForm onClose={() => setAdding(false)} />}
  </>;
}
