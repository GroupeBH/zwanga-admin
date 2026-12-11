export interface DocumentPackEstimate {
  code: string; version: number; name: string; currency: 'USD'; indicative: true;
  totalMinor: number; capitalMinor: number; dossierFeeMinor: number; creditFeeMinor: number; taxMinor: number;
  roundingMinor: number; installments: number[];
  documents: { code: string; label: string; note: string }[];
}
export interface DocumentPackConfig {
  version: number; exchangeRateMinor: number; dossierRateBps: number; creditRateBps: number; taxRateBps: number;
  packs: { code: string; name: string; enabled: boolean;
    lines: { code: string; label: string; currency: 'USD' | 'CDF'; amountMinor: number; annual: boolean; note: string }[] }[];
}
export interface DocumentPackCatalogue {
  version: number; config: DocumentPackConfig; items: DocumentPackEstimate[];
  analysis: { code: string; netAt10PercentDefaultMinor: number; netAt15PercentDefaultMinor: number }[];
}

/** Ignore JSONB/class-transformer property ordering when comparing a preview to the draft. */
export function packConfigFingerprint(config: DocumentPackConfig): string {
  return JSON.stringify(config, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}
