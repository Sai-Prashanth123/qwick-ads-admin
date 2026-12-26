import { TabletArrivals } from "../components/Arrivals";
import { BatteryCharging, BatteryLow, BatteryMedium, Copy, Download, KeyRound, List, Map as MapIcon, MapPin, Plus, ShieldCheck, ShieldOff, TabletSmartphone, Trash2 } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { AreaForm, CheckList } from "../components/forms";
import { Dialog, Empty, Field, Menu, paged, Pick, SearchBox, sortBy, Th, useFilters, type MenuItem } from "../components/ui";
import { ago, areasOf, coversAll, dateKey, download, fmt, fmtDateTime, isAdminTablet, lastPlayed, linkOf, lockReason, mapUrl, placeProblem, playsToday, plural, statusOf, sumPlays, toCsv, within, type Health, type Tablet } from "../lib/domain";
import { source, type PairCode } from "../lib/source";
import { messageOf, useData, useNow, useStore } from "../lib/store";

export const TabletMap = lazy(() => import("../components/TabletMap"));
const systemOf = (t: { androidVersion: string }) => (!t.androidVersion || t.androidVersion.startsWith("iOS") ? t.androidVersion : `Android ${t.androidVersion}`);

export const LinkTag = ({ t, now }: { t: Pick<Health, "lastSeenAt">; now: number }) => { const l = linkOf(t, now); return <span className={`status ${l === "Online" ? "s-running" : l === "Offline" ? "s-off" : "s-idle"}`}>{l}</span>; };
function Battery({ t }: { t: Health }) {
  if (t.battery === null) return <span className="muted">–</span>;
  const low = t.battery < 20 && !t.charging, Icon = t.charging ? BatteryCharging : low ? BatteryLow : BatteryMedium;
  return <span className={low ? "batt low" : "batt"}><Icon aria-hidden />{t.battery}%<span className="sr">{t.charging ? ", charging" : low ? ", low" : ""}</span></span>;
}
/** Tablets a map cannot show, each with the reason. */
export function NoPlace({ tablets, onOpen }: { tablets: Tablet[]; onOpen(id: string): void }) {
  if (!tablets.length) return null;
  return <div className="no-place"><h3>Not on the map</h3><ul className="rows">{tablets.slice(0, 20).map((t) => <li key={t.id}><button className="link" onClick={() => onOpen(t.id)}>{t.id}</button><span className="muted">{placeProblem(t)?.short ?? "No position received"}</span></li>)}</ul>{tablets.length > 20 && <p className="muted">and {tablets.length - 20} more</p>}</div>;
}
const Activity = ({ t }: { t: Tablet }) => (playsToday(t) > 0 ? <span className="status s-running">Active today</span> : <span className="status s-idle">No plays today</span>);

export function Tablets() {
  const data = useData(), { prefs, run, confirm } = useStore(), f = useFilters();
  const now = useNow(30_000), link = f.get("link"), view = f.get("view");
  const [chosen, setChosen] = useState<string[]>([]), [adding, setAdding] = useState(false), [pairing, setPairing] = useState<Tablet | "new" | null>(null), [placing, setPlacing] = useState<Tablet | null>(null);
  const q = f.get("q").trim().toLowerCase(), activity = f.get("activity"), role = f.get("role"), area = f.get("area");
  const rows = sortBy(data.tablets.filter((t) => t.id.toLowerCase().includes(q)
    && (!link || linkOf(t, now) === link) && (!activity || (playsToday(t) > 0) === (activity === "active")) && (!role || isAdminTablet(t) === (role === "admin"))
    && (!area || (area === "none" ? !areasOf(t.id, data.areas).length : areasOf(t.id, data.areas).some((a) => a.id === area)))), f, {
    id: (t) => t.id, area: (t) => areasOf(t.id, data.areas).map((a) => a.name).join(", ") || "\uffff", status: (t) => ["Online", "Offline", "Not reporting"].indexOf(linkOf(t, now)), battery: (t) => t.battery ?? -1, plays: (t) => playsToday(t), last: (t) => t.lastSeenAt,
  }, "id");
  const { rows: page, pager } = paged(rows, f, prefs.rows);
  const picked = chosen.filter((id) => rows.some((t) => t.id === id)), whole = page.length > 0 && page.every((t) => picked.includes(t.id));
  const open = data.tablets.find((t) => t.id === f.get("open")), close = () => f.set({ open: "", page: f.get("page") });

  const items = (t: Tablet): MenuItem[] => {
    const lock = lockReason(t, data.tablets), admin = isAdminTablet(t);
    return [
      { label: t.paired ? "Connect again" : "Pairing code", icon: KeyRound, onClick: () => setPairing(t) },
      { label: "Choose areas", icon: MapPin, onClick: () => setPlacing(t) },
      admin ? { label: "Remove admin", icon: ShieldOff, disabled: lock, onClick: async () => { if (await confirm({ title: `Remove admin from ${t.id}?`, body: "This username will no longer be an admin in the Qwick Ads app.", action: "Remove admin" })) void run(() => source.setAdmin(t.id, false), "Admin removed"); } }
        : { label: "Make admin", icon: ShieldCheck, onClick: async () => { if (await confirm({ title: `Make ${t.id} an admin?`, body: "This marks the username as an admin in the Qwick Ads app. Signing in to this panel is a separate account.", action: "Make admin" })) void run(() => source.setAdmin(t.id, true), "Admin added"); } },
      { label: "Delete", icon: Trash2, danger: true, disabled: lock, onClick: async () => {
        const inAreas = areasOf(t.id, data.areas);
        if (await confirm({ title: `Delete ${t.id}?`, action: "Delete tablet", danger: true, body: `The tablet's record is deleted${inAreas.length ? ` and it is removed from ${inAreas.map((a) => a.name).join(", ")}` : ""}. This cannot be undone.` })
          && await run(() => source.deleteTablet(t.id), "Tablet deleted")) { setChosen((x) => x.filter((i) => i !== t.id)); if (open) close(); }
      } },
    ];
  };
  const most = Math.max(1, ...data.tablets.map((t) => playsToday(t)));
  const online = data.tablets.filter((t) => linkOf(t, now) === "Online").length, lost = rows.filter((t) => t.lat === null);
  const newest = data.tablets.reduce((v, t) => (t.appVersion.localeCompare(v, "en", { numeric: true }) > 0 ? t.appVersion : v), "");
  return <>
    <div className="page-head"><div><h1>Tablets</h1><p className="muted">{online} of {data.tablets.length} online, {plural(sumPlays(data.tablets), "play")} today</p></div>
      <button className="btn" disabled={!rows.length} onClick={() => download(`tablets-${dateKey()}.csv`, toCsv([["Tablet", "Areas", "Role", "Status", "Last active", "Plays today", "Last played", "Model", "System", "App version", "Battery %", "Network", "Latitude", "Longitude"], ...rows.map((t) => [t.id, areasOf(t.id, data.areas).map((a) => a.name).join("; "), isAdminTablet(t) ? "Admin" : "User", linkOf(t, now), t.lastSeenAt ? new Date(t.lastSeenAt).toISOString() : "", playsToday(t), t.lastViewDate, t.model, systemOf(t), t.appVersion, t.battery ?? "", t.network, t.lat ?? "", t.lng ?? ""])]), "text/csv")}><Download />Export CSV</button><button className="btn btn-primary" onClick={() => setPairing("new")}><Plus />Add tablet</button></div>
    <div className="panel flush"><div className="filters"><SearchBox label="Search tablets" value={f.get("q")} onChange={(v) => f.set({ q: v })} />
      <Pick label="Status" value={link} onChange={(v) => f.set({ link: v })} options={[["", "Any status"], ["Online", "Online"], ["Offline", "Offline"], ["Not reporting", "Not reporting"]]} />
      <Pick label="Activity" value={activity} onChange={(v) => f.set({ activity: v })} options={[["", "Any activity"], ["active", "Active today"], ["idle", "No plays today"]]} />
      <Pick label="Area" value={area} onChange={(v) => f.set({ area: v })} options={[["", "Any area"], ["none", "Not in an area"], ...data.areas.map((a) => [a.id, a.name] as [string, string])]} />
      <Pick label="Role" value={role} onChange={(v) => f.set({ role: v })} options={[["", "Any role"], ["admin", "Admins"], ["user", "Users"]]} />
      <div className="end"><div className="seg labelled" role="group" aria-label="Layout"><button aria-pressed={view !== "map"} onClick={() => f.set({ view: "" })}><List />List</button><button aria-pressed={view === "map"} onClick={() => f.set({ view: "map" })}><MapIcon />Map</button></div></div></div>
    {view !== "map" && picked.length > 0 && <div className="selbar"><b>{plural(picked.length, "tablet")} selected</b>{rows.length > picked.length && <button className="link" onClick={() => setChosen(rows.map((t) => t.id))}>Select all {rows.length}</button>}<button className="btn" onClick={() => setAdding(true)}><MapPin />Add to area</button><button className="btn" onClick={() => setChosen([])}>Clear</button></div>}
    {!rows.length ? (data.tablets.length ? <Empty title="No tablets match" action={<button className="btn" onClick={f.clear}>Clear filters</button>}>Try another name, area or activity.</Empty>
      : <Empty title="No tablets yet" action={<button className="btn btn-primary" onClick={() => setPairing("new")}>Add a tablet</button>}>Add a tablet to get its pairing code, then type the code into the Qwick Ads app on it.</Empty>)
    : view === "map" ? <><Suspense fallback={<div className="map" role="status" aria-label="Loading map" />}><TabletMap tablets={rows} now={now} onOpen={(id) => f.set({ open: id })} /></Suspense><div className="legend pad"><span><i className="dot on" />Online</span><span><i className="dot" />Offline, at its last position</span></div><NoPlace tablets={lost} onOpen={(id) => f.set({ open: id })} /></>
    : <table className="cards"><thead><tr><th className="chk"><input type="checkbox" aria-label="Select this page" checked={whole} onChange={() => setChosen(whole ? chosen.filter((id) => !page.some((t) => t.id === id)) : [...new Set([...chosen, ...page.map((t) => t.id)])])} /></th>
        <Th id="id" f={f} or="id">Tablet</Th><Th id="area" f={f} or="id">Areas</Th><Th id="status" f={f} or="id">Status</Th><Th id="last" f={f} or="id">Last active</Th><Th id="battery" f={f} or="id">Battery</Th><Th id="plays" f={f} or="id" num>Plays today</Th><th className="act"><span className="sr">Actions</span></th></tr></thead>
      <tbody>{page.map((t) => <tr key={t.id} className="has-chk"><td className="chk"><input type="checkbox" aria-label={`Select ${t.id}`} checked={picked.includes(t.id)} onChange={() => setChosen((x) => (x.includes(t.id) ? x.filter((i) => i !== t.id) : [...x, t.id]))} /></td>
        <td className="main name-cell"><button className="link with-tile" onClick={() => f.set({ open: t.id, page: f.get("page") })}><span className="tile"><TabletSmartphone /></span><span>{t.id}<small>{t.model || "Model not reported"}</small></span></button></td>
        <td data-l="Areas">{areasOf(t.id, data.areas).map((a) => a.name).join(", ") || <button className="link" onClick={() => setPlacing(t)}>Choose an area</button>}</td><td data-l="Status"><LinkTag t={t} now={now} /></td><td data-l="Last active">{ago(t.lastSeenAt, now)}</td><td data-l="Battery"><Battery t={t} /></td><td data-l="Plays today" className="num"><span className="meter"><span className="rail" aria-hidden><i style={{ width: `${(playsToday(t) / most) * 100}%` }} /></span>{fmt(playsToday(t))}</span></td>
        <td className="act"><Menu label={`Actions for ${t.id}`} items={items(t)} /></td></tr>)}</tbody></table>}
    {view !== "map" && pager}</div>
    {open && <TabletSheet key={open.id} onAreas={() => setPlacing(open)} t={open} now={now} newest={newest} onClose={close} actions={<Menu label="Actions" items={items(open)} trigger={<span className="btn">Manage tablet</span>} />} />}
    {pairing && <PairForm tablet={pairing === "new" ? null : pairing} onClose={() => setPairing(null)} />}
    {placing && <TabletAreas t={placing} onClose={() => setPlacing(null)} />}
    {adding && <AddToArea ids={picked} onClose={(done) => { setAdding(false); if (done) setChosen([]); }} />}
  </>;
}

function TabletSheet({ t, now, newest, onClose, onAreas, actions }: { onAreas(): void; t: Tablet; now: number; newest: string; onClose(): void; actions: React.ReactNode }) {
  const data = useData(), mine = areasOf(t.id, data.areas), wrong = placeProblem(t), [pin, setPin] = useState(false);
  const showing = data.campaigns.filter((c) => statusOf(c, now) === "Running" && (coversAll(c) || mine.some((a) => c.areaIds.includes(a.id))));
  return <Dialog sheet title={t.id} onClose={onClose} footer={actions}><div className="stack">
    <div><LinkTag t={t} now={now} />{linkOf(t, now) === "Not reporting" ? <p className="hint" style={{ marginTop: 10 }}>{t.paired ? "The app is connected but has not sent its first report yet." : "The app on this tablet is not connected yet. Get a pairing code from Manage tablet and type it into the app."}</p> : <p className="hint" style={{ marginTop: 10 }}>{linkOf(t, now) === "Offline" ? "No report for over 12 minutes. The cab may be off the road, or the tablet has no power or internet." : "Reporting normally."}</p>}</div>
    <section><h3>Device</h3><dl className="facts" style={{ marginTop: 8 }}><dt>Last active</dt><dd>{t.lastSeenAt ? <>{ago(t.lastSeenAt, now)}<br /><span className="muted">{fmtDateTime(t.lastSeenAt)}</span></> : "Never"}</dd><dt>Model</dt><dd>{t.model || "Not reported"}</dd><dt>System</dt><dd>{systemOf(t) || "Not reported"}</dd><dt>App version</dt><dd>{t.appVersion ? <>{t.appVersion}{t.appVersion !== newest && <span className="muted"> ({newest} is available)</span>}</> : "Not reported"}</dd><dt>Battery</dt><dd>{t.battery === null ? "Not reported" : `${t.battery}%${t.charging ? ", charging" : ""}`}</dd><dt>Network</dt><dd>{t.network || "Not reported"}</dd><dt>PIN to leave the ads</dt><dd>{!t.pin ? "Not reported, needs app 2.1.1" : <>{pin && <b className="pin-code">{t.pin}</b>}<button className="link" onClick={() => setPin(!pin)}>{pin ? "Hide" : "Show"}</button></>}</dd>
      <dt>Location</dt><dd>{t.lat !== null && t.lng !== null ? <><a href={mapUrl(t.lat, t.lng)} target="_blank" rel="noreferrer">Open in Google Maps</a><br /><span className="muted">{t.lat.toFixed(4)}, {t.lng.toFixed(4)}{t.accuracy !== null && `, ${within(t.accuracy)}`}{t.locationAt > 0 && `, ${ago(t.locationAt, now).toLowerCase()}`}</span></> : wrong?.short ?? "Not reported"}</dd></dl>
      {wrong && <p className="fix">{t.lat !== null && <b>{wrong.short}. </b>}{wrong.fix}</p>}</section>
    {t.lat !== null && t.lng !== null && <Suspense fallback={<div className="map small" />}><TabletMap small tablets={[t]} now={now} /></Suspense>}
    <section><h3>Playback</h3><dl className="facts" style={{ marginTop: 8 }}><dt>Activity</dt><dd><Activity t={t} /></dd><dt>Plays today</dt><dd>{fmt(playsToday(t))}</dd><dt>Last played</dt><dd>{lastPlayed(t)}</dd><dt>Role</dt><dd>{isAdminTablet(t) ? "Admin" : "User"}</dd></dl></section>
    <TabletArrivals t={t} />
    <section><div className="head-row"><h3>Areas</h3><button className="link" onClick={onAreas}>{mine.length ? "Change" : "Choose an area"}</button></div>{mine.length ? <ul className="rows" style={{ marginTop: 8 }}>{mine.map((a) => <li key={a.id}><Link to={`/areas?open=${encodeURIComponent(a.id)}`}>{a.name}</Link></li>)}</ul> : <p className="muted">Not in an area, so it only gets campaigns set to all tablets.</p>}</section>
    <section><h3>Campaigns it should be playing</h3>{showing.length ? <ul className="rows" style={{ marginTop: 8 }}>{showing.map((c) => <li key={c.id}><Link to={`/campaigns/${encodeURIComponent(c.id)}`}>{c.name}</Link><span className="muted">{coversAll(c) ? "All tablets" : "By area"}</span></li>)}</ul> : <p className="muted">No running campaign covers this tablet.</p>}</section>
  </div></Dialog>;
}

/** Registers a tablet if it is new, then shows the code that connects its app. */
function PairForm({ tablet, onClose }: { tablet: Tablet | null; onClose(): void }) {
  const { refresh, toast } = useStore(), data = useData(), [id, setId] = useState(tablet?.id ?? ""), [area, setArea] = useState(""), [areaErr, setAreaErr] = useState<string | null>(null), [newArea, setNewArea] = useState(false), [pair, setPair] = useState<PairCode | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const name = id.trim(), bad = !name ? "Enter a name for the tablet" : !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name) ? "Use letters, numbers, dots, dashes or underscores, without spaces" : !tablet && data.tablets.some((t) => t.id.toLowerCase() === name.toLowerCase()) ? "A tablet with this name already exists" : null;
  const get = async () => {
    const noArea = !tablet && !area ? "Choose where this cab drives, or that it has no area yet" : null;
    setErr(bad); setAreaErr(noArea);
    if (bad || noArea) return;
    setBusy(true); setErr(null);
    try { setPair(await (tablet ? source.pairCode(name) : source.addTablet(name, area === "none" ? [] : [area]))); void refresh(); } catch (e) { setErr(messageOf(e)); } finally { setBusy(false); }
  };
  const shown = pair && `${pair.code.slice(0, 4)} ${pair.code.slice(4)}`;
  return <><Dialog title={pair ? `Connect ${name}` : tablet ? `Connect ${tablet.id}${tablet.paired ? " again" : ""}` : "Add a tablet"} onClose={onClose} footer={pair ? <button className="btn btn-primary" onClick={onClose}>Done</button> : <><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="pair" disabled={busy}>{busy ? "Getting code" : tablet ? "Get pairing code" : "Add tablet"}</button></>}>
    {pair ? <div className="stack"><div><p>Type this name and code into the Qwick Ads app on the tablet.</p><dl className="facts sum" style={{ marginTop: 14 }}><dt>Tablet name</dt><dd>{name}</dd><dt>Pairing code</dt><dd className="code">{shown}</dd></dl></div>
        <div className="filters" style={{ margin: 0 }}><button className="btn" onClick={() => { navigator.clipboard.writeText(`${name} ${pair.code}`).then(() => toast("Name and code copied"), () => toast("They could not be copied. Write them down instead.", true)); }}><Copy />Copy</button></div>
        <p className="hint">The code works once, until {fmtDateTime(pair.expiresAt)}. It is not shown again, but you can get a new one at any time.{source.kind === "demo" && " This is the demo, so the code does not connect a real tablet."}</p></div>
      : <form id="pair" className="stack" noValidate onSubmit={(e) => { e.preventDefault(); void get(); }}>{tablet ? <><p>{tablet.paired ? "Use this after the app was reinstalled or the tablet was replaced. The tablet connected now keeps working until the new code is used, and then stops." : "You get a code to type into the Qwick Ads app on this tablet."}</p>{err && <p className="err" role="alert">{err}</p>}</> : <><Field label="Tablet name" error={err} hint="For example hyd-cab-042. It cannot be changed later."><input autoFocus autoCapitalize="none" autoComplete="off" maxLength={64} value={id} aria-invalid={!!err} onChange={(e) => { setId(e.target.value); setErr(null); }} /></Field>
        <div><Field label="Area" error={areaErr} hint="Campaigns for this area play on the tablet. You can change it later."><select value={area} aria-invalid={!!areaErr} onChange={(e) => { setArea(e.target.value); setAreaErr(null); }}><option value="" disabled>Choose an area</option>{data.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="none">No area yet</option></select></Field><button type="button" className="link" style={{ marginTop: 8 }} onClick={() => setNewArea(true)}>New area</button></div></>}</form>}
  </Dialog>{newArea && <AreaForm onClose={() => setNewArea(false)} onCreated={(x) => { setArea(x); setAreaErr(null); }} />}</>;
}

/** Which areas one tablet belongs to. */
export function TabletAreas({ t, onClose }: { t: Tablet; onClose(): void }) {
  const data = useData(), { run } = useStore(), [chosen, setChosen] = useState(() => areasOf(t.id, data.areas).map((a) => a.id)), [busy, setBusy] = useState(false), [newArea, setNewArea] = useState(false);
  return <><Dialog title={`Areas of ${t.id}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); if (await run(() => source.setTabletAreas(t.id, chosen.filter((id) => data.areas.some((a) => a.id === id))), "Areas saved")) onClose(); else setBusy(false); }}>{busy ? "Saving" : "Save"}</button></>}>
    <div className="stack">{data.areas.length ? <div><CheckList search="Search areas" empty="No areas match." chosen={chosen} onChange={setChosen} items={data.areas.map((a) => ({ id: a.id, label: a.name, note: plural(a.devices.length, "tablet") }))} /></div> : <p>There are no areas yet.</p>}
      <div><button type="button" className="link" onClick={() => setNewArea(true)}>New area</button></div>
      <p className="hint">The tablet plays campaigns for these areas, and campaigns for all tablets.</p></div>
  </Dialog>{newArea && <AreaForm onClose={() => setNewArea(false)} onCreated={(id) => setChosen((x) => [...x, id])} />}</>;
}

function AddToArea({ ids, onClose }: { ids: string[]; onClose(done?: boolean): void }) {
  const data = useData(), { run } = useStore(), [area, setArea] = useState(data.areas[0]?.id ?? ""), [busy, setBusy] = useState(false);
  return <Dialog title={`Add ${plural(ids.length, "tablet")} to an area`} onClose={() => onClose()} footer={<><button className="btn" onClick={() => onClose()}>Cancel</button><button className="btn btn-primary" disabled={!area || busy} onClick={async () => { setBusy(true); if (await run(() => source.addToArea(area, ids), `${plural(ids.length, "tablet")} added`)) onClose(true); else setBusy(false); }}>Add to area</button></>}>
    {data.areas.length ? <div className="stack"><div className="pickbox">{data.areas.map((a) => <label key={a.id}><input type="radio" name="area" checked={area === a.id} onChange={() => setArea(a.id)} />{a.name}<small>{plural(a.devices.length, "tablet")}</small></label>)}</div><p className="hint">They stay in any areas they are already in.</p></div> : <p>There are no areas yet. Create one from the Areas page first.</p>}</Dialog>;
}
