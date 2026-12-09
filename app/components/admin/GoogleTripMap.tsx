"use client";

import { useEffect, useRef, useState } from "react";
import {
  loadGoogleMaps,
  GOOGLE_MAP_ERROR_EVENT,
} from "@/lib/maps/googleMapsLoader";
import type { MapCoordinate } from "@/lib/features/trips/tripMapApi";
import { validCoordinate, vehicleSvg } from "@/lib/features/trips/tripMapModel";
import styles from "./TripMaps.module.css";

export type TripMapMarker = {
  id: string;
  position: MapCoordinate;
  title: string;
  vehicleType?: string | null;
  endpoint?: "D" | "A";
  selected?: boolean;
};
export interface GoogleTripMapProps {
  markers: TripMapMarker[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  encodedPolyline?: string;
  recentPositions?: MapCoordinate[];
  fitVersion?: string;
  label: string;
}
type Ready = {
  map: google.maps.Map;
  maps: typeof google.maps;
  Marker: typeof google.maps.marker.AdvancedMarkerElement;
  geometry: google.maps.GeometryLibrary;
};

export default function GoogleTripMap({
  markers,
  selectedId,
  onSelect,
  encodedPolyline,
  recentPositions,
  fitVersion,
  label,
}: GoogleTripMapProps) {
  const container = useRef<HTMLDivElement>(null),
    select = useRef(onSelect);
  const instances = useRef(
    new Map<string, google.maps.marker.AdvancedMarkerElement>(),
  );
  const fitted = useRef(false),
    bounds = useRef<google.maps.LatLngBounds | null>(null);
  const [ready, setReady] = useState<Ready | null>(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  select.current = onSelect;
  useEffect(() => {
    let cancelled = false;
    setError("");
    setReady(null);
    fitted.current = false;
    const fail = (event: Event) =>
      setError((event as CustomEvent<string>).detail);
    window.addEventListener(GOOGLE_MAP_ERROR_EVENT, fail);
    loadGoogleMaps()
      .then(async (maps) => {
        const [lib, marker, geometry] = await Promise.all([
          maps.importLibrary("maps") as Promise<google.maps.MapsLibrary>,
          maps.importLibrary("marker") as Promise<google.maps.MarkerLibrary>,
          maps.importLibrary(
            "geometry",
          ) as Promise<google.maps.GeometryLibrary>,
        ]);
        if (cancelled || !container.current) return;
        const map = new lib.Map(container.current, {
          center: { lat: -4.325, lng: 15.322 },
          zoom: 12,
          mapId: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID",
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          gestureHandling: "cooperative",
        });
        setReady({ map, maps, Marker: marker.AdvancedMarkerElement, geometry });
      })
      .catch((problem) => {
        if (!cancelled)
          setError(
            problem instanceof Error ? problem.message : "Carte indisponible.",
          );
      });
    const current = instances.current;
    return () => {
      cancelled = true;
      window.removeEventListener(GOOGLE_MAP_ERROR_EVENT, fail);
      current.forEach((marker) => {
        marker.map = null;
      });
      current.clear();
    };
  }, [attempt]);

  useEffect(() => {
    if (!ready) return;
    const valid = markers.filter((marker) => validCoordinate(marker.position));
    const next = new Set(valid.map((marker) => marker.id));
    instances.current.forEach((marker, id) => {
      if (!next.has(id)) {
        marker.map = null;
        ready.maps.event.clearInstanceListeners(marker);
        instances.current.delete(id);
      }
    });
    for (const item of valid) {
      let marker = instances.current.get(item.id);
      if (!marker) {
        marker = new ready.Marker({
          map: ready.map,
          position: item.position,
          title: item.title,
        });
        marker.addListener("click", () => select.current?.(item.id));
        instances.current.set(item.id, marker);
      }
      marker.position = item.position;
      marker.title = item.title;
      marker.zIndex = item.selected ? 20 : item.endpoint ? 5 : 10;
      const signature = `${item.endpoint ?? ""}:${item.vehicleType ?? ""}:${Boolean(item.selected)}`;
      if (marker.dataset.iconSignature === signature) continue;
      marker.dataset.iconSignature = signature;
      const icon = document.createElement("div");
      icon.className = `${styles.marker} ${item.endpoint ? styles.endpoint : ""} ${item.selected ? styles.markerSelected : ""}`;
      if (item.endpoint) icon.textContent = item.endpoint;
      else icon.innerHTML = vehicleSvg(item.vehicleType ?? null);
      marker.replaceChildren(icon);
    }
  }, [ready, markers]);

  // Lines are independent of the one-second freshness clock and marker selection.
  useEffect(() => {
    if (!ready || !encodedPolyline) return;
    const path = ready.geometry.encoding.decodePath(encodedPolyline);
    if (path.length < 2) return;
    const line = new ready.maps.Polyline({
      map: ready.map,
      path,
      strokeColor: "#ef7200",
      strokeOpacity: 0.9,
      strokeWeight: 5,
      zIndex: 1,
    });
    return () => line.setMap(null);
  }, [ready, encodedPolyline]);
  useEffect(() => {
    if (!ready) return;
    const path = (recentPositions ?? []).filter(validCoordinate);
    if (path.length < 2) return;
    const line = new ready.maps.Polyline({
      map: ready.map,
      path,
      strokeColor: "#1676d2",
      strokeOpacity: 0.9,
      strokeWeight: 4,
      zIndex: 2,
    });
    return () => line.setMap(null);
  }, [ready, recentPositions]);
  useEffect(() => {
    fitted.current = false;
  }, [fitVersion]);
  useEffect(() => {
    if (!ready) return;
    const box = new ready.maps.LatLngBounds();
    markers
      .filter((item) => validCoordinate(item.position))
      .forEach((item) => box.extend(item.position));
    if (encodedPolyline)
      ready.geometry.encoding
        .decodePath(encodedPolyline)
        .forEach((point) => box.extend(point));
    (recentPositions ?? [])
      .filter(validCoordinate)
      .forEach((point) => box.extend(point));
    bounds.current = box;
    if (!fitted.current && !box.isEmpty()) {
      ready.map.fitBounds(box, 60);
      if (markers.length === 1 && !encodedPolyline) ready.map.setZoom(15);
      fitted.current = true;
    }
  }, [ready, markers, encodedPolyline, recentPositions, fitVersion]);

  useEffect(() => {
    if (ready && selectedId) {
      const marker = instances.current.get(selectedId);
      if (marker?.position)
        ready.map.panTo(marker.position as google.maps.LatLngLiteral);
    }
  }, [ready, selectedId]);
  // Fit the full road once it arrives, without recentering on every GPS refresh.
  useEffect(() => {
    if (ready && encodedPolyline && bounds.current && !bounds.current.isEmpty())
      ready.map.fitBounds(bounds.current, 60);
  }, [ready, encodedPolyline]);
  return (
    <div className={styles.mapWrap}>
      <div
        ref={container}
        className={styles.map}
        aria-label={label}
        style={error ? { visibility: "hidden" } : undefined}
      />
      {!ready && !error && (
        <p className={styles.mapMessage} role="status">
          Chargement de Google Maps…
        </p>
      )}
      {error && (
        <div className={styles.mapMessage} role="alert">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Réessayer la carte
          </button>
        </div>
      )}
      {ready && !error && (
        <button
          type="button"
          className={styles.recenter}
          onClick={() => {
            if (bounds.current && !bounds.current.isEmpty())
              ready.map.fitBounds(bounds.current, 60);
          }}
        >
          Tout afficher
        </button>
      )}
    </div>
  );
}
