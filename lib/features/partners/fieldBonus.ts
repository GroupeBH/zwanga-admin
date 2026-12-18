/** Keep the same unit and ceiling as the backend finance policy. */
export const FIELD_BONUS_MAX_TOKENS = 5_000;
export function fieldBonusError(amount: number, note: string): string | null {
  if (!Number.isFinite(amount) || amount < 0.01 || amount > FIELD_BONUS_MAX_TOKENS || Math.round(amount * 100) / 100 !== amount)
    return 'Indiquez entre 0,01 et 5 000 jetons (50 000 FC maximum), avec deux décimales maximum.';
  if (note.trim().length < 10 || note.trim().length > 500) return 'Le message doit contenir entre 10 et 500 caractères.';
  return null;
}
