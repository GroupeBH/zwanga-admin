import type { ZoneGeometry } from "./zonesApi";
/** Accept a geometry or one Feature; never discard a FeatureCollection silently. */
export function parseZoneGeoJson(text: string): ZoneGeometry {
  if (text.length > 250_000)
    throw Error("GeoJSON trop volumineux (250 Ko maximum).");
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    throw Error("Le contenu doit être un GeoJSON valide.");
  }
  const object = input as {
    type?: string;
    geometry?: unknown;
    coordinates?: unknown;
  } | null;
  const geometry = (
    object?.type === "Feature" ? object.geometry : object
  ) as typeof object;
  const polygons =
    geometry?.type === "Polygon"
      ? [geometry.coordinates]
      : geometry?.type === "MultiPolygon"
        ? geometry.coordinates
        : null;
  if (!Array.isArray(polygons) || !polygons.length || polygons.length > 100)
    throw Error("Importer un Polygon, un MultiPolygon ou une Feature unique.");
  let points = 0,
    rings = 0;
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || !polygon.length)
      throw Error("Polygone vide.");
    for (const ring of polygon) {
      if (++rings > 100 || !Array.isArray(ring) || ring.length < 4)
        throw Error("Anneau invalide ou limite de 100 anneaux dépassée.");
      for (const point of ring) {
        if (
          ++points > 5000 ||
          !Array.isArray(point) ||
          point.length !== 2 ||
          point.some((v) => typeof v !== "number" || !Number.isFinite(v)) ||
          Math.abs(point[0]) > 180 ||
          Math.abs(point[1]) > 85
        )
          throw Error(
            "Coordonnées invalides ou limite de 5 000 points dépassée.",
          );
      }
      if (
        ring[0][0] !== ring[ring.length - 1][0] ||
        ring[0][1] !== ring[ring.length - 1][1]
      )
        throw Error("Chaque contour doit être fermé.");
      for (let i = 1; i < ring.length; i++)
        if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180)
          throw Error(
            "Les zones traversant le méridien 180° ne sont pas prises en charge.",
          );
    }
  }
  return { type: "MultiPolygon", coordinates: polygons as number[][][][] };
}
export function zonePreview(geometries: ZoneGeometry[]) {
  const points = geometries.flatMap((g) => g.coordinates.flat(2));
  if (!points.length) return null;
  let west = 180,
    east = -180,
    south = 90,
    north = -90;
  for (const [x, y] of points) {
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.min(south, y);
    north = Math.max(north, y);
  }
  const scale = Math.min(
    760 / Math.max(east - west, 0.00001),
    280 / Math.max(north - south, 0.00001),
  );
  const project = ([x, y]: number[]) =>
    String(20 + (x - west) * scale) + "," + String(20 + (north - y) * scale);
  return {
    bounds: { west, east, south, north },
    paths: geometries.map((g) =>
      g.coordinates
        .map((p) =>
          p.map((r) => "M" + r.map(project).join(" L") + " Z").join(" "),
        )
        .join(" "),
    ),
  };
}
