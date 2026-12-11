import type { DocumentPackConfig } from './documentPacks';
import { amount, minor } from './types';

export type DocumentOption = { code: string; label: string };
export type TariffPack = DocumentPackConfig['packs'][number];

/** Display the published document cost, preserving both currencies and all ancillary lines. */
export function documentTariffLabel(lines: TariffPack['lines']) {
  if (!lines.length) return 'À confirmer';
  return (['USD', 'CDF'] as const).flatMap(currency => {
    const sameCurrency = lines.filter(line => line.currency === currency);
    return sameCurrency.length ? [amount(sameCurrency.reduce((sum, line) => sum + line.amountMinor, 0), currency)] : [];
  }).join(' + ');
}

export function individualTariffConfig(base: DocumentPackConfig, vehicle: string, document: DocumentOption, values: FormData): DocumentPackConfig {
  const pack = base.packs.find(item => item.code === vehicle);
  if (!pack) throw new Error('Type de véhicule introuvable.');
  const previous = pack.lines.filter(line => line.code === document.code);
  if (!previous.length && pack.lines.length >= 20) throw new Error('Limite de 20 lignes atteinte pour ce véhicule.');
  const source = previous.length ? previous : [{ code: document.code, label: document.label, amountMinor: 0,
    currency: 'USD' as const, annual: false, note: '' }];
  const replacements = source.map((line, index): TariffPack['lines'][number] => {
    const currency = String(values.get(`currency-${index}`));
    if (currency !== 'USD' && currency !== 'CDF') throw new Error('Devise invalide.');
    const note = String(values.get(`note-${index}`) ?? '').trim();
    if (note.length > 300) throw new Error('Précision trop longue (300 caractères maximum).');
    return { ...line, amountMinor: minor(String(values.get(`cost-${index}`) ?? '')), currency, note };
  });
  let index = 0;
  const lines = previous.length ? pack.lines.map(line => line.code === document.code ? replacements[index++] : line)
    : [...pack.lines, ...replacements];
  return { ...base, packs: base.packs.map(item => item.code === vehicle ? { ...item, lines } : item) };
}

export function unpricedDocuments(pack: TariffPack, options: DocumentOption[], added: string[] = []) {
  return options.filter((option, index) => options.findIndex(item => item.code === option.code) === index &&
    !pack.lines.some(line => line.code === option.code) && !added.includes(option.code));
}

/** Additional rows are deliberately blank until an administrator enters a price. */
export function addedTariffLines(values: FormData, pack: TariffPack, index: number, options: DocumentOption[]): TariffPack['lines'] {
  const codes = values.getAll(`new-code-${index}`).map(String);
  const allowed = unpricedDocuments(pack, options);
  if (new Set(codes).size !== codes.length || pack.lines.length + codes.length > 20 ||
      codes.some(code => !allowed.some(option => option.code === code))) {
    throw new Error('Choisissez un document non tarifé dans le catalogue.');
  }
  return codes.map((code): TariffPack['lines'][number] => {
    const currency = String(values.get(`new-currency-${index}-${code}`));
    if (currency !== 'USD' && currency !== 'CDF') throw new Error('Devise invalide.');
    return { code, label: allowed.find(option => option.code === code)!.label,
      currency, amountMinor: minor(String(values.get(`new-cost-${index}-${code}`) ?? '')),
      annual: values.get(`new-annual-${index}-${code}`) === 'on',
      note: String(values.get(`new-note-${index}-${code}`) ?? '').trim(),
    };
  });
}
