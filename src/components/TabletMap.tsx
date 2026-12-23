import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import { ago, linkOf, type Tablet } from "../lib/domain";

/** Last known positions on OpenStreetMap. The list view holds the same information as text. */
export default function TabletMap({ tablets, now, onOpen }: { tablets: Tablet[]; now: number; onOpen(id: string): void }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), layer = useRef<L.LayerGroup | null>(null), open = useRef(onOpen), fitted = useRef("");
  open.current = onOpen;
  useEffect(() => {
    const m = map.current = L.map(box.current!, { scrollWheelZoom: false, center: [20.6, 78.9], zoom: 4 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    const size = new ResizeObserver(() => m.invalidateSize()); size.observe(box.current!);
    return () => { size.disconnect(); m.remove(); map.current = null; fitted.current = ""; };
  }, []);
  useEffect(() => {
    const m = map.current, g = layer.current; if (!m || !g) return;
    g.clearLayers();
    const placed = tablets.filter((t) => t.lat !== null && t.lng !== null);
    placed.forEach((t) => {
      const on = linkOf(t, now) === "Online", tip = document.createElement("span");
      tip.textContent = `${t.id}: ${on ? "online" : `offline, last active ${ago(t.lastSeenAt, now).toLowerCase()}`}`;
      L.circleMarker([t.lat!, t.lng!], { radius: 9, weight: 2, className: on ? "pin on" : "pin" }).bindTooltip(tip).on("click", () => open.current(t.id)).addTo(g);
    });
    const ids = placed.map((t) => t.id).join(); // zoom to fit only when the set of tablets changes, not on every heartbeat
    if (placed.length && ids !== fitted.current) { fitted.current = ids; m.fitBounds(L.latLngBounds(placed.map((t) => [t.lat!, t.lng!])), { padding: [36, 36], maxZoom: 14, animate: false }); }
  }, [tablets, now]);
  return <div ref={box} className="map" role="region" aria-label="Map of tablets" />;
}
