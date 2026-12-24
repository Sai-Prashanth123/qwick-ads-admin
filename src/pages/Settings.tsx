import { Download, KeyRound, MapPin, Plus, RotateCcw } from "lucide-react";
import { ThemeSwitch } from "../components/Shell";
import { useCallback, useEffect, useState } from "react";
import { Dialog, Field, Pick } from "../components/ui";
import { dateKey, download, fmtDate, plural } from "../lib/domain";
import { source, type Admin } from "../lib/source";
import { messageOf, useData, useStore } from "../lib/store";

export function Settings() {
  const data = useData(), { user, prefs, setPrefs, confirm, run, toast } = useStore(), demo = source.kind === "demo";
  return <>
    <div className="page-head"><h1>Settings</h1></div>
    <div className="panel settings"><section className="setting"><div><h2>Appearance</h2><p>Saved in this browser.</p></div><div className="theme-box"><ThemeSwitch /></div></section>
    <section className="setting"><div><h2>Lists</h2><p>Saved in this browser.</p></div><div className="pair" style={{ maxWidth: 420 }}>
      <label className="field"><span className="label">Campaigns open as</span><Pick label="Campaigns open as" value={prefs.view} onChange={(v) => setPrefs({ view: v as "table" | "grid" })} options={[["grid", "Cards"], ["table", "Table"]]} /></label>
      <label className="field"><span className="label">Rows per page</span><Pick label="Rows per page" value={String(prefs.rows)} onChange={(v) => setPrefs({ rows: Number(v) })} options={[["10", "10"], ["20", "20"], ["50", "50"]]} /></label></div></section>
    <section className="setting"><div><h2>Account</h2></div><div><p className="name" style={{ color: "var(--ink)", marginBottom: 12 }}>{user}</p><button className="btn" onClick={() => { source.signOut().catch((e) => toast(messageOf(e), true)); }}>Sign out</button></div></section>
    <Maps saved={data.mapsKey} />
    {source.admins && <Admins api={source.admins} />}
    <section className="setting"><div><h2>Data source</h2></div><div><p className="name" style={{ color: "var(--ink)" }}>{demo ? "Demo data" : "Live database"}</p><p>{demo ? "These tablets and campaigns are made up and kept in this browser. Nothing you do here reaches a real cab." : "Changes here reach the tablets in cabs."}</p>
      {demo && <button className="btn" style={{ marginTop: 14 }} onClick={async () => { if (await confirm({ title: "Reset demo data?", body: "Your changes are replaced with the original demo tablets, areas and campaigns.", action: "Reset demo data", danger: true })) void run(async () => source.reset?.(), "Demo data reset"); }}><RotateCcw />Reset demo data</button>}</div></section>
    <section className="setting"><div><h2>Backup</h2><p>One JSON file with everything in the panel.</p></div><div><p style={{ marginBottom: 12 }}>{plural(data.tablets.length, "tablet")}, {plural(data.areas.length, "area")} and {plural(data.campaigns.length, "campaign")}.</p><button className="btn" onClick={() => download(`qwick-ads-${dateKey()}.json`, JSON.stringify(data, null, 2), "application/json")}><Download />Download backup</button></div></section></div>
  </>;
}

/** Google shows its map only to websites that bring their own key. */
function Maps({ saved }: { saved: string }) {
  const { run } = useStore(), [key, setKey] = useState(saved), [busy, setBusy] = useState(false), k = key.trim(), bad = k && !/^[A-Za-z0-9_-]{30,80}$/.test(k);
  return <section className="setting"><div><h2>Google Maps</h2><p>For the map in Analytics and in client reports.</p></div><form style={{ maxWidth: 520 }} className="stack" noValidate onSubmit={async (e) => { e.preventDefault(); if (bad || busy) return; setBusy(true); await run(() => source.saveMapsKey(k), k ? "Google Maps key saved" : "Google Maps key removed"); setBusy(false); }}>
    <Field label="Google Maps key" error={bad ? "A key is about 39 letters and numbers and starts with AIza" : null} hint={saved ? "Maps use Google. Remove the key to go back to OpenStreetMap." : "Without a key the maps use OpenStreetMap. Make the key in the client's Google Cloud account: turn on Maps JavaScript API, and allow it only for admin.qwickads.com, because visitors' browsers can see it."}><input value={key} autoComplete="off" spellCheck={false} aria-invalid={!!bad} placeholder="AIza" onChange={(e) => setKey(e.target.value)} /></Field>
    <div><button className="btn" disabled={busy || k === saved}><MapPin />Save key</button></div></form></section>;
}

type Api = NonNullable<typeof source.admins>;
/** Who can sign in to the panel. */
function Admins({ api }: { api: Api }) {
  const { user, confirm, run, toast } = useStore(), [list, setList] = useState<Admin[] | null>(null), [open, setOpen] = useState<"add" | "password" | null>(null);
  const load = useCallback(() => { api.list().then(setList, (e) => toast(messageOf(e), true)); }, [api, toast]);
  useEffect(load, [load]);
  return <section className="setting"><div><h2>Panel admins</h2><p>Everyone here can change campaigns, areas and tablets.</p></div><div style={{ maxWidth: 520 }}>
    <ul className="rows">{list?.map((a) => <li key={a.id}><div><span className="name">{a.email}</span>{a.email === user && <span className="muted"> (you)</span>}<p>Added {fmtDate(a.createdAt)}</p></div>{a.email !== user && <button className="btn" onClick={async () => { if (await confirm({ title: `Remove ${a.email}?`, body: "They are signed out and can no longer open the panel.", action: "Remove admin", danger: true }) && await run(() => api.remove(a.id), "Admin removed")) load(); }}>Remove</button>}</li>)}</ul>
    <div className="filters" style={{ margin: "14px 0 0" }}><button className="btn" onClick={() => setOpen("add")}><Plus />Add admin</button><button className="btn" onClick={() => setOpen("password")}><KeyRound />Change my password</button></div>
    {open && <AccountForm kind={open} api={api} onClose={(done) => { setOpen(null); if (done) load(); }} />}</div></section>;
}
function AccountForm({ kind, api, onClose }: { kind: "add" | "password"; api: Api; onClose(done?: boolean): void }) {
  const { toast } = useStore(), add = kind === "add", [first, setFirst] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  return <Dialog title={add ? "Add an admin" : "Change my password"} onClose={() => onClose()} footer={<><button className="btn" onClick={() => onClose()}>Cancel</button><button className="btn btn-primary" form="account" disabled={busy}>{add ? "Add admin" : "Change password"}</button></>}>
    <form id="account" className="stack" noValidate onSubmit={async (e) => {
      e.preventDefault(); if (busy) return;
      if (!first.trim()) return setErr(add ? "Enter their email address." : "Enter your current password."); if (pw.length < 10) return setErr("Use a password of at least 10 characters.");
      setBusy(true); setErr(null);
      try { await (add ? api.add(first.trim(), pw) : api.password(first, pw)); toast(add ? "Admin added" : "Password changed. Your other devices are signed out."); onClose(true); } catch (x) { setErr(messageOf(x)); setBusy(false); }
    }}>
      <Field label={add ? "Email" : "Current password"}><input autoFocus type={add ? "email" : "password"} autoComplete={add ? "off" : "current-password"} value={first} onChange={(e) => setFirst(e.target.value)} /></Field>
      <Field label={add ? "First password" : "New password"} hint={add ? "At least 10 characters. Tell them in person or by phone, and ask them to change it." : "At least 10 characters."}><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      {err && <p className="err" role="alert">{err}</p>}
    </form></Dialog>;
}
