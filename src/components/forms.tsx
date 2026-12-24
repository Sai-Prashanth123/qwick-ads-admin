import { ArrowDown, ArrowUp, ImageUp, Play, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import {
  addDuration, campaignPatch, cleanLink, coversAll, creativeId, extendEnd, fmtDateTime, hasTarget, linkError, linkMap, newCampaign, plural, reach, UNITS, videoUrlError,
  type Area, type Campaign, type Unit,
} from "../lib/domain";
import { linkFromQr, readQr } from "../lib/qrread";
import { scanLink, source } from "../lib/source";
import { messageOf, useData, useStore } from "../lib/store";
import { host, QrImage } from "./qr";
import { Dialog, Field, Pick, SearchBox, VideoThumb } from "./ui";

const wholeNumber = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN);
const unitOptions = UNITS.map((u) => [u, u[0].toUpperCase() + u.slice(1)] as [string, string]);

/** Closing asks first when something was changed. */
function useGuard(snapshot: unknown, onClose: () => void) {
  const { confirm } = useStore();
  const now = JSON.stringify(snapshot), first = useRef(now);
  return async () => {
    if (now === first.current || await confirm({ title: "Discard changes?", body: "What you entered has not been saved.", action: "Discard changes", danger: true })) onClose();
  };
}

export function CheckList({ items, chosen, onChange, search, empty }: {
  items: { id: string; label: string; note?: string }[]; chosen: string[]; onChange(ids: string[]): void; search: string; empty: string;
}) {
  const [q, setQ] = useState("");
  const shown = items.filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return <>
    <div className="filters" style={{ margin: 0 }}><SearchBox value={q} onChange={setQ} label={search} />
      <button type="button" className="link" onClick={() => onChange([...new Set([...chosen, ...shown.map((i) => i.id)])])}>Select {q ? "matching" : "all"}</button>
      {chosen.length > 0 && <button type="button" className="link" onClick={() => onChange([])}>Clear {chosen.length}</button>}
    </div>
    <div className="pickbox">
      {shown.map((i) => <label key={i.id}><input type="checkbox" checked={chosen.includes(i.id)} onChange={() => toggle(i.id)} />{i.label}{i.note && <small>{i.note}</small>}</label>)}
      {!shown.length && <p className="muted">{items.length ? `Nothing matches “${q}”.` : empty}</p>}
    </div>
  </>;
}

/** Every place an ad can play, all in view: tick all tablets, or one or more areas. */
function Places({ all, areas, onChange }: { all: boolean; areas: string[]; onChange(all: boolean, areas: string[]): void }) {
  const data = useData(), [q, setQ] = useState(""), many = data.areas.length > 8;
  const gone = areas.filter((id) => !data.areas.some((a) => a.id === id)), shown = data.areas.filter((a) => !many || a.name.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => onChange(false, areas.includes(id) ? areas.filter((x) => x !== id) : [...areas, id]);
  return <>
    {many && <SearchBox value={q} onChange={setQ} label="Search areas" />}
    <div className="pickbox places">
      <label><input type="checkbox" checked={all} onChange={() => onChange(!all, [])} />All tablets<small>{plural(data.tablets.length, "tablet")}</small></label>
      {gone.map((id) => <label key={id}><input type="checkbox" checked onChange={() => toggle(id)} />Deleted area<small>Untick to remove</small></label>)}
      {shown.map((a) => <label key={a.id}><input type="checkbox" checked={areas.includes(a.id)} onChange={() => toggle(a.id)} />{a.name}<small>{plural(reach([a.id], data).length, "tablet")}</small></label>)}
      {!data.areas.length && <p className="muted">No areas yet. Create one to run ads in one part of the city.</p>}
      {many && !shown.length && <p className="muted">Nothing matches “{q}”.</p>}
    </div>
  </>;
}

/** Where one ad's own QR code leads: typed, or read from a picture of a QR code. */
function AdQr({ n, value, onChange, fallback, code, bad }: { /** The ad's place in the list, when there are several. */ n?: number; value: string; onChange(v: string): void; /** The campaign's link. */ fallback: string; /** The counted address, once it is known. */ code?: string; bad: boolean }) {
  const data = useData(), file = useRef<HTMLInputElement>(null), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), [busy, setBusy] = useState(false), [left, setLeft] = useState(false);
  const err = (bad || left) && linkError(value), link = value.trim() && !linkError(value) ? cleanLink(value) : "", to = link || (!value.trim() && fallback && !linkError(fallback) ? cleanLink(fallback) : ""), of = n ? ` of ad ${n}` : "";
  const read = async (f?: File) => {
    if (!f) return; setBusy(true); setNote(null);
    try {
      const text = await readQr(f), r = text === null ? { error: "No QR code was found in this picture. Use a sharp, straight picture of the code." } : linkFromQr(text, data);
      if ("link" in r) { onChange(r.link); setNote({ text: `Read from your picture: it opens ${host(r.link)}` }); } else setNote({ text: r.error, bad: true });
    } catch (e) { setNote({ text: messageOf(e), bad: true }); } finally { setBusy(false); if (file.current) file.current.value = ""; }
  };
  return <div className="ad-qr">
    <span className={to ? "qr-thumb" : "qr-thumb none"}>{to && <QrImage text={code ?? to} label={`QR code${of}`} />}</span>
    <input type="url" inputMode="url" autoCapitalize="none" value={value} aria-label={`QR code link${of}`} aria-invalid={!!err} placeholder={fallback ? "QR code opens the campaign link" : "Link for this ad's QR code"} onChange={(e) => { onChange(e.target.value); setLeft(false); setNote(null); }} onBlur={() => { setLeft(true); onChange(cleanLink(value)); }} />
    <button type="button" className="btn" disabled={busy} aria-label={`Upload QR code${of}`} onClick={() => file.current?.click()}><ImageUp />{busy ? "Reading" : "Upload QR"}</button>
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void read(e.target.files?.[0])} />
    {(err || note) && <p className={err || note?.bad ? "err" : "hint"} role="status">{err || note?.text}</p>}
  </div>;
}

/** Adds one more ad to a business's campaign. */
export function AdForm({ campaign: c, onClose }: { campaign: Campaign; onClose(): void }) {
  const { run } = useStore(), [url, setUrl] = useState(""), [qr, setQr] = useState(""), [tried, setTried] = useState(false), [saving, setSaving] = useState(false);
  const link = url.trim(), err = videoUrlError(url) ?? (c.videoUrls.includes(link) ? "This ad is already in the campaign" : null), show = (tried || !!link) && err;
  return <Dialog title={`Add an ad to ${c.name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="ad-form" disabled={saving}>{saving ? "Saving" : "Add ad"}</button></>}>
    <form id="ad-form" className="stack" noValidate onSubmit={async (e) => {
      e.preventDefault(); setTried(true); if (err || linkError(qr) || saving) return; setSaving(true);
      const videoUrls = [...c.videoUrls.filter(Boolean), link];
      if (await run(() => source.patchCampaign(c.id, { videoUrls, videoUrl: videoUrls[0], adLinks: { ...c.adLinks, ...linkMap([link], [qr]) } }), "Ad added")) onClose(); else setSaving(false);
    }}>
      <Field label="Ad video link" error={show || null} hint="A direct link to an MP4 file. It plays in the same areas and until the same date as the rest of this campaign.">
        <input type="url" autoFocus autoCapitalize="none" value={url} placeholder="https://" aria-invalid={!!show} onChange={(e) => setUrl(e.target.value)} /></Field>
      <div className="field"><span className="label">QR code for this ad (optional)</span><AdQr value={qr} onChange={setQr} fallback={c.checkoutUrl} code={err ? undefined : scanLink(c.id, creativeId(link))} bad={tried} />
        <p className="hint">Type a link, or upload a picture of the brand's QR code. The tablet shows a code to the same page that also counts each scan.</p></div>
      {!err && <VideoThumb url={link} controls />}
    </form>
  </Dialog>;
}

export function CampaignForm({ campaign: c, focusLink, onClose }: { campaign?: Campaign; focusLink?: boolean; onClose(): void }) {
  const data = useData(), { run } = useStore();
  const key = useRef(0);
  const [name, setName] = useState(c?.name ?? "");
  const [videos, setVideos] = useState(() => (c?.videoUrls.length ? c.videoUrls : [""]).map((url) => ({ k: key.current++, url, qr: c?.adLinks[creativeId(url)] ?? "" })));
  const [all, setAll] = useState(c ? coversAll(c) : true);
  const [areas, setAreas] = useState<string[]>(c && !coversAll(c) ? c.areaIds : []);
  const [value, setValue] = useState(String(c?.durationValue ?? 1));
  const [unit, setUnit] = useState<Unit>(c?.durationUnit ?? "weeks");
  const [target, setTarget] = useState(c && hasTarget(c.targetViews) ? String(c.targetViews) : "");
  const [link, setLink] = useState(c?.checkoutUrl ?? ""), [left, setLeft] = useState(false);
  const [tried, setTried] = useState(false), [saving, setSaving] = useState(false), [watching, setWatching] = useState<string | null>(null), [newArea, setNewArea] = useState(false);
  const close = useGuard([name, videos.map((v) => [v.url, v.qr]), all, areas, value, unit, target, link], onClose);

  const n = wholeNumber(value), t = target.trim() ? wholeNumber(target) : null;
  const okN = n >= 1 && n <= 1000, moved = !c || n !== c.durationValue || unit !== c.durationUnit;
  const end = okN ? (moved ? addDuration(c?.startDate || Date.now(), n, unit) : c.endDate) : 0;
  const gone = areas.filter((id) => !data.areas.some((a) => a.id === id));
  const urlErr = videos.map((v, i) => videoUrlError(v.url) ?? (videos.findIndex((x) => x.url.trim() === v.url.trim()) < i ? "This link is already in the list" : null));
  const errs = {
    name: !name.trim() ? "Enter the business name" : name.trim().length > 80 ? "Keep the name under 80 characters" : null,
    areas: all ? null : !areas.length ? "Choose at least one area, or all tablets" : gone.length ? "Remove the deleted area before saving" : null,
    value: !okN ? "Enter a whole number from 1 to 1000" : moved && end <= Date.now() ? "This ends in the past. Choose a longer duration" : null,
    target: t !== null && !(t >= 1 && t < 999_999_999) ? "Enter a whole number, or leave it empty" : null,
    link: linkError(link),
  };
  const invalid = Object.values(errs).some(Boolean) || urlErr.some(Boolean) || videos.some((v) => linkError(v.qr));
  const count = reach(all ? ["all"] : areas, data).length;
  const move = (i: number, by: number) => setVideos((v) => { const x = [...v]; [x[i], x[i + by]] = [x[i + by], x[i]]; return x; });

  async function save(e: FormEvent) {
    e.preventDefault(); setTried(true);
    if (invalid || saving) { setTimeout(() => document.querySelector<HTMLElement>("dialog.sheet [aria-invalid=true], dialog.sheet .err")?.scrollIntoView({ block: "center" })); return; }
    setSaving(true);
    const draft = { name, videoUrls: videos.map((v) => v.url), adLinks: videos.map((v) => v.qr), areaIds: all ? ["all"] : areas, durationValue: n, durationUnit: unit, target: t, link };
    const ok = await run(() => (c ? source.patchCampaign(c.id, campaignPatch(c, draft)) : source.addCampaign(newCampaign(draft))), c ? "Changes saved" : "Campaign created");
    if (ok) onClose(); else setSaving(false);
  }
  return (
    <Dialog sheet title={c ? "Edit campaign" : "New campaign"} onClose={() => void close()} footer={<>
      <button className="btn" type="button" onClick={() => void close()}>Cancel</button>
      <button className="btn btn-primary" form="campaign-form" disabled={saving}>{saving ? "Saving" : c ? "Save changes" : "Create campaign"}</button></>}>
      <form id="campaign-form" className="stack" noValidate onSubmit={save}>
        <Field label="Business name" error={tried ? errs.name : null} hint="One campaign for each business. All its ads go inside."><input value={name} aria-invalid={tried && !!errs.name} onChange={(e) => setName(e.target.value)} autoFocus={!focusLink} /></Field>
        <fieldset><legend>Ads</legend>
          <p className="hint">One video is one ad. Tablets play them in this order. Use direct links to MP4 files. Under each video is that ad's own QR code: type its link, or upload a picture of the code.</p>
          {videos.map((v, i) => {
            const err = (tried || v.url.trim()) && urlErr[i];
            return <div key={v.k} className="ad-item"><div className="vrow">
              <VideoThumb url={videoUrlError(v.url) ? "" : v.url.trim()} />
              <input type="url" value={v.url} aria-label={`Ad ${i + 1} video link`} aria-invalid={!!err} placeholder="https://" onChange={(e) => setVideos((x) => x.map((y) => (y.k === v.k ? { ...y, url: e.target.value } : y)))} />
              <span className="btns">
                <button type="button" className="icon-btn" aria-label={`Play ad ${i + 1}`} disabled={!!videoUrlError(v.url)} onClick={() => setWatching(v.url.trim())}><Play /></button>
                <button type="button" className="icon-btn" aria-label={`Move ad ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></button>
                <button type="button" className="icon-btn" aria-label={`Move ad ${i + 1} down`} disabled={i === videos.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
                <button type="button" className="icon-btn" aria-label={`Remove ad ${i + 1}`} disabled={videos.length === 1} onClick={() => setVideos((x) => x.filter((y) => y.k !== v.k))}><Trash2 /></button>
              </span></div>{err && <p className="err">{err}</p>}
              <AdQr n={i + 1} value={v.qr} onChange={(qr) => setVideos((x) => x.map((y) => (y.k === v.k ? { ...y, qr } : y)))} fallback={link} code={c && !videoUrlError(v.url) ? scanLink(c.id, creativeId(v.url.trim())) : undefined} bad={tried} /></div>;
          })}
          <div><button type="button" className="btn" onClick={() => setVideos((v) => [...v, { k: key.current++, url: "", qr: "" }])}><Plus />Add another ad</button></div>
        </fieldset>
        <fieldset><legend>Where it plays</legend>
          <Places all={all} areas={areas} onChange={(x, ids) => { setAll(x); setAreas(ids); }} />
          {tried && errs.areas && <p className="err" role="alert">{errs.areas}</p>}
          <div><button type="button" className="btn" onClick={() => setNewArea(true)}><Plus />New area</button></div>
        </fieldset>
        <Field label={c ? "Duration from the start date" : "Duration"} error={errs.value} hint={c && !moved ? "The end date stays the same unless you change this." : undefined}>
          <span className="pair"><input inputMode="numeric" value={value} aria-label="Duration" aria-invalid={!!errs.value} onChange={(e) => setValue(e.target.value)} /><Pick label="Duration unit" value={unit} onChange={(v) => setUnit(v as Unit)} options={unitOptions} /></span></Field>
        <Field label="Campaign link (optional)" error={tried || left ? errs.link : null} hint={"Ads without a QR code link of their own open this page, such as a menu, booking or shop page."}>
          <input type="url" inputMode="url" autoCapitalize="none" value={link} autoFocus={focusLink} aria-invalid={(tried || left) && !!errs.link} placeholder="https://" onChange={(e) => { setLink(e.target.value); setLeft(false); }} onBlur={() => { setLeft(true); setLink(cleanLink(link)); }} /></Field>
        <Field label="Target plays (optional)" error={errs.target} hint="Used to show progress in the report."><input inputMode="numeric" value={target} aria-invalid={!!errs.target} placeholder="No target" onChange={(e) => setTarget(e.target.value)} /></Field>
        <dl className="facts sum"><dt>Tablets reached</dt><dd>{count || "None yet"}</dd><dt>Starts</dt><dd>{c ? fmtDateTime(c.startDate) : "As soon as you create it"}</dd><dt>Ends</dt><dd>{okN ? (end ? fmtDateTime(end) : "No end date") : "Enter a duration"}</dd></dl>
      </form>
      {watching && <Dialog wide title="Ad preview" onClose={() => setWatching(null)}><VideoThumb url={watching} controls /></Dialog>}
      {newArea && <AreaForm onClose={() => setNewArea(false)} onCreated={(id) => { setAll(false); setAreas((x) => [...x, id]); }} />}
    </Dialog>
  );
}

export function ExtendForm({ campaign: c, onClose }: { campaign: Campaign; onClose(): void }) {
  const { run } = useStore();
  const [value, setValue] = useState("1"), [unit, setUnit] = useState<Unit>("weeks"), [saving, setSaving] = useState(false);
  const n = wholeNumber(value), ok = n >= 1 && n <= 1000, end = ok ? extendEnd(c.endDate, n, unit) : 0;
  return (
    <Dialog title={`Extend ${c.name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="extend" disabled={!ok || saving}>{saving ? "Saving" : "Extend campaign"}</button></>}>
      <form id="extend" className="stack" onSubmit={async (e) => { e.preventDefault(); if (!ok) return; setSaving(true); if (await run(() => source.patchCampaign(c.id, { endDate: extendEnd(c.endDate, n, unit) }), "Campaign extended")) onClose(); else setSaving(false); }}>
        <Field label="Add time" error={ok ? null : "Enter a whole number from 1 to 1000"}><span className="pair"><input autoFocus inputMode="numeric" aria-label="Time to add" value={value} onChange={(e) => setValue(e.target.value)} /><Pick label="Unit" value={unit} onChange={(v) => setUnit(v as Unit)} options={unitOptions} /></span></Field>
        <dl className="facts sum"><dt>{c.endDate > Date.now() ? "Ends now" : "Ended"}</dt><dd>{fmtDateTime(c.endDate)}</dd><dt>New end</dt><dd>{ok ? fmtDateTime(end) : ""}</dd></dl>
        {!c.isActive && <p className="hint">This campaign is paused and will stay paused until you resume it.</p>}
      </form>
    </Dialog>
  );
}

export function AreaForm({ area: a, onClose, onCreated }: { area?: Area; onClose(): void; onCreated?(id: string): void }) {
  const data = useData(), { run } = useStore();
  const [name, setName] = useState(a?.name ?? ""), [devices, setDevices] = useState(a?.devices ?? []);
  const [tried, setTried] = useState(false), [saving, setSaving] = useState(false);
  const close = useGuard([name, devices], onClose), n = name.trim();
  const err = !n ? "Enter an area name" : n.length > 60 ? "Keep the name under 60 characters" : data.areas.some((x) => x.id !== a?.id && x.name.toLowerCase() === n.toLowerCase()) ? "Another area already has this name" : null;
  const gone = devices.filter((d) => !data.tablets.some((t) => t.id === d));
  return (
    <Dialog sheet title={a ? "Edit area" : "New area"} onClose={() => void close()} footer={<><button className="btn" onClick={() => void close()}>Cancel</button><button className="btn btn-primary" form="area-form" disabled={saving}>{saving ? "Saving" : a ? "Save changes" : "Create area"}</button></>}>
      <form id="area-form" className="stack" noValidate onSubmit={async (e) => {
        e.preventDefault(); setTried(true); if (err || saving) return; setSaving(true);
        const id = a?.id ?? crypto.randomUUID();
        const ok = await run(() => (a ? source.patchArea(id, { name: n, devices }) : source.addArea({ id, name: n, devices })), a ? "Changes saved" : "Area created");
        if (ok) { if (!a) onCreated?.(id); onClose(); } else setSaving(false);
      }}>
        <Field label="Area name" error={tried ? err : null}><input autoFocus value={name} aria-invalid={tried && !!err} onChange={(e) => setName(e.target.value)} /></Field>
        <fieldset><legend>Tablets in this area</legend>
          <CheckList search="Search tablets" empty="No tablets are registered yet." chosen={devices} onChange={setDevices} items={[
            ...gone.map((id) => ({ id, label: id, note: "No longer registered" })),
            ...data.tablets.map((t) => ({ id: t.id, label: t.id, note: data.areas.filter((x) => x.id !== a?.id && x.devices.includes(t.id)).map((x) => x.name).join(", ") }))]} />
          <p className="hint">A tablet can be in more than one area.</p>
        </fieldset>
      </form>
    </Dialog>
  );
}
