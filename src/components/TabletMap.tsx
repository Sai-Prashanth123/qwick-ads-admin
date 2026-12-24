import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import { ago, linkOf, plural, type ClientDevice } from "../lib/domain";

export interface Zone { id: string; name: string; tablets: string[] }
type Spot = ClientDevice & { accuracy?: number | null };
interface Props { tablets: Spot[]; now: number; onOpen?(id: string): void; zones?: Zone[]; /** The zone to zoom in on. */ zone?: string; onZone?(id: string): void; small?: boolean }

/** Last known positions on OpenStreetMap streets. The lists hold the same information as text. */
export default function TabletMap({ tablets, now, onOpen, zones, zone, onZone, small }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), layer = useRef<L.LayerGroup | null>(null), act = useRef({ onOpen, onZone }), fitted = useRef(""), draw = useRef(() => {});
  act.current = { onOpen, onZone };
  useEffect(() => {
    // The wheel scrolls the page until the map is clicked, so nobody gets stuck on it.
    const m = map.current = L.map(box.current!, { scrollWheelZoom: false, center: [20.6, 78.9], zoom: 4 }), wheelOff = () => m.scrollWheelZoom.disable();
    m.on("click", () => m.scrollWheelZoom.enable()); box.current!.addEventListener("mouseleave", wheelOff);
    m.attributionControl.setPrefix(false); L.control.scale({ imperial: false }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("zoomend", () => draw.current());
    const size = new ResizeObserver(() => m.invalidateSize()); size.observe(box.current!);
    return () => { size.disconnect(); m.remove(); map.current = null; fitted.current = ""; };
  }, []);
  useEffect(() => {
    const m = map.current, g = layer.current; if (!m || !g) return;
    const placed = tablets.filter((t) => t.lat !== null && t.lng !== null), at = (t: Spot) => L.latLng(t.lat!, t.lng!), say = (text: string) => { const e = document.createElement("span"); e.textContent = text; return e; };
    draw.current = () => {
      g.clearLayers(); const zoom = m.getZoom();
      // From far away the areas of a city lie on top of each other, so they show from city level on.
      if (zoom >= 11) zones?.forEach((z) => {
        const spots = placed.filter((t) => z.tablets.includes(t.id)).map(at); if (!spots.length) return;
        const mid = L.latLngBounds(spots).getCenter(), radius = Math.max(...spots.map((s) => mid.distanceTo(s))) + 250, top = L.latLng(mid.lat + radius / 111_320, mid.lng);
        L.circle(mid, { radius, weight: 2, className: z.id === zone ? "zone on" : "zone" }).on("click", () => act.current.onZone?.(z.id)).addTo(g);
        L.tooltip({ permanent: true, direction: "top", className: "zone-name" }).setLatLng(top).setContent(say(`${z.name}, ${plural(z.tablets.length, "tablet")}`)).addTo(g);
      });
      // Tablets too close to tell apart become one number until you zoom in.
      const groups: { p: L.Point; ts: Spot[] }[] = [];
      placed.forEach((t) => { const p = m.latLngToLayerPoint(at(t)), near = zoom < 15 && groups.find((x) => x.p.distanceTo(p) < 26); if (near) near.ts.push(t); else groups.push({ p, ts: [t] }); });
      groups.forEach(({ ts }) => {
        const t = ts[0], online = ts.filter((x) => linkOf(x, now) === "Online").length;
        if (ts.length > 1) {
          const e = say(String(ts.length)); e.className = online ? "on" : "";
          L.marker(L.latLngBounds(ts.map(at)).getCenter(), { icon: L.divIcon({ className: "pin-group", html: e, iconSize: [34, 34] }), title: `${ts.length} tablets, ${online} online. Zoom in`, alt: `${ts.length} tablets` }).on("click", () => m.fitBounds(L.latLngBounds(ts.map(at)), { padding: [60, 60], maxZoom: Math.max(zoom + 2, 16) })).addTo(g); return;
        }
        // One tablet up close: the circle shows how exact its position is.
        if (small && t.accuracy && t.accuracy > 20) L.circle(at(t), { radius: t.accuracy, weight: 1, interactive: false, className: "zone" }).addTo(g);
        L.circleMarker(at(t), { radius: 9, weight: 2, className: online ? "pin on" : "pin" }).on("click", () => act.current.onOpen?.(t.id)).bindTooltip(say(`${t.id}: ${online ? "online" : `offline, last active ${ago(t.lastSeenAt, now).toLowerCase()}`}`)).addTo(g);
        if (!small && zoom >= 13) L.marker(at(t), { interactive: false, keyboard: false, icon: L.divIcon({ className: "pin-name", html: say(t.id), iconSize: [0, 0], iconAnchor: [-13, 10] }) }).addTo(g);
      });
    };
    draw.current();
    const only = zones?.find((z) => z.id === zone), show = only ? placed.filter((t) => only.tablets.includes(t.id)) : placed;
    const key = `${zone}|${show.map((t) => t.id).join()}${small ? show.map((t) => `${t.lat},${t.lng}`).join() : ""}`; // zoom to fit only when the set changes, not on every heartbeat
    if (show.length && key !== fitted.current) { fitted.current = key; m.fitBounds(L.latLngBounds(show.map(at)), { paddingTopLeft: [50, 50], paddingBottomRight: [small ? 50 : 105, 50], maxZoom: small ? ((show[0].accuracy ?? 0) > 400 ? 13 : 16) : 15, animate: false }); }
  }, [tablets, now, zones, zone, small]);
  return <div ref={box} className={small ? "map small" : "map"} role="region" aria-label="Map of tablets" />;
}
