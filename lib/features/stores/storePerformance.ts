export interface ApplePerformancePoint {
  platform: string; category: string; metric: string; unit: string;
  device: string; percentile: string; version: string; value: number;
}
const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const rows = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const text = (v: unknown) => typeof v === 'string' ? v : '';

/** Apple productData contains platforms, not versions or daily series. Never sum percentiles. */
export function applePerformancePoints(data: unknown): ApplePerformancePoint[] {
  const points: ApplePerformancePoint[] = [];
  for (const product of rows(data)) {
    const p = record(product);
    for (const category of rows(p.metricCategories)) {
      const c = record(category);
      for (const metric of rows(c.metrics)) {
        const m = record(metric);
        for (const dataset of rows(m.datasets)) {
          const d = record(dataset), filter = record(d.filterCriteria);
          for (const point of rows(d.points)) {
            const value = record(point);
            if (typeof value.value !== 'number' || !Number.isFinite(value.value) || value.value < 0 || !text(value.version)) continue;
            points.push({ platform: text(p.platform), category: text(c.identifier), metric: text(m.identifier),
              unit: text(record(m.unit).displayName) || text(record(m.unit).identifier),
              device: text(filter.deviceMarketingName) || text(filter.device), percentile: text(filter.percentile),
              version: text(value.version), value: value.value });
          }
        }
      }
    }
  }
  return points;
}

export const APPLE_METRIC_LABELS: Record<string, string> = {
  launchTime: 'Temps de lancement', peakMemory: 'Mémoire maximale',
  averageMemory: 'Mémoire moyenne', hangRate: 'Blocages', diskWrites: 'Écritures disque',
  batteryDrain: 'Consommation de batterie', scrollHitchRate: 'Saccades de défilement',
};
export const APPLE_PERCENTILE_LABELS: Record<string, string> = {
  'percentile.fifty': 'P50 (médiane)', 'percentile.ninety': 'P90',
};
