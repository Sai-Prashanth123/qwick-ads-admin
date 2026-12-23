import { LayoutGrid, List, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useCampaignActions } from "../components/campaign-actions";
import { CampaignForm } from "../components/forms";
import { CampaignStatus, Empty, Menu, paged, Pick, Plays, SearchBox, sortBy, Th, TimeBar, TimeText, useFilters, VideoThumb } from "../components/ui";
import { areaNames, campaignsUsing, coversAll, DAY, fmt, plural, reach, statusOf, STATUSES } from "../lib/domain";
import { useData, useNow, useStore } from "../lib/store";

export function Campaigns() {
  const data = useData(), { prefs } = useStore(), now = useNow(), f = useFilters(), act = useCampaignActions();
  const [adding, setAdding] = useState(false);
  const q = f.get("q").toLowerCase().trim(), status = f.get("status"), area = f.get("area"), only = f.get("only"), view = f.get("view", prefs.view);
  const base = data.campaigns.filter((c) => c.name.toLowerCase().includes(q)
    && (!area || coversAll(c) || campaignsUsing(area, [c]).length)
    && (only !== "unreached" || !reach(c.areaIds, data).length)
    && (only !== "ending" || (statusOf(c, now) === "Running" && c.endDate > 0 && c.endDate - now < 2 * DAY)));
  const rows = sortBy(base.filter((c) => !status || statusOf(c, now) === status), f, {
    name: (c) => c.name, status: (c) => STATUSES.indexOf(statusOf(c, now)), plays: (c) => c.totalViews, end: (c) => c.endDate || Infinity, start: (c) => c.startDate,
  }, "-start");
  const { rows: page, pager } = paged(rows, f, prefs.rows);
  const where = (c: (typeof rows)[number]) => { const n = areaNames(c, data.areas); return n.length > 2 ? `${n[0]} and ${n.length - 1} more` : n.join(", "); };
  const filtered = !!(q || status || area || only);
  return <>
    <div className="page-head"><h1>Campaigns</h1><button className="btn btn-primary" onClick={() => setAdding(true)}><Plus />New campaign</button></div>
    <div className="tabs" role="group" aria-label="Status">{["", ...STATUSES].map((s) => <button key={s} aria-pressed={status === s} onClick={() => f.set({ status: s })}>{s || "All"}<span>{s ? base.filter((c) => statusOf(c, now) === s).length : base.length}</span></button>)}</div>
    <div className={view === "grid" ? "" : "panel flush"}><div className="filters">
      <SearchBox label="Search business name" value={f.get("q")} onChange={(v) => f.set({ q: v })} />
      <Pick label="Area" value={area} onChange={(v) => f.set({ area: v })} options={[["", "Any area"], ...data.areas.map((a) => [a.id, a.name] as [string, string])]} />
      {only && <button className="btn" onClick={() => f.set({ only: "" })}>{only === "ending" ? "Ending within 48 hours" : "Reaching no tablets"}: show all</button>}
      <div className="end">
        {view === "grid" && <Pick label="Sort" value={f.get("sort", "-start")} onChange={(v) => f.set({ sort: v })} options={[["-start", "Newest first"], ["name", "Business name"], ["-plays", "Most plays"], ["end", "Ending soonest"]]} />}
        <div className="seg" role="group" aria-label="Layout"><button aria-label="Table" aria-pressed={view === "table"} onClick={() => f.set({ view: "table" })}><List /></button><button aria-label="Grid" aria-pressed={view === "grid"} onClick={() => f.set({ view: "grid" })}><LayoutGrid /></button></div>
      </div>
    </div>
    {!rows.length ? (filtered
      ? <Empty title="No campaigns match" action={<button className="btn" onClick={f.clear}>Clear filters</button>}>Try another status, area or name.</Empty>
      : <Empty title="No campaigns yet" action={<button className="btn btn-primary" onClick={() => setAdding(true)}>Create a campaign</button>}>Create one campaign for each business, then add its ads inside.</Empty>)
    : view === "grid" ? <div className="cgrid">{page.map((c) => <article className="panel" key={c.id}>
        <div className="line"><h3><Link to={`/campaigns/${encodeURIComponent(c.id)}`}>{c.name}</Link></h3><CampaignStatus c={c} now={now} /></div>
        <div className="ads" aria-hidden>{c.videoUrls.slice(0, 3).map((u, i) => <div key={u + i}><VideoThumb url={u} />{i === 2 && c.videoUrls.length > 3 && <span>+{c.videoUrls.length - 3}</span>}</div>)}</div>
        <dl className="facts"><dt>Ads inside</dt><dd>{c.videoUrls.length}</dd><dt>Plays in</dt><dd>{where(c)}</dd><dt>Plays so far</dt><dd>{fmt(c.totalViews)}</dd></dl>
        <div className="timing"><TimeBar c={c} now={now} /><p><TimeText c={c} now={now} /></p></div>
        <div className="card-act"><Link className="btn" to={`/campaigns/${encodeURIComponent(c.id)}`}>Open</Link><button className="btn" onClick={() => act.addAd(c)}>Add ad</button><button className="btn" onClick={() => act.share(c)}>Share</button><button className="btn" onClick={() => act.edit(c)}>Edit</button><Menu label={`Actions for ${c.name}`} items={act.items(c)} /></div></article>)}</div>
    : <table className="cards"><thead><tr><Th id="name" f={f} or="-start">Business</Th><Th id="status" f={f} or="-start">Status</Th><th>Plays in</th><Th id="plays" f={f} or="-start">Plays</Th><Th id="end" f={f} or="-start">Time left</Th><th className="act"><span className="sr">Actions</span></th></tr></thead>
        <tbody>{page.map((c) => <tr key={c.id}>
          <td className="main"><div className="name-cell"><VideoThumb url={c.videoUrl} /><div><Link to={`/campaigns/${encodeURIComponent(c.id)}`}>{c.name}</Link><small>{plural(c.videoUrls.length, "ad")}</small></div></div></td>
          <td data-l="Status"><CampaignStatus c={c} now={now} /></td>
          <td data-l="Plays in"><div className="name-cell"><div>{where(c)}<small>{plural(reach(c.areaIds, data).length, "tablet")}</small></div></div></td>
          <td data-l="Plays"><Plays c={c} /></td><td data-l="Time left"><div className="name-cell"><div className="timing"><TimeText c={c} now={now} /></div></div></td>
          <td className="act"><Menu label={`Actions for ${c.name}`} items={act.items(c)} /></td></tr>)}</tbody></table>}
    {pager}</div>{act.dialogs}{adding && <CampaignForm onClose={() => setAdding(false)} />}
  </>;
}
