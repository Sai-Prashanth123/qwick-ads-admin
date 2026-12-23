import { CalendarClock, MapPinOff, Megaphone, Plus, TabletSmartphone, WifiOff, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CampaignForm } from "../components/forms";
import { Player } from "../components/Player";
import { Empty, TimeBar, TimeText } from "../components/ui";
import { areaNames, areasOf, fmt, HOUR, linkOf, playsToday, plural, reach, statusOf, STATUSES, sumPlays, type Campaign } from "../lib/domain";
import { useData, useNow } from "../lib/store";

/** Each campaign that has not ended, soonest to end first, with how much time it has left. */
function TimeLeft({ campaigns, now }: { campaigns: Campaign[]; now: number }) {
  const data = useData(), rows = campaigns.filter((c) => statusOf(c, now) !== "Expired")
    .sort((a, b) => STATUSES.indexOf(statusOf(a, now)) - STATUSES.indexOf(statusOf(b, now)) || (a.endDate || Infinity) - (b.endDate || Infinity)), shown = rows.slice(0, 8);
  if (!rows.length) return <Empty title="No campaign is running" action={<Link className="btn" to="/campaigns">See all campaigns</Link>}>Every campaign has ended. Extend one, or create a new one.</Empty>;
  return <><ul className="times">{shown.map((c) => <li key={c.id}>
    <div><Link to={`/campaigns/${encodeURIComponent(c.id)}`}>{c.name}</Link><small>{plural(c.videoUrls.length, "ad")}, {areaNames(c, data.areas).join(", ")}</small></div>
    <TimeBar c={c} now={now} /><p><TimeText c={c} now={now} /></p></li>)}</ul>
    <p className="hint">The bar fills up as a campaign's time passes. {rows.length > shown.length && <Link to="/campaigns">See {rows.length - shown.length} more</Link>}</p></>;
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
    <section className="panel"><div className="sec-head"><h2>Campaigns and time left</h2><Link to="/campaigns">All campaigns</Link></div>{cs.length ? <TimeLeft campaigns={cs} now={now} /> : <Empty title="No campaigns yet" action={<button className="btn btn-primary" onClick={() => setAdding(true)}>Create a campaign</button>}>Create one campaign for each business. The time each has left shows here.</Empty>}</section>
    {adding && <CampaignForm onClose={() => setAdding(false)} />}
  </>;
}
