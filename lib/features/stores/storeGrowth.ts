import type { StoreGrowthMetric, StoreGrowthPlatform, StorePlatform } from "./storesApi";

/** Indicateurs mis en avant pour chaque store, dans l'ordre du parcours d'acquisition. */
export const GROWTH_LAYOUT: Record<StorePlatform, { headline: string; funnel: string[]; trend: string; loss: string; countries: string }> = {
  google: {
    headline: "google.installed_base",
    funnel: ["google.store_visitors", "google.store_acquisitions"],
    trend: "google.device_installs",
    loss: "google.device_uninstalls",
    countries: "google.device_installs",
  },
  apple: {
    headline: "apple.first_time_downloads",
    funnel: ["apple.impressions", "apple.product_page_views", "apple.first_time_downloads"],
    trend: "apple.first_time_downloads",
    loss: "apple.deletions",
    countries: "apple.first_time_downloads",
  },
};

export const growthMetric = (platform: StoreGrowthPlatform, id: string) =>
  platform.metrics.find((metric) => metric.metric === id);

export type GrowthTrend = { label: string; direction: "up" | "down" | "flat" } | null;

const oneDecimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/**
 * Évolution face à la période précédente. Une somme ne se compare que si les
 * deux périodes ont autant de jours publiés : sinon l'écart viendrait du
 * retard des stores, pas de l'activité.
 */
export function growthTrend(metric: StoreGrowthMetric | undefined): GrowthTrend {
  if (!metric) return null;
  if (metric.kind === "flow" && metric.observedDays !== metric.previousObservedDays) return null;
  return changeTrend(metric.current, metric.previous);
}

/** Écart en pourcentage d'un volume. */
export function changeTrend(current: number | null, previous: number | null): GrowthTrend {
  if (current === null || previous === null) return null;
  if (previous === 0) return current === 0 ? { label: "stable", direction: "flat" } : { label: "nouveau", direction: "up" };
  const change = (100 * (current - previous)) / previous;
  if (Math.abs(change) < 0.05) return { label: "stable", direction: "flat" };
  return { label: `${change > 0 ? "+" : "−"}${oneDecimal.format(Math.abs(change))} %`, direction: change > 0 ? "up" : "down" };
}

/** Écart d'un taux en points. */
export function pointsTrend(current: number | null, previous: number | null): GrowthTrend {
  if (current === null || previous === null) return null;
  const diff = current - previous;
  if (Math.abs(diff) < 0.05) return { label: "stable", direction: "flat" };
  return { label: `${diff > 0 ? "+" : "−"}${oneDecimal.format(Math.abs(diff))} pt`, direction: diff > 0 ? "up" : "down" };
}

/** Chiffre principal d'une carte : un stock affiche sa dernière valeur connue. */
export function headlineValue(metric: StoreGrowthMetric | undefined) {
  if (!metric) return { value: null, date: null };
  if (metric.kind === "level") return { value: metric.latest?.value ?? null, date: metric.latest?.date ?? null };
  return { value: metric.current, date: null };
}

export const coverageLabel = (metric: StoreGrowthMetric | undefined) => {
  if (!metric || metric.kind === "level") return "";
  if (!metric.observedDays) return "Aucun jour publié";
  return metric.observedDays < metric.expectedDays ? `${metric.observedDays} / ${metric.expectedDays} jours publiés` : "";
};

/** Répartition des notes, de 5 à 1 étoile, en part des avis de la période. */
export function ratingBreakdown(ratings: StoreGrowthPlatform["reviews"]["ratings"]) {
  const total = (["1", "2", "3", "4", "5"] as const).reduce((sum, star) => sum + (ratings[star] ?? 0), 0);
  return (["5", "4", "3", "2", "1"] as const).map((star) => ({
    star: Number(star),
    count: ratings[star] ?? 0,
    percent: total ? Math.round(((ratings[star] ?? 0) / total) * 100) : 0,
  }));
}

const count = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
export const formatGrowthCount = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : count.format(value);
export const formatRating = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : value.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const formatPercent = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `${oneDecimal.format(value)} %`;
