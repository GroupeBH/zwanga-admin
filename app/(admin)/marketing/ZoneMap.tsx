import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { numberFr, type Zone } from "@/lib/features/marketing/marketing";
import s from "./marketing.module.css";

export default function ZoneMap({ items }: { items: Zone[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!box.current || failed) return;
    const map = L.map(box.current, { scrollWheelZoom: false });
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    tiles.on("tileerror", () => setFailed(true));
    const bounds = L.latLngBounds([]);
    const max = Math.max(1, ...items.map((z) => z.requests ?? 0));
    for (const z of items) {
      const [lng, lat] = z.point.coordinates;
      const point = L.latLng(lat, lng);
      bounds.extend(point);
      const label = document.createElement("span");
      label.textContent = `${z.name} · ${z.suppressed ? "Volume masqué" : numberFr(z.requests) + " demandes"}`;
      L.circleMarker(point, {
        radius: 6 + 24 * Math.sqrt((z.requests ?? 0) / max),
        color: z.suppressed ? "#697485" : "#c45400",
        weight: 2,
        fillColor: z.suppressed ? "#b4c1cf" : "#ff8200",
        fillOpacity: 0.55,
      })
        .bindTooltip(label)
        .addTo(map);
    }
    map.fitBounds(bounds, { maxZoom: 13, padding: [36, 36] });
    return () => {
      tiles.off("tileerror");
      map.remove();
    };
  }, [items, failed]);
  return failed ? (
    <small>Fond de carte indisponible. Les données restent visibles dans le tableau.</small>
  ) : (
    <div ref={box} className={s.map} aria-label="Carte des zones de départ" />
  );
}
