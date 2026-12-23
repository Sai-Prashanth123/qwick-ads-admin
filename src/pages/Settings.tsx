import { Download, RotateCcw } from "lucide-react";
import { ThemeSwitch } from "../components/Shell";
import { Pick } from "../components/ui";
import { dateKey, download, plural } from "../lib/domain";
import { source } from "../lib/source";
import { messageOf, useData, useStore } from "../lib/store";

export function Settings() {
  const data = useData(), { user, prefs, setPrefs, confirm, run, toast } = useStore(), demo = source.kind === "demo";
  return <>
    <div className="page-head"><h1>Settings</h1></div>
    <div className="panel settings"><section className="setting"><div><h2>Appearance</h2><p>Saved in this browser.</p></div><div className="theme-box"><ThemeSwitch /></div></section>
    <section className="setting"><div><h2>Lists</h2><p>Saved in this browser.</p></div><div className="pair" style={{ maxWidth: 420 }}>
      <label className="field"><span className="label">Campaigns open as</span><Pick label="Campaigns open as" value={prefs.view} onChange={(v) => setPrefs({ view: v as "table" | "grid" })} options={[["table", "Table"], ["grid", "Grid"]]} /></label>
      <label className="field"><span className="label">Rows per page</span><Pick label="Rows per page" value={String(prefs.rows)} onChange={(v) => setPrefs({ rows: Number(v) })} options={[["10", "10"], ["20", "20"], ["50", "50"]]} /></label></div></section>
    <section className="setting"><div><h2>Account</h2></div><div><p className="name" style={{ color: "var(--ink)", marginBottom: 12 }}>{user}</p><button className="btn" onClick={() => { source.signOut().catch((e) => toast(messageOf(e), true)); }}>Sign out</button></div></section>
    <section className="setting"><div><h2>Data source</h2></div><div><p className="name" style={{ color: "var(--ink)" }}>{demo ? "Demo data" : "Live database"}</p><p>{demo ? "These tablets and campaigns are made up and kept in this browser. Nothing you do here reaches a real cab." : "Changes here reach the tablets in cabs."}</p>
      {demo && <button className="btn" style={{ marginTop: 14 }} onClick={async () => { if (await confirm({ title: "Reset demo data?", body: "Your changes are replaced with the original demo tablets, areas and campaigns.", action: "Reset demo data", danger: true })) void run(async () => source.reset?.(), "Demo data reset"); }}><RotateCcw />Reset demo data</button>}</div></section>
    <section className="setting"><div><h2>Backup</h2><p>One JSON file with everything in the panel.</p></div><div><p style={{ marginBottom: 12 }}>{plural(data.tablets.length, "tablet")}, {plural(data.areas.length, "area")} and {plural(data.campaigns.length, "campaign")}.</p><button className="btn" onClick={() => download(`qwick-ads-${dateKey()}.json`, JSON.stringify(data, null, 2), "application/json")}><Download />Download backup</button></div></section></div>
  </>;
}
