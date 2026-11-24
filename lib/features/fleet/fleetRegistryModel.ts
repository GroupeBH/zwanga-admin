/** Même normalisation que le backend pour comparer les plaques : majuscules, sans espaces. */
export const normalizePlate = (plate: string) => plate.trim().toUpperCase().replace(/\s+/g, "");
