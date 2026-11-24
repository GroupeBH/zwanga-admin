import type { AssetCredit, AssetCreditStatus, AssetEntryKind, AssetKind, AssetRequestStatus } from "./assetCreditApi";

/* Libellés et calculs du crédit matériel, sans dépendance réseau (testés dans tests/assetCredit.test.cjs). */

export const ASSET_KIND_LABEL: Record<AssetKind, string> = { phone: "Téléphone", helmet: "Casque", gps_tracker: "Traceur GPS", delivery_equipment: "Matériel de livraison", vehicle: "Véhicule", equipment: "Autre équipement" };

/** Percent input is exact to two decimals; never silently round an offered rate. */
export function parseCreditRate(input: string): number | null {
  const value = input.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const bps = Math.round(Number(value) * 100);
  return Number.isInteger(bps) && bps >= 1 && bps <= 9500 ? bps : null;
}

export const CREDIT_STATUS_LABEL: Record<AssetCreditStatus, string> = {
  offered: "Offre envoyée",
  accepted: "Accepté, à remettre",
  active: "En remboursement",
  settled: "Soldé",
  declined: "Refusé",
  cancelled: "Annulé",
};

export const REQUEST_STATUS_LABEL: Record<AssetRequestStatus, string> = { submitted: "À étudier", offered: "Offre faite", closed: "Clôturée" };

export const ENTRY_KIND_LABEL: Record<AssetEntryKind, string> = {
  trip_earning: "Retenue sur un gain de trajet",
  trip_cash: "Prélèvement après un trajet cash",
  wallet: "Remboursement volontaire",
  reversal: "Annulation après correction",
};

/** Centimes CDF → « 120 000 FC » (la précision du portefeuille est de 0,1 FC). */
export const formatFc = (minor: string | number | null | undefined) => {
  const value = Number(minor ?? 0);
  return Number.isFinite(value) ? `${(value / 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} FC` : "—";
};

/** Saisie en FC entiers (« 350 000 ») → centimes, ou null (1 FC à 10 milliards de FC). */
export const parseFc = (input: string): number | null => {
  const digits = input.replace(/[\s\u00a0\u202f.]/g, "");
  if (!/^\d{1,11}$/.test(digits)) return null;
  const fc = Number(digits);
  return fc >= 1 && fc <= 10_000_000_000 ? fc * 100 : null;
};

/** Restant à rembourser = capital − remboursé ; la part « due » après un trajet cash y est déjà comprise. */
export const remainingMinor = (credit: Pick<AssetCredit, "principalMinor" | "paidMinor">) =>
  Math.max(0, Number(credit.principalMinor) - Number(credit.paidMinor));
