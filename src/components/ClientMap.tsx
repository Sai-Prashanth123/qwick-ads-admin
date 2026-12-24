import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ago, linkOf, plural, type ClientDevice } from "../lib/domain";

const StreetMap = lazy(() => import("./TabletMap"));
/* The few parts of Google's map script that are used here. */
interface GMap { fitBounds(b: GBounds, pad?: number): void; setZoom(n: number): void; setCenter(p: Spot): void; getZoom(): number; setOptions(o: object): void }
interface GBounds { extend(p: Spot): void }
interface GMarker { setMap(m: GMap | null): void; addListener(e: string, f: () => void): void }
interface GInfo { setContent(e: Element): void; open(o: object): void; close(): void }
interface Spot { lat: number; lng: number }
interface GMaps { Map: new (e: Element, o: object) => GMap; Marker: new (o: object) => GMarker; LatLngBounds: new () => GBounds; InfoWindow: new () => GInfo; SymbolPath: { CIRCLE: number } }
type W = { google?: { maps: GMaps }; gm_authFailure?: () => void; qwickMaps?: () => void };

let loading: Promise<GMaps> | null = null;
let refused = false;
const refusals = new Set<() => void>();
function google(key: string): Promise<GMaps> {
  return (loading ??= new Promise<GMaps>((ok, no) => {
    const w = window as W, s = document.createElement("script"), late = setTimeout(() => no(new Error("late")), 15_000);
    w.gm_authFailure = () => { refused = true; refusals.forEach((f) => f()); };
    w.qwickMaps = () => { clearTimeout(late); ok(w.google!.maps); };
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=qwickMaps&language=en&region=IN`;
    s.async = true; s.onerror = () => { clearTimeout(late); no(new Error("blocked")); };
    document.head.append(s);
  }).catch((e) => { loading = null; throw e; }));
}

interface Props { tablets: ClientDevice[]; mapsKey: string; now: number; /** Positions are rounded, as in a client's report. */ rough?: boolean; onProblem?(): void }
/** Where the tablets are, on Google Maps. Without a key, or when Google refuses it, the same tablets show on OpenStreetMap. */
export function ClientMap(p: Props) {
  const [bad, setBad] = useState(refused);
  useEffect(() => { const f = () => setBad(true); refusals.add(f); return () => { refusals.delete(f); }; }, []);
  const placed = p.tablets.filter((t) => t.lat !== null && t.lng !== null), lost = p.tablets.length - placed.length;
  if (!placed.length) return <p className="muted pad">No tablet has reported its location yet. It shows here once a tablet is on with its location allowed.</p>;
  return <>
    {p.mapsKey && !bad ? <GoogleMap {...p} tablets={placed} onProblem={() => setBad(true)} /> : <Suspense fallback={<div className="map" role="status" aria-label="Loading map" />}><StreetMap tablets={placed} now={p.now} /></Suspense>}
    <div className="legend pad"><span><i className="dot on" />Online</span><span><i className="dot" />Offline, at its last position</span>{lost > 0 && <span>{plural(lost, "tablet")} without a location</span>}{p.rough && <span>Rounded to about 1 km</span>}</div>
  </>;
}

function GoogleMap({ tablets, mapsKey, now, onProblem }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<{ m: GMap; info: GInfo; g: GMaps } | null>(null), marks = useRef<GMarker[]>([]), fitted = useRef(""), [ready, setReady] = useState(false);
  useEffect(() => {
    let off = false;
    google(mapsKey).then((g) => {
      if (off || !box.current) return;
      const dark = document.documentElement.dataset.theme === "dark";
      map.current = { g, info: new g.InfoWindow(), m: new g.Map(box.current, { center: { lat: 20.6, lng: 78.9 }, zoom: 4, streetViewControl: false, mapTypeControl: false, gestureHandling: "cooperative", colorScheme: dark ? "DARK" : "LIGHT", backgroundColor: "transparent" }) };
      setReady(true);
    }).catch(() => { if (!off) onProblem?.(); });
    return () => { off = true; map.current = null; };
  }, [mapsKey]);
  useEffect(() => {
    const x = map.current; if (!x) return;
    marks.current.forEach((k) => k.setMap(null));
    // Tablets at the same rounded spot become one mark with a number.
    const spots = new Map<string, ClientDevice[]>(); tablets.forEach((t) => { const k = `${t.lat!.toFixed(4)},${t.lng!.toFixed(4)}`; spots.set(k, [...(spots.get(k) ?? []), t]); });
    marks.current = [...spots.values()].map((ts) => {
      const at = { lat: ts[0].lat!, lng: ts[0].lng! }, on = ts.some((t) => linkOf(t, now) === "Online");
      const k = new x.g.Marker({ map: x.m, position: at, title: ts.map((t) => t.id).join(", "), zIndex: on ? 2 : 1, label: ts.length > 1 ? { text: String(ts.length), color: "#fff", fontSize: "13px", fontWeight: "600" } : undefined,
        icon: { path: x.g.SymbolPath.CIRCLE, scale: ts.length > 1 ? 15 : 9, fillColor: on ? "#14713d" : "#6d727a", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } });
      k.addListener("click", () => {
        const e = document.createElement("div"); e.className = "map-info";
        ts.slice(0, 12).forEach((t) => { const r = document.createElement("p"), b = document.createElement("b"); b.textContent = t.id; r.append(b, ` ${linkOf(t, now) === "Online" ? "online" : `last active ${ago(t.lastSeenAt, now).toLowerCase()}`}${t.locationAt ? `, location from ${ago(t.locationAt, now).toLowerCase()}` : ""}`); e.append(r); });
        if (ts.length > 12) { const r = document.createElement("p"); r.textContent = `and ${ts.length - 12} more`; e.append(r); }
        x.info.setContent(e); x.info.open({ map: x.m, anchor: k });
      });
      return k;
    });
    // Zooms to fit only when the set of tablets changes, so a map somebody moved stays where they put it.
    const key = tablets.map((t) => t.id).sort().join();
    if (key !== fitted.current) {
      fitted.current = key;
      if (spots.size === 1) { x.m.setCenter({ lat: tablets[0].lat!, lng: tablets[0].lng! }); x.m.setZoom(14); }
      else { const b = new x.g.LatLngBounds(); tablets.forEach((t) => b.extend({ lat: t.lat!, lng: t.lng! })); x.m.fitBounds(b, 50); }
    }
  }, [tablets, now, ready]);
  return <div ref={box} className="map" role="region" aria-label="Map of tablets" />;
}
