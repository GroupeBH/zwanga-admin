import type { MappedTrip, MapCoordinate } from "./tripMapApi";

export const VEHICLE_TYPES = [
  { value: "car", label: "Voiture" },
  { value: "motorcycle_2_wheels", label: "Moto" },
  { value: "motorcycle_3_wheels", label: "Tricycle" },
] as const;
export function vehicleLabel(type: string | null) {
  return VEHICLE_TYPES.find((item) => item.value === type)?.label ?? "Véhicule";
}
export function validCoordinate(
  point: MapCoordinate | null,
): point is MapCoordinate {
  return Boolean(
    point &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180 &&
    (point.lat !== 0 || point.lng !== 0),
  );
}
export function isLivePosition(
  trip: MappedTrip,
  now: number,
  maxAgeSeconds: number,
) {
  const at = Date.parse(trip.lastLocationUpdateAt ?? "");
  return (
    trip.status === "ongoing" &&
    trip.positionStatus === "fresh" &&
    validCoordinate(trip.currentPosition) &&
    Number.isFinite(at) &&
    now - at <= maxAgeSeconds * 1000 &&
    at <= now + 5000
  );
}
export function isLiveSnapshot(
  receivedAt: number | undefined,
  now: number,
  online: boolean,
  failed: boolean,
) {
  return (
    online &&
    !failed &&
    typeof receivedAt === "number" &&
    now - receivedAt < 15000
  );
}
/** Fixed SVG shapes only; account data is never interpolated into HTML. */
export function vehicleSvg(type: string | null) {
  const shape =
    type === "car"
      ? '<path d="m5 9 2-5h10l2 5M4 10h16v9H4zM7 19v2m10-2v2M7 13h2m6 0h2"/>'
      : type === "motorcycle_2_wheels"
        ? '<circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="m5 17 5-8 4 8H5m9 0 5-5-3-8h-3m-4 5H6"/>'
        : type === "motorcycle_3_wheels"
          ? '<path d="M5 8h12l2 8H4l1-8Zm1 0V4h10l1 4M10 8v8"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/><circle cx="12" cy="21" r="1"/>'
          : '<path d="M4 8h16v10H4zM7 18v3m10-3v3M8 12h8"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
}
