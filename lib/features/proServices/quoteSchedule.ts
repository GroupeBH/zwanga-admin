import { minor } from './types';

export interface InstallmentDraft { dueDate: string; amount: string }

/** Amount in minor units, or null while the field is empty or invalid. */
export function parseMinor(value: string): number | null {
  try { return minor(value); } catch { return null; }
}

/** Minor units as the plain decimal an operator types back in an amount field. */
export const minorInput = (value: number) => String(value / 100);

/**
 * What the schedule still has to cover: total − deposit − instalments.
 * 0 means the quote is balanced; null means an amount cannot be read yet.
 */
export function scheduleGap(total: string, deposit: string, rows: InstallmentDraft[]): number | null {
  const totalMinor = parseMinor(total), depositMinor = parseMinor(deposit);
  if (totalMinor === null || depositMinor === null) return null;
  let planned = 0;
  for (const row of rows) {
    const value = parseMinor(row.amount);
    if (value === null) return null;
    planned += value;
  }
  return totalMinor - depositMinor - planned;
}

/** Same day on each following month, held back to the last day of shorter months. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** Equal monthly instalments; the last one absorbs the rounding so the sum is exact. */
export function monthlyInstallments(amountMinor: number, count: number, firstDate: string): InstallmentDraft[] {
  if (!Number.isInteger(count) || count < 1 || count > 36) throw new Error('Choisissez entre 1 et 36 mensualités.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDate)) throw new Error('Indiquez la date de la première échéance.');
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) throw new Error('Aucun montant à échelonner : vérifiez le total et l’apport.');
  if (amountMinor < count) throw new Error('Montant trop faible pour ce nombre de mensualités.');
  const share = Math.floor(amountMinor / count);
  return Array.from({ length: count }, (_, index) => ({
    dueDate: addMonths(firstDate, index),
    amount: minorInput(index === count - 1 ? amountMinor - share * (count - 1) : share),
  }));
}
