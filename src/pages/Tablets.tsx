import { Download, MapPin, ShieldCheck, ShieldOff, TabletSmartphone, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Dialog, Empty, Menu, paged, Pick, SearchBox, sortBy, Th, useFilters, type MenuItem } from "../components/ui";
import { areasOf, coversAll, dateKey, download, fmt, isAdminTablet, lastPlayed, lockReason, playsToday, plural, statusOf, sumPlays, toCsv, type Tablet } from "../lib/domain";
import { source } from "../lib/source";
import { useData, useNow, useStore } from "../lib/store";

export const Activity = ({ t }: { t: Tablet }) => (playsToday(t) > 0 ? <span className="status s-running">Active today</span> : <span className="status s-idle">No plays today</span>);

export function Tablets() {
  const data = useData(), { prefs, run, confirm } = useStore(), f = useFilters();
  useNow(60_000); // so the day rolls over at midnight
  const [chosen, setChosen] = useState<string[]>([]), [adding, setAdding] = useState(false);
  const q = f.get("q").trim().toLowerCase(), activity = f.get("activity"), role = f.get("role"), area = f.get("area");
  const rows = sortBy(data.tablets.filter((t) => t.id.toLowerCase().includes(q)
    && (!activity || (playsToday(t) > 0) === (activity === "active")) && (!role || isAdminTablet(t) === (role === "admin"))
    && (!area || (area === "none" ? !areasOf(t.id, data.areas).length : areasOf(t.id, data.areas).some((a) => a.id === area)))), f, {
    id: (t) => t.id, area: (t) => areasOf(t.id, data.areas).map((a) => a.name).join(", ") || "\uffff", role: (t) => (isAdminTablet(t) ? 0 : 1), plays: (t) => playsToday(t), last: (t) => t.lastViewDate,
  }, "id");
  const { rows: page, pager } = paged(rows, f, prefs.rows);
  const picked = chosen.filter((id) => rows.some((t) => t.id === id)), whole = page.length > 0 && page.every((t) => picked.includes(t.id));
  const open = data.tablets.find((t) => t.id === f.get("open")), close = () => f.set({ open: "", page: f.get("page") });

  const items = (t: Tablet): MenuItem[] => {
    const lock = lockReason(t, data.tablets), admin = isAdminTablet(t);
    return [
      admin ? { label: "Remove admin", icon: ShieldOff, disabled: lock, onClick: async () => { if (await confirm({ title: `Remove admin from ${t.id}?`, body: "This username will no longer have admin access.", action: "Remove admin" })) void run(() => source.setAdmin(t.id, false), "Admin removed"); } }
        : { label: "Make admin", icon: ShieldCheck, onClick: async () => { if (await confirm({ title: `Make ${t.id} an admin?`, body: "Admins can change campaigns, areas and other tablets.", action: "Make admin" })) void run(() => source.setAdmin(t.id, true), "Admin added"); } },
      { label: "Delete", icon: Trash2, danger: true, disabled: lock, onClick: async () => {
        const inAreas = areasOf(t.id, data.areas);
        if (await confirm({ title: `Delete ${t.id}?`, action: "Delete tablet", danger: true, body: `The tablet's record is deleted${inAreas.length ? ` and it is removed from ${inAreas.map((a) => a.name).join(", ")}` : ""}. This cannot be undone.` })
          && await run(() => source.deleteTablet(t.id, inAreas.map((a) => a.id)), "Tablet deleted")) { setChosen((x) => x.filter((i) => i !== t.id)); if (open) close(); }
      } },
    ];
  };
  const most = Math.max(1, ...data.tablets.map((t) => playsToday(t)));
  const active = data.tablets.filter((t) => playsToday(t) > 0).length;
  return <>
    <div className="page-head"><div><h1>Tablets</h1><p className="muted">{active} of {data.tablets.length} active today, {plural(sumPlays(data.tablets), "play")}</p></div>
      <button className="btn" disabled={!rows.length} onClick={() => download(`tablets-${dateKey()}.csv`, toCsv([["Tablet", "Areas", "Role", "Plays today", "Last played"], ...rows.map((t) => [t.id, areasOf(t.id, data.areas).map((a) => a.name).join("; "), isAdminTablet(t) ? "Admin" : "User", playsToday(t), t.lastViewDate])]), "text/csv")}><Download />Export CSV</button></div>
    <div className="panel flush"><div className="filters"><SearchBox label="Search tablets" value={f.get("q")} onChange={(v) => f.set({ q: v })} />
      <Pick label="Activity" value={activity} onChange={(v) => f.set({ activity: v })} options={[["", "Any activity"], ["active", "Active today"], ["idle", "No plays today"]]} />
      <Pick label="Area" value={area} onChange={(v) => f.set({ area: v })} options={[["", "Any area"], ["none", "Not in an area"], ...data.areas.map((a) => [a.id, a.name] as [string, string])]} />
      <Pick label="Role" value={role} onChange={(v) => f.set({ role: v })} options={[["", "Any role"], ["admin", "Admins"], ["user", "Users"]]} /></div>
    {picked.length > 0 && <div className="selbar"><b>{plural(picked.length, "tablet")} selected</b>{rows.length > picked.length && <button className="link" onClick={() => setChosen(rows.map((t) => t.id))}>Select all {rows.length}</button>}<button className="btn" onClick={() => setAdding(true)}><MapPin />Add to area</button><button className="btn" onClick={() => setChosen([])}>Clear</button></div>}
    {!rows.length ? (data.tablets.length ? <Empty title="No tablets match" action={<button className="btn" onClick={f.clear}>Clear filters</button>}>Try another name, area or activity.</Empty>
      : <Empty title="No tablets yet">A tablet appears here after the Qwick Ads app signs in on it for the first time.</Empty>)
    : <table className="cards"><thead><tr><th className="chk"><input type="checkbox" aria-label="Select this page" checked={whole} onChange={() => setChosen(whole ? chosen.filter((id) => !page.some((t) => t.id === id)) : [...new Set([...chosen, ...page.map((t) => t.id)])])} /></th>
        <Th id="id" f={f} or="id">Tablet</Th><Th id="area" f={f} or="id">Areas</Th><Th id="role" f={f} or="id">Role</Th><th>Activity</th><Th id="plays" f={f} or="id" num>Plays today</Th><Th id="last" f={f} or="id">Last played</Th><th className="act"><span className="sr">Actions</span></th></tr></thead>
      <tbody>{page.map((t) => <tr key={t.id} className="has-chk"><td className="chk"><input type="checkbox" aria-label={`Select ${t.id}`} checked={picked.includes(t.id)} onChange={() => setChosen((x) => (x.includes(t.id) ? x.filter((i) => i !== t.id) : [...x, t.id]))} /></td>
        <td className="main name-cell"><button className="link with-tile" onClick={() => f.set({ open: t.id, page: f.get("page") })}><span className="tile"><TabletSmartphone /></span>{t.id}</button></td>
        <td data-l="Areas">{areasOf(t.id, data.areas).map((a) => a.name).join(", ") || <span className="muted">Not in an area</span>}</td><td data-l="Role">{isAdminTablet(t) ? "Admin" : "User"}</td><td data-l="Activity"><Activity t={t} /></td><td data-l="Plays today" className="num"><span className="meter"><span className="rail" aria-hidden><i style={{ width: `${(playsToday(t) / most) * 100}%` }} /></span>{fmt(playsToday(t))}</span></td><td data-l="Last played">{lastPlayed(t)}</td>
        <td className="act"><Menu label={`Actions for ${t.id}`} items={items(t)} /></td></tr>)}</tbody></table>}
    {pager}</div>
    {open && <TabletSheet t={open} onClose={close} actions={<Menu label="Actions" items={items(open)} trigger={<span className="btn">Manage tablet</span>} />} />}
    {adding && <AddToArea ids={picked} onClose={(done) => { setAdding(false); if (done) setChosen([]); }} />}
  </>;
}

function TabletSheet({ t, onClose, actions }: { t: Tablet; onClose(): void; actions: React.ReactNode }) {
  const data = useData(), mine = areasOf(t.id, data.areas);
  const showing = data.campaigns.filter((c) => statusOf(c) === "Running" && (coversAll(c) || mine.some((a) => c.areaIds.includes(a.id))));
  return <Dialog sheet title={t.id} onClose={onClose} footer={actions}><div className="stack">
    <dl className="facts"><dt>Activity</dt><dd><Activity t={t} /></dd><dt>Plays today</dt><dd>{fmt(playsToday(t))}</dd><dt>Last played</dt><dd>{lastPlayed(t)}</dd><dt>Role</dt><dd>{isAdminTablet(t) ? "Admin" : "User"}</dd></dl>
    <section><h3>Areas</h3>{mine.length ? <ul className="rows" style={{ marginTop: 8 }}>{mine.map((a) => <li key={a.id}><Link to={`/areas?open=${encodeURIComponent(a.id)}`}>{a.name}</Link></li>)}</ul> : <p className="muted">Not in an area, so it only gets campaigns set to all tablets.</p>}</section>
    <section><h3>Campaigns it should be playing</h3>{showing.length ? <ul className="rows" style={{ marginTop: 8 }}>{showing.map((c) => <li key={c.id}><Link to={`/campaigns/${encodeURIComponent(c.id)}`}>{c.name}</Link><span className="muted">{coversAll(c) ? "All tablets" : "By area"}</span></li>)}</ul> : <p className="muted">No running campaign covers this tablet.</p>}</section>
  </div></Dialog>;
}

function AddToArea({ ids, onClose }: { ids: string[]; onClose(done?: boolean): void }) {
  const data = useData(), { run } = useStore(), [area, setArea] = useState(data.areas[0]?.id ?? ""), [busy, setBusy] = useState(false);
  return <Dialog title={`Add ${plural(ids.length, "tablet")} to an area`} onClose={() => onClose()} footer={<><button className="btn" onClick={() => onClose()}>Cancel</button><button className="btn btn-primary" disabled={!area || busy} onClick={async () => { setBusy(true); if (await run(() => source.addToArea(area, ids), `${plural(ids.length, "tablet")} added`)) onClose(true); else setBusy(false); }}>Add to area</button></>}>
    {data.areas.length ? <div className="stack"><div className="pickbox">{data.areas.map((a) => <label key={a.id}><input type="radio" name="area" checked={area === a.id} onChange={() => setArea(a.id)} />{a.name}<small>{plural(a.devices.length, "tablet")}</small></label>)}</div><p className="hint">They stay in any areas they are already in.</p></div> : <p>There are no areas yet. Create one from the Areas page first.</p>}</Dialog>;
}
