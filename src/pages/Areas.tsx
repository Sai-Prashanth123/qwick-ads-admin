import { ChevronDown, ChevronRight, List, Map as MapIcon, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Fragment, Suspense, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AreaForm } from "../components/forms";
import { Dialog, Empty, Menu, SearchBox, sortBy, Th, useFilters } from "../components/ui";
import { campaignsUsing, fmt, linkOf, playsToday, plural, reach, sumPlays, type Area } from "../lib/domain";
import { source } from "../lib/source";
import { useData, useNow, useStore } from "../lib/store";
import { TabletMap } from "./Tablets";

export function Areas() {
  const data = useData(), { run, confirm } = useStore(), f = useFilters(), go = useNavigate();
  const now = useNow(60_000), onMap = f.get("view") === "map";
  const [form, setForm] = useState<Area | "new" | null>(null), [blocked, setBlocked] = useState<Area | null>(null);
  const open = f.get("open"), q = f.get("q").trim().toLowerCase();
  const tabs = (a: Area) => { const ids = reach([a.id], data); return data.tablets.filter((t) => ids.includes(t.id)); };
  const rows = sortBy(data.areas.filter((a) => a.name.toLowerCase().includes(q)), f, { name: (a) => a.name, tablets: (a) => tabs(a).length, active: (a) => tabs(a).filter((t) => playsToday(t) > 0).length, plays: (a) => sumPlays(tabs(a)), used: (a) => campaignsUsing(a.id, data.campaigns).length }, "name");
  const zones = useMemo(() => data.areas.filter((a) => a.name.toLowerCase().includes(q)).map((a) => ({ id: a.id, name: a.name, tablets: reach([a.id], data) })), [data, q]);
  const inZones = useMemo(() => data.tablets.filter((t) => zones.some((z) => z.tablets.includes(t.id))), [data.tablets, zones]), lost = inZones.filter((t) => t.lat === null).length;
  const remove = async (a: Area) => {
    if (campaignsUsing(a.id, data.campaigns).length) return setBlocked(a);
    if (await confirm({ title: `Delete ${a.name}?`, body: `Its ${plural(tabs(a).length, "tablet")} stay registered but leave this area. This cannot be undone.`, action: "Delete area", danger: true })) void run(() => source.deleteArea(a.id), "Area deleted");
  };
  const loose = data.tablets.filter((t) => !data.areas.some((a) => a.devices.includes(t.id))).length;
  return <>
    <div className="page-head"><h1>Areas</h1><button className="btn btn-primary" onClick={() => setForm("new")}><Plus />New area</button></div>
    <div className="panel flush"><div className="filters"><SearchBox label="Search areas" value={f.get("q")} onChange={(v) => f.set({ q: v })} />{loose > 0 && <Link className="end" to="/tablets?area=none">{plural(loose, "tablet")} not in an area</Link>}<div className={loose > 0 ? "" : "end"}><div className="seg labelled" role="group" aria-label="Layout"><button aria-pressed={!onMap} onClick={() => f.set({ view: "" })}><List />List</button><button aria-pressed={onMap} onClick={() => f.set({ view: "map" })}><MapIcon />Map</button></div></div></div>
    {!rows.length ? (q ? <Empty title="No areas match" action={<button className="btn" onClick={f.clear}>Clear search</button>}>Try another name.</Empty> : <Empty title="No areas yet" action={<button className="btn btn-primary" onClick={() => setForm("new")}>Create an area</button>}>Group tablets by where their cabs drive, then aim campaigns at those groups.</Empty>)
    : onMap ? <><div className="area-map"><ul>{rows.map((a) => { const ts = tabs(a), on = open === a.id; return <li key={a.id}><button aria-pressed={on} disabled={!ts.some((t) => t.lat !== null)} onClick={() => f.set({ open: on ? "" : a.id })}><b>{a.name}</b><small>{ts.some((t) => t.lat !== null) ? `${ts.filter((t) => linkOf(t, now) === "Online").length} of ${plural(ts.length, "tablet")} online` : ts.length ? "No position received yet" : "No tablets"}</small></button></li>; })}</ul>
        <Suspense fallback={<div className="map" role="status" aria-label="Loading map" />}><TabletMap tablets={inZones} now={now} zones={zones} zone={open || undefined} onZone={(id) => f.set({ open: open === id ? "" : id })} onOpen={(id) => go(`/tablets?view=map&open=${encodeURIComponent(id)}`)} /></Suspense></div>
      <div className="legend pad"><span><i className="dot on" />Online</span><span><i className="dot" />Offline, at its last position</span><span><i className="ring" />Where an area's tablets are now</span>{lost > 0 && <span>{plural(lost, "tablet")} {lost === 1 ? "has" : "have"} not sent a position</span>}</div></>
    : <table className="cards"><thead><tr><Th id="name" f={f} or="name">Area</Th><Th id="tablets" f={f} or="name" num>Tablets</Th><Th id="active" f={f} or="name" num>Active today</Th><Th id="plays" f={f} or="name" num>Plays today</Th><Th id="used" f={f} or="name" num>Campaigns</Th><th className="act"><span className="sr">Actions</span></th></tr></thead>
      <tbody>{rows.map((a) => { const ts = tabs(a), on = open === a.id; return <Fragment key={a.id}><tr>
        <td className="main"><button className="link name-cell" style={{ gap: 7, color: "var(--ink)" }} aria-expanded={on} onClick={() => f.set({ open: on ? "" : a.id })}><span className="tile"><MapPin /></span>{a.name}{on ? <ChevronDown /> : <ChevronRight />}</button></td>
        <td className="num" data-l="Tablets">{ts.length}</td><td className="num" data-l="Active today"><span className="meter"><span className="dots" aria-hidden>{ts.length <= 12 && [...ts].sort((x, y) => playsToday(y) - playsToday(x)).map((t) => <i key={t.id} className={playsToday(t) ? "" : "off"} />)}</span>{ts.filter((t) => playsToday(t) > 0).length}</span></td><td className="num" data-l="Plays today">{fmt(sumPlays(ts))}</td><td className="num" data-l="Campaigns">{campaignsUsing(a.id, data.campaigns).length}</td>
        <td className="act"><Menu label={`Actions for ${a.name}`} items={[{ label: "Edit", icon: Pencil, onClick: () => setForm(a) }, { label: "Delete", icon: Trash2, danger: true, onClick: () => void remove(a) }]} /></td></tr>
        {on && <tr className="sub"><td colSpan={6} >{ts.length ? <ul className="rows" style={{ maxWidth: 460 }}>{ts.map((t) => <li key={t.id}><Link to={`/tablets?open=${encodeURIComponent(t.id)}`}>{t.id}</Link><span className="muted">{playsToday(t) ? plural(playsToday(t), "play") + " today" : "No plays today"}</span></li>)}</ul> : <p className="muted">No tablets in this area. <button className="link" onClick={() => setForm(a)}>Add tablets</button></p>}</td></tr>}</Fragment>; })}</tbody></table>}</div>
    {form && <AreaForm area={form === "new" ? undefined : form} onClose={() => setForm(null)} />}
    {blocked && <Dialog title={`${blocked.name} is in use`} onClose={() => setBlocked(null)} footer={<button className="btn btn-primary" onClick={() => setBlocked(null)}>Close</button>}><p>Remove it from these campaigns before deleting it.</p><ul className="rows" style={{ marginTop: 14 }}>{campaignsUsing(blocked.id, data.campaigns).map((c) => <li key={c.id}><Link to={`/campaigns/${encodeURIComponent(c.id)}`}>{c.name}</Link></li>)}</ul></Dialog>}
  </>;
}
