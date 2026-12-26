import { useEffect, useState } from "react";
import { adCodes, HOUR, type Campaign, type Tablet } from "../lib/domain";
import { clock, inOrder, tell, took, usual, type Arrival, type Arrivals as Data, type Stage } from "../lib/arrivals";
import { source } from "../lib/source";
import { fileName } from "../lib/stats";
import { messageOf, useData, useNow, useStore } from "../lib/store";

const LOOK: Record<Stage, string> = { playing: "s-running", moving: "s-target", issue: "s-paused", stopped: "s-idle", unknown: "s-idle" };

/** Loads the times with every refresh of the panel, and every 5 seconds while an ad is on its way. */
function useTimes(by: "tablet" | "campaign", id: string) {
  const { updatedAt } = useStore(), [got, setGot] = useState<(Data & { ahead: number }) | null>(null), [error, setError] = useState("");
  const soon = !!got && got.rows.some((a) => !a.gone && a.known && a.sentAt > 0 && !a.shownAt && got.now - a.sentAt < HOUR);
  useEffect(() => {
    let off = false;
    // The server's clock counts, so a computer with a wrong clock still shows the right waiting time.
    const load = () => { if (!document.hidden) source.arrivals(by, id).then((r) => { if (!off) { setGot({ ...r, ahead: r.now - Date.now() }); setError(""); } }).catch((e) => { if (!off) setError(messageOf(e)); }); };
    load();
    const t = soon ? setInterval(load, 5000) : 0;
    return () => { off = true; clearInterval(t); };
  }, [by, id, updatedAt, soon]);
  return { got, error };
}

export function ArrivalList({ items, now }: { items: { a: Arrival; tablet?: Tablet; name: string; note: string }[]; now: number }) {
  const [all, setAll] = useState(false), rows = inOrder(items.map((x) => ({ ...x, told: tell(x.a, x.tablet, now) }))), shown = all ? rows : rows.slice(0, 6);
  return <><ul className="arrivals">{shown.map(({ a, name, note, told }) => <li key={`${a.tabletId}/${a.campaignId}/${a.videoId}`}>
    <div className="arr-head"><div><span className="name">{name}</span><small>{note}</small></div><span className={`status ${LOOK[told.stage]}`}>{told.label}</span>
      {told.total !== null && <b className="arr-total">{took(told.total)}<small>{a.shownAt ? "from added to playing" : "so far"}</small></b>}</div>
    {told.steps.length > 0 && <ol className="arr-steps">{told.steps.map((s) => <li key={s.label} className={s.at ? "done" : s.live ? "live" : ""}><span>{s.label}</span><b>{s.at ? clock(s.at, now) : s.live ? took(s.took!) : told.stage === "unknown" ? "Not reported" : "Not yet"}</b>{s.at > 0 && s.took !== null && <small>{s.took < 500 ? "at once" : `after ${took(s.took)}`}</small>}{s.live && <small>waiting</small>}</li>)}</ol>}
    {told.issue && <p className="fix"><b>{told.issue.text}</b> {told.issue.fix}</p>}
    {told.reasons.length > 0 && <p className="arr-why">{told.reasons.join(" ").replace(/(\d) (s|min|hr|MB|KB)\b/g, "$1\u00a0$2")}</p>}
  </li>)}</ul>
    {rows.length > 6 && <p className="arr-more no-print"><button className="link" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button></p>}</>;
}
const wait = (error: string) => <p className="muted" role="status">{error || "Loading the times"}</p>;

/** On the campaign's page: every tablet it plays on. */
export function CampaignArrivals({ c }: { c: Campaign }) {
  const data = useData(), { got, error } = useTimes("campaign", c.id), now = useNow(1000) + (got?.ahead ?? 0);
  const ads = adCodes(c), rows = got?.rows.filter((r) => ads.some((x) => x.id === r.videoId)) ?? [], mid = usual(rows), playing = rows.filter((r) => r.shownAt && !r.gone).length, here = rows.filter((r) => !r.gone).length;
  return <section className="panel no-print"><div className="sec-head"><h2>From added to playing</h2>{rows.length > 0 && <span className="muted">{here > 0 && `${playing} of ${here} playing`}{mid !== null && `${here > 0 ? ", usually" : "Usually"} after ${took(mid)}`}</span>}</div>
    {!got ? wait(error) : rows.length ? <ArrivalList now={now} items={rows.map((a) => ({ a, tablet: data.tablets.find((t) => t.id === a.tabletId), name: a.tabletId, note: fileName(ads.find((x) => x.id === a.videoId)!.url) }))} /> : <p className="muted">No connected tablet has been given this campaign yet.</p>}</section>;
}
/** In a tablet's details: every ad it should play. */
export function TabletArrivals({ t }: { t: Tablet }) {
  const data = useData(), { got, error } = useTimes("tablet", t.id), now = useNow(1000) + (got?.ahead ?? 0);
  const items = got?.rows.flatMap((a) => { const c = data.campaigns.find((x) => x.id === a.campaignId), ad = c && adCodes(c).find((x) => x.id === a.videoId); return ad ? [{ a, tablet: t, name: fileName(ad.url), note: c.name }] : []; }) ?? [];
  return <section><h3>From added to playing</h3>{!got ? wait(error) : items.length ? <ArrivalList now={now} items={items} /> : <p className="muted">No ads are planned for this tablet right now.</p>}</section>;
}
