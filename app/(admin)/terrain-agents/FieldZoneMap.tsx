'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type MapPoint = { latitude: number; longitude: number };
export type MapDriver = MapPoint & { userId: string; firstName: string; lastNameInitial: string; recordedAt: string };

/** Loaded with ssr:false. The same map is used by the admin point picker and the agent. */
export default function FieldZoneMap({ center, drivers = [], onSelect }: {
  center: MapPoint | null;
  drivers?: MapDriver[];
  onSelect?: (point: MapPoint) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const coverageLayer = useRef<L.LayerGroup | null>(null);
  const driversLayer = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  const [tileError, setTileError] = useState(false);
  useEffect(() => { select.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current).setView([-4.325, 15.322], 12);
    map.current = instance;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      referrerPolicy: 'strict-origin-when-cross-origin',
    }).on('tileerror', () => setTileError(true)).on('tileload', () => setTileError(false)).addTo(instance);
    coverageLayer.current = L.layerGroup().addTo(instance);
    driversLayer.current = L.layerGroup().addTo(instance);
    instance.on('click', (event: L.LeafletMouseEvent) => select.current?.({ latitude: event.latlng.lat, longitude: event.latlng.wrap().lng }));
    const resize = new ResizeObserver(() => instance.invalidateSize());
    resize.observe(container.current);
    return () => { resize.disconnect(); instance.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const instance = map.current;
    const layer = coverageLayer.current;
    if (!instance || !layer) return;
    layer.clearLayers();
    if (!center) return;
    const point: L.LatLngTuple = [center.latitude, center.longitude];
    const circle = L.circle(point, { radius: 5000, color: '#216b55', weight: 2, fillOpacity: 0.09 }).addTo(layer);
    L.circleMarker(point, { radius: 6, color: '#216b55', fillColor: '#ffffff', fillOpacity: 1 }).bindTooltip('Centre de la zone · rayon de 5 km').addTo(layer);
    instance.fitBounds(circle.getBounds(), { padding: [24, 24], maxZoom: 13 });
  }, [center?.latitude, center?.longitude]);

  useEffect(() => {
    const layer = driversLayer.current;
    if (!layer) return;
    layer.clearLayers();
    for (const driver of drivers) {
      const label = document.createElement('div');
      label.textContent = `${driver.firstName} ${driver.lastNameInitial} · position à ${new Date(driver.recordedAt).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Kinshasa' })}`;
      L.circleMarker([driver.latitude, driver.longitude], { radius: 8, color: '#fff', weight: 2, fillColor: '#1769aa', fillOpacity: 1 })
        .bindTooltip(label).bindPopup(label.cloneNode(true) as HTMLElement).addTo(layer);
    }
  }, [drivers]);

  return <div>
    <div ref={container} aria-label={onSelect ? 'Carte : cliquez pour choisir le centre de la zone de 5 kilomètres' : 'Carte des conducteurs dans la zone de 5 kilomètres'} style={{ height: 440, minHeight: 300, width: '100%', borderRadius: 12, isolation: 'isolate' }} />
    {tileError && <p role="status" style={{ marginTop: 8 }}>Le fond de carte est indisponible. Vérifiez votre connexion.</p>}
  </div>;
}
