import { ExternalLink, Pencil, Plus, QrCode, Smartphone, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CampaignForm } from "../components/forms";
import { adCode, host, QrDialog, QrImage, type Shown } from "../components/qr";
import { Dialog, Empty, Field, Menu, paged, Pick, SearchBox, sortBy, Th, useFilters } from "../components/ui";
import { adCodes, ago, cleanLink, fmt, fmtDateTime, linkError, plural, type Campaign, type Code } from "../lib/domain";
import { qrText } from "../lib/qr";
import { scanLink, source } from "../lib/source";
import { campaignScans, creativeId, fileName } from "../lib/stats";
import { useData, useNow, useStore } from "../lib/store";
import { KINDS } from "./QrMaker";

/** Wi-Fi and UPI codes must be read straight from the picture by the phone or payment app, so they cannot pass through a counted link. */
const COUNTED = KINDS.filter((k) => k.id !== "wifi" && k.id !== "upi");
const opens = (c: Code) => (c.kind === "link" ? host(c.target) : c.kind === "call" ? c.target.slice(4) : c.kind === "whatsapp" ? `+${c.target.match(/wa\.me\/(\d+)/)?.[1] ?? ""}` : c.kind === "map" ? c.fields.place ?? "Map" : c.target);
interface Row { id: string; name: string; what: string; opens: string; scans: number; last: number; code?: Code; campaign?: Campaign; /** The counted address. */ url: string; full: string }

export function QrCodes() {
  const data = useData(), { run, confirm, prefs } = useStore(), f = useFilters(), now = useNow();
  const [form, setForm] = useState<Code | "new" | null>(null), [show, setShow] = useState<Shown | null>(null), [edit, setEdit] = useState<Campaign | null>(null);
  const all = useMemo<Row[]>(() => [
    ...data.codes.map((c) => ({ id: c.id, name: c.name, what: KINDS.find((k) => k.id === c.kind)?.name ?? "Code", opens: opens(c), scans: c.scans, last: data.lastScans[c.id] ?? 0, code: c, url: scanLink(c.id), full: c.target })),
    ...data.campaigns.flatMap((c) => {
      const by = data.adScans[c.id] ?? {}, codes = adCodes(c), { other } = campaignScans(data.days.filter((d) => d.campaignId === c.id), by);
      return [...codes.filter((a) => a.opens).map((a) => ({ id: `${c.id}/${a.id}`, name: adCode(c, a).name, what: fileName(a.url), opens: host(a.opens), full: a.opens, url: scanLink(c.id, a.id), scans: by[a.id] ?? 0, last: data.lastScans[`${c.id}/${a.id}`] ?? 0, campaign: c })),
        // A code printed before ads had their own. It keeps working.
        ...(other && c.checkoutUrl ? [{ id: c.id, name: `${c.name}, printed code`, what: "Names no ad", opens: host(c.checkoutUrl), full: c.checkoutUrl, url: scanLink(c.id), scans: other, last: data.recent.find((s) => s.codeId === c.id && !s.videoId)?.at ?? 0, campaign: c }] : [])];
    }),
  ], [data]);
  const q = f.get("q").trim().toLowerCase(), type = f.get("type"), midnight = new Date(now).setHours(0, 0, 0, 0);
  const rows = sortBy(all.filter((r) => `${r.name} ${r.opens}`.toLowerCase().includes(q) && (!type || (type === "campaign") === !!r.campaign)), f, { name: (r) => r.name, scans: (r) => r.scans, last: (r) => r.last }, "-last");
  const { rows: page, pager } = paged(rows, f, prefs.rows), today = data.recent.filter((s) => s.at >= midnight).length;
  const total = data.codes.reduce((n, c) => n + c.scans, 0) + data.campaigns.reduce((n, c) => n + campaignScans(data.days.filter((d) => d.campaignId === c.id), data.adScans[c.id]).total, 0);
  const remove = async (c: Code) => { if (await confirm({ title: `Delete ${c.name}?`, action: "Delete code", danger: true, body: `Its count of ${plural(c.scans, "scan")} is deleted, and printed copies of the code stop working. This cannot be undone.` })) void run(() => source.deleteCode(c.id), "Code deleted"); };
  return <>
    <div className="page-head"><div><h1>QR codes</h1><p className="muted">{plural(total, "scan")} counted{data.recent.length > 0 && `, ${today >= 50 ? "50 or more" : fmt(today)} today`}</p></div>
      <span className="filters" style={{ margin: 0 }}><a className="btn" href="/qr" target="_blank" rel="noreferrer"><ExternalLink />Public QR maker</a><button className="btn btn-primary" onClick={() => setForm("new")}><Plus />New QR code</button></span></div>
    <div className="panel flush"><div className="filters"><SearchBox label="Search codes" value={f.get("q")} onChange={(v) => f.set({ q: v })} /><Pick label="Type" value={type} onChange={(v) => f.set({ type: v })} options={[["", "All codes"], ["campaign", "Ad codes"], ["own", "Other codes"]]} /></div>
      {!rows.length ? (all.length ? <Empty title="No codes match" action={<button className="btn" onClick={f.clear}>Clear filters</button>}>Try another name or type.</Empty>
        : <Empty title="No QR codes yet" action={<button className="btn btn-primary" onClick={() => setForm("new")}>Make a QR code</button>}>Every scan of a code you make here is counted. Ads with a link get their own code by themselves.</Empty>)
      : <table className="cards"><thead><tr><Th id="name" f={f} or="-last">Code</Th><th>Opens</th><Th id="scans" f={f} or="-last" num>Scans</Th><Th id="last" f={f} or="-last">Last scan</Th><th className="act"><span className="sr">Actions</span></th></tr></thead>
        <tbody>{page.map((r) => <tr key={r.id}><td className="main name-cell"><button className="link with-tile" onClick={() => setShow({ name: r.name, url: r.url, opens: r.full })}><span className="qr-thumb"><QrImage text={r.url} label="" /></span><span>{r.name}<small>{r.what}</small></span></button></td>
          <td data-l="Opens"><span className="clip" title={r.full}>{r.opens}</span></td><td className="num" data-l="Scans">{fmt(r.scans)}</td><td data-l="Last scan">{r.last ? ago(r.last, now) : <span className="muted">{r.scans ? "Not recorded" : "Not scanned yet"}</span>}</td>
          <td className="act"><Menu label={`Actions for ${r.name}`} items={[{ label: "Show and download", icon: QrCode, onClick: () => setShow({ name: r.name, url: r.url, opens: r.full }) }, { label: r.code ? "Edit" : "Edit campaign", icon: Pencil, onClick: () => (r.code ? setForm(r.code) : setEdit(r.campaign!)) }, ...(r.code ? [{ label: "Delete", icon: Trash2, danger: true, onClick: () => void remove(r.code!) }] : [])]} /></td></tr>)}</tbody></table>}
      {pager}</div>
    <section className="panel"><div className="sec-head"><h2>Latest scans</h2></div>
      {data.recent.length ? <ul className="rows">{data.recent.slice(0, 12).map((s) => { const r = all.find((x) => x.id === s.codeId || x.campaign?.id === s.codeId); return <li key={s.id}><div className="name-cell"><span className="tile"><Smartphone /></span><div>{r?.campaign ? <Link to={`/campaigns/${encodeURIComponent(r.campaign.id)}`}>{r.campaign.name}</Link> : <span className="name">{r?.name ?? "Deleted code"}</span>}<small>Scanned with {s.device === "Android" ? "an Android phone" : s.device === "Computer" ? "a computer" : `an ${s.device}`}{(() => { const ad = s.videoId && r?.campaign?.videoUrls.find((u) => creativeId(u) === s.videoId); return `${ad ? ` during ${fileName(ad)}` : ""}${s.tabletId ? `, in ${s.tabletId}` : ""}`; })()}</small></div></div><span className="muted" title={fmtDateTime(s.at)}>{ago(s.at, now)}</span></li>; })}</ul>
        : <p className="muted">When someone scans a code, it shows here within a few seconds.</p>}
      <p className="hint" style={{ marginTop: 14 }}>A scan is counted when the code's link opens. We keep the time and the kind of phone, not who the person is.</p></section>
    {form && <CodeForm code={form === "new" ? null : form} onClose={() => setForm(null)} onMade={(id, name, target) => { setForm(null); if (form === "new") setShow({ name, url: scanLink(id), opens: target }); }} />}
    {show && <QrDialog code={show} onClose={() => setShow(null)} />}
    {edit && <CampaignForm campaign={edit} focusLink onClose={() => setEdit(null)} />}
  </>;
}

function CodeForm({ code, onClose, onMade }: { code: Code | null; onClose(): void; onMade(id: string, name: string, target: string): void }) {
  const { run } = useStore(), [kind, setKind] = useState(code?.kind ?? "link"), [name, setName] = useState(code?.name ?? ""), [fields, setFields] = useState<Record<string, string>>(code?.fields ?? {}), [tried, setTried] = useState(false), [busy, setBusy] = useState(false);
  const k = COUNTED.find((x) => x.id === kind)!, made = qrText(kind, fields, linkError, cleanLink), noName = !name.trim();
  const save = async (e: FormEvent) => {
    e.preventDefault(); setTried(true);
    if (busy || noName || "field" in made) return;
    setBusy(true); let id = code?.id ?? "";
    const c = { name: name.trim(), kind, target: made.text, fields: Object.fromEntries(k.inputs.map((i) => [i.key, (fields[i.key] ?? "").trim()])) };
    if (await run(async () => { if (code) await source.patchCode(code.id, c); else id = await source.addCode(c); }, code ? "Code saved" : "Code made")) onMade(id, c.name, c.target); else setBusy(false);
  };
  return <Dialog title={code ? `Edit ${code.name}` : "New QR code"} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="code" disabled={busy}>{code ? "Save changes" : "Make code"}</button></>}>
    <form id="code" className="stack" noValidate onSubmit={(e) => void save(e)}>
      <Field label="Name" hint="Only you see this, for example Koti shop counter card." error={tried && noName ? "Enter a name" : null}><input autoFocus maxLength={80} value={name} aria-invalid={tried && noName} onChange={(e) => setName(e.target.value)} /></Field>
      <fieldset><legend className="label">When someone scans it</legend><div className="uses">{COUNTED.map(({ id, name: n, use, icon: Icon }) => <label key={id}><input type="radio" name="kind" className="sr" checked={kind === id} onChange={() => { setKind(id); setTried(false); }} /><Icon aria-hidden /><span><b>{n}</b><small>{use}</small></span></label>)}</div></fieldset>
      {k.inputs.map((i) => { const err = tried && "field" in made && made.field === i.key ? made.error : null; return <Field key={`${kind}-${i.key}`} label={i.label} hint={i.hint} error={err}><input type={i.type ?? "text"} autoCapitalize={i.type === "url" ? "none" : undefined} autoComplete="off" value={fields[i.key] ?? ""} placeholder={i.placeholder} aria-invalid={!!err} onChange={(e) => setFields((o) => ({ ...o, [i.key]: e.target.value }))} /></Field>; })}
      <p className="hint">{code ? "Printed copies keep working and open the new details." : "You can change where it leads later without printing it again."} {!code && <>For UPI or Wi-Fi use the <a href="/qr" target="_blank" rel="noreferrer">public QR maker</a>. Those codes are read by the phone itself, so they cannot be counted.</>}</p>
    </form></Dialog>;
}
