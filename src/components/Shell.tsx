import { ChartNoAxesColumn, LayoutDashboard, LogOut, MapPin, Megaphone, Menu as MenuIcon, QrCode, RefreshCw, Search, Settings, Sun, TabletSmartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { plural } from "../lib/domain";
import { source } from "../lib/source";
import { setDark, useDark } from "../lib/theme";
import { messageOf, useNow, useStore } from "../lib/store";
import { Dialog } from "./ui";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/campaigns", label: "Campaigns", icon: Megaphone },
  { to: "/tablets", label: "Tablets", icon: TabletSmartphone },
  { to: "/areas", label: "Areas", icon: MapPin },
  { to: "/qr-codes", label: "QR codes", icon: QrCode },
  { to: "/analytics", label: "Analytics", icon: ChartNoAxesColumn },
  { to: "/settings", label: "Settings", icon: Settings },
];
/** Shown while the server is asked who is signed in. The same picture is in index.html, so nothing jumps. */
function Boot() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 5000); return () => clearTimeout(t); }, []);
  return <div className="boot" role="status"><img src="/logo-small.png" alt="" width="84" height="60" /><p>{slow ? "Still trying to reach the server. Check your internet." : "Loading"}</p></div>;
}
export const Brand = () => <span className="brand"><img src="/logo-small.png" alt="" width="42" height="30" />Qwick Ads</span>;

export function ThemeSwitch() {
  const dark = useDark();
  return <button type="button" className="theme" role="switch" aria-label="White theme" aria-checked={!dark} onClick={() => setDark(!dark)}><Sun /><span>White theme</span><i aria-hidden /></button>;
}

export function Shell() {
  const { user, data, error, loading, updatedAt, refresh, toast } = useStore();
  const loc = useLocation(), now = useNow();
  const [nav, setNav] = useState(false), [find, setFind] = useState(false);
  const main = useRef<HTMLElement>(null);
  useEffect(() => { setNav(false); setFind(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (!document.querySelector("dialog[open]")) setFind(true); }
      if (e.key === "Escape") setNav(false);
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  const page = NAV.find((n) => (n.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(n.to)))?.label ?? "Page not found";
  useEffect(() => { document.title = `${page} | Qwick Ads Admin`; }, [page]);

  if (user === undefined) return <Boot />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  const mins = Math.floor((now - updatedAt) / 60_000);
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      {nav && <div className="scrim" onClick={() => setNav(false)} />}
      <aside className={nav ? "side open" : "side"}>
        <div className="side-top"><Link to="/" aria-label="Qwick Ads dashboard"><Brand /></Link><button className="icon-btn only-small" onClick={() => setNav(false)} aria-label="Close menu"><X /></button></div>
        <nav aria-label="Main">{NAV.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/"}><Icon />{label}</NavLink>)}</nav>
        <p className="side-help">Need help?<br /><a href="mailto:support@cabspromo.com">support@cabspromo.com</a></p>
        <div className="side-theme"><ThemeSwitch /></div>
        <div className="side-user"><span className="avatar" aria-hidden>{user[0].toUpperCase()}</span><span className="who" title={user}>{user}</span></div>
        <button className="side-out" onClick={() => { source.signOut().catch((e) => toast(messageOf(e), true)); }}><LogOut />Sign out</button>
      </aside>
      <div className="col">
        {source.kind === "demo" && <div className="demo-bar"><span><b>This is the demo.</b> Campaigns, tablets and codes you make here are not real and never reach a cab.</span>{source.reset && import.meta.env.VITE_DATA_SOURCE === "live" && <button className="link" onClick={() => void source.signOut()}>Go to the live panel</button>}</div>}
        <header className="top">
          <button className="icon-btn only-small" onClick={() => setNav(true)} aria-label="Open menu"><MenuIcon /></button>
          <button className="find" onClick={() => setFind(true)}><Search /><span>Find a tablet, campaign or area</span><kbd>Ctrl K</kbd></button>
          <div className="top-end">
            {source.kind === "demo" && <Link to="/settings" className="demo-tag">Demo data</Link>}
            <span className="date">{new Date(now).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</span>
            <button className="icon-btn" onClick={() => void refresh()} disabled={loading} aria-label="Refresh" title={updatedAt ? `Updated ${mins < 1 ? "just now" : `${plural(mins, "minute")} ago`}` : "Refresh"}><RefreshCw className={loading ? "spin" : ""} /></button>
          </div>
        </header>
        <main id="main" tabIndex={-1} ref={main}>
          {error && data && <div className="notice bad" role="alert"><span>Could not refresh. {error} You are seeing earlier figures.</span><button className="btn" onClick={() => void refresh()}>Try again</button></div>}
          {data ? <Outlet /> : error
            ? <div className="empty" role="alert"><h3>The data could not be loaded</h3><p>{error}</p><button className="btn btn-primary" onClick={() => void refresh()}>Try again</button></div>
            : <div className="skel" role="status" aria-label="Loading"><i /><i /><i /><i /></div>}
        </main>
      </div>
      {find && data && <Finder onClose={() => setFind(false)} />}
    </div>
  );
}

function Finder({ onClose }: { onClose(): void }) {
  const data = useStore().data!, go = useNavigate();
  const [q, setQ] = useState(""), [at, setAt] = useState(0);
  const s = q.trim().toLowerCase();
  const all = [
    ...data.campaigns.map((c) => ({ id: c.id, label: c.name, kind: "Campaign", icon: Megaphone, to: `/campaigns/${encodeURIComponent(c.id)}` })),
    ...data.areas.map((a) => ({ id: a.id, label: a.name, kind: "Area", icon: MapPin, to: `/areas?open=${encodeURIComponent(a.id)}` })),
    ...data.tablets.map((t) => ({ id: t.id, label: t.id, kind: "Tablet", icon: TabletSmartphone, to: `/tablets?open=${encodeURIComponent(t.id)}` })),
  ];
  const hits = all.filter((x) => x.label.toLowerCase().includes(s)).slice(0, 8), cur = Math.min(at, hits.length - 1);
  const pick = (i: number) => { const h = hits[i]; if (h) { onClose(); go(h.to); } };
  return (
    <Dialog title="Find" onClose={onClose}>
      <input autoFocus type="search" className="finder" value={q} placeholder="Name of a tablet, campaign or area" role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={hits.length ? `hit-${cur}` : undefined} aria-label="Find"
        onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setAt((cur + 1) % Math.max(1, hits.length)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setAt((cur - 1 + hits.length) % Math.max(1, hits.length)); }
          if (e.key === "Enter") { e.preventDefault(); pick(cur); }
        }} />
      <ul id="hits" role="listbox" className="hits">{hits.map(({ id, label, kind, icon: Icon }, i) => (
        <li key={kind + id} id={`hit-${i}`} role="option" aria-selected={i === cur} onPointerMove={() => setAt(i)} onClick={() => pick(i)}><Icon />{label}<small>{kind}</small></li>
      ))}</ul>
      {!hits.length && <p className="hint">Nothing matches “{q}”.</p>}
    </Dialog>
  );
}
