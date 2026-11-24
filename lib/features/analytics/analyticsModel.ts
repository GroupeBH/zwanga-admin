/*
 * Statistiques calculées par zwanga-backend (src/admin/admin-analytics.service.ts,
 * src/safety/safety.service.ts). Aucune agrégation n'est refaite ici : ce fichier
 * ne fait que typer, borner la période demandée et mettre en forme.
 * Sans dépendance réseau (testé dans tests/analytics.test.cjs).
 */

/** Période renvoyée par le serveur : `to` est exclusif, dates en UTC sur `createdAt`. */
export interface StatsPeriod {
  from: string;
  to: string;
  timezone: "UTC";
  dateField: "createdAt";
  toExclusive: true;
}

export interface TripDriverRow {
  driverId: string;
  firstName: string | null;
  lastName: string | null;
  total: number;
  completed: number;
  cancelled: number;
  /** Moyenne des notes reçues comme conducteur sur ces trajets ; null sans note. */
  averageRating: number | null;
  ratingCount: number;
}

export interface TripStats {
  total: number;
  byStatus: { upcoming: number; ongoing: number; completed: number; cancelled: number };
  completionRate: number | null;
  cancellationRate: number | null;
  daily: { date: string; published: number; completed: number; cancelled: number }[];
  popularRoutes: { departureLocation: string; arrivalLocation: string; total: number }[];
  drivers: TripDriverRow[];
}

export interface AnalyticsOverview extends TripStats {
  period: StatsPeriod;
  previous: (TripStats & { period: StatsPeriod }) | null;
  definitions: Record<string, string>;
}

export interface PaymentStats {
  period: StatsPeriod;
  groupBy: PaymentGroupBy;
  total: number;
  succeeded: number;
  failed: number;
  cancelled: number;
  pending: number;
  successRate: number | null;
  volumes: { currency: string; count: number; requestedAmount: number; succeededAmount: number }[];
  groups: {
    key: string;
    currency: string;
    count: number;
    requestedAmount: number;
    succeeded: number;
    failed: number;
    pending: number;
    succeededAmount: number;
    successRate: number | null;
  }[];
  failuresByOperator: { provider: string; operator: string; currency: string; count: number; amount: number }[];
  pendingPayouts: {
    count: number;
    oldestCreatedAt: string | null;
    oldestAgeSeconds: number | null;
    averageAgeSeconds: number | null;
    under1Hour: number;
    between1And24Hours: number;
    over24Hours: number;
  };
}
export type PaymentGroupBy = "day" | "provider" | "operator";

export interface RatingStats {
  period: StatsPeriod;
  total: number;
  averageRating: number | null;
  distribution: { rating: number; count: number }[];
  trips: TripStats;
}

export interface PromotionStats {
  period: StatsPeriod;
  totalDrivers: number;
  newDrivers: number;
  totalTrips: number;
  activeDriverCount: number;
  avgTripsPerDriver: number | null;
  referralRewards: {
    status: "pending" | "available" | "reversed";
    sourceType: "subscription_payment" | "booking_payment";
    sourceCurrency: string;
    count: number;
    tokens: number;
    amount: number;
  }[];
  loyaltyRewards: { currency: string; count: number; tokens: number }[];
  promotionCodes: { available: false; reason: string };
}

export interface ReportStats {
  period: StatsPeriod;
  total: number;
  byReason: Record<string, number>;
  byStatus: Record<string, number>;
}

export interface AdminSearchResult {
  users: { total: number; items: { id: string; firstName: string | null; lastName: string | null; phone: string; status: string }[] };
  trips: { total: number; items: { id: string; departureLocation: string; arrivalLocation: string; status: string; departureDate: string }[] };
  payments: { total: number; items: { id: string; reference: string; status: string; amount: number; currency: string }[] };
  tickets: { total: number; items: { id: string; subject: string; status: string; createdAt: string }[] };
  limitPerType: number;
}

/* ------------------------------------------------------------- période */

export type PeriodPreset = "7d" | "30d" | "90d" | "365d" | "custom";
/** Dates calendaires UTC, `to` inclus : c'est le contrat des routes de statistiques. */
export interface DateRange { from: string; to: string }

export const PERIOD_PRESETS: { key: Exclude<PeriodPreset, "custom">; label: string; days: number }[] = [
  { key: "7d", label: "7 jours", days: 7 },
  { key: "30d", label: "30 jours", days: 30 },
  { key: "90d", label: "90 jours", days: 90 },
  { key: "365d", label: "12 mois", days: 365 },
];
/** Le serveur refuse au-delà de 366 jours. */
export const MAX_RANGE_DAYS = 366;
const DAY = 86_400_000;

const utcDay = (date: Date) => date.toISOString().slice(0, 10);
const parseDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && utcDay(date) === value ? date : null;
};

/** `days` jours calendaires UTC qui se terminent aujourd'hui (inclus). */
export function presetRange(days: number, now = new Date()): DateRange {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { from: utcDay(new Date(today - (days - 1) * DAY)), to: utcDay(new Date(today)) };
}

/** Message d'erreur en français, ou null si le serveur acceptera la période. */
export function rangeError(range: DateRange): string | null {
  const from = parseDay(range.from), to = parseDay(range.to);
  if (!from || !to) return "Choisissez une date de début et une date de fin.";
  if (from > to) return "La date de début doit précéder la date de fin.";
  if ((to.getTime() - from.getTime()) / DAY + 1 > MAX_RANGE_DAYS) return `Période limitée à ${MAX_RANGE_DAYS} jours.`;
  return null;
}

/** Nombre de jours couverts, bornes incluses. */
export const rangeDays = (range: DateRange) => {
  const from = parseDay(range.from), to = parseDay(range.to);
  return from && to ? Math.round((to.getTime() - from.getTime()) / DAY) + 1 : 0;
};

/** Période serveur (`to` exclusif) → libellé lisible avec la fin incluse. */
export function periodLabel(period: Pick<StatsPeriod, "from" | "to"> | undefined | null): string {
  if (!period) return "";
  const from = new Date(period.from), lastDay = new Date(new Date(period.to).getTime() - 1);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(lastDay.getTime())) return "";
  const fmt = (date: Date) => date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `du ${fmt(from)} au ${fmt(lastDay)}`;
}

/* ---------------------------------------------------------- mise en forme */

const count = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const formatCount = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : count.format(Number(value));

/** Le serveur renvoie null pour une population vide : on affiche un tiret, jamais 0 %. */
export const formatRate = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : `${oneDecimal.format(Number(value))} %`;

export const formatRating = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : oneDecimal.format(Number(value));

/** Part d'un total en pourcentage, null si le total est nul. */
export const share = (part: number, total: number) => (total > 0 ? (100 * part) / total : null);

/** Âge en secondes → « 3 h 20 », « 2 j 4 h », « 45 min ». */
export function formatAge(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) return "—";
  const minutes = Math.floor(Number(seconds) / 60);
  if (minutes < 60) return `${Math.max(minutes, 0)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${String(minutes % 60).padStart(2, "0")}`;
  return `${Math.floor(hours / 24)} j ${hours % 24} h`;
}

export type Trend = { label: string; direction: "up" | "down" | "flat" } | null;

/** Évolution d'un volume par rapport à la période précédente de même durée. */
export function countTrend(current: number, previous: number | null | undefined): Trend {
  if (previous === null || previous === undefined) return null;
  if (previous === 0) return current === 0 ? { label: "stable", direction: "flat" } : { label: "nouveau", direction: "up" };
  const change = (100 * (current - previous)) / previous;
  if (Math.abs(change) < 0.05) return { label: "stable", direction: "flat" };
  return { label: `${change > 0 ? "+" : "−"}${oneDecimal.format(Math.abs(change))} %`, direction: change > 0 ? "up" : "down" };
}

/** Évolution d'un taux, en points : un taux ne se compare pas en pourcentage de lui-même. */
export function rateTrend(current: number | null, previous: number | null | undefined): Trend {
  if (current === null || previous === null || previous === undefined) return null;
  const diff = current - previous;
  if (Math.abs(diff) < 0.05) return { label: "stable", direction: "flat" };
  return { label: `${diff > 0 ? "+" : "−"}${oneDecimal.format(Math.abs(diff))} pt`, direction: diff > 0 ? "up" : "down" };
}

export const driverName = (row: Pick<TripDriverRow, "firstName" | "lastName" | "driverId">) =>
  `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || `Conducteur ${row.driverId.slice(0, 8)}`;

/* -------------------------------------------------------------- libellés */

export const REPORT_REASON_LABEL: Record<string, string> = {
  inappropriate_behavior: "Comportement inapproprié",
  harassment: "Harcèlement",
  safety_concern: "Sécurité",
  fraud: "Fraude",
  other: "Autre",
};
export const REPORT_STATUS_LABEL: Record<string, string> = {
  pending: "À traiter",
  under_review: "En cours d'examen",
  resolved: "Résolu",
  dismissed: "Classé sans suite",
};
export const TRIP_STATUS_LABEL: Record<string, string> = {
  upcoming: "À venir",
  ongoing: "En cours",
  completed: "Terminé",
  cancelled: "Annulé",
};
export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  succeeded: "Réussi",
  failed: "Échoué",
  cancelled: "Annulé",
  pending: "En attente",
  initiated: "Initié",
};
export const PROVIDER_LABEL: Record<string, string> = { flexpay: "FlexPay", pawapay: "pawaPay" };
export const operatorLabel = (value: string) => (value === "unknown" ? "Non communiqué" : value);
export const REFERRAL_STATUS_LABEL: Record<string, string> = {
  pending: "En attente",
  available: "Disponible",
  reversed: "Annulée",
};
export const REFERRAL_SOURCE_LABEL: Record<string, string> = {
  booking_payment: "Paiement de réservation",
  subscription_payment: "Paiement d'abonnement",
};

/** Ligne CSV échappée pour Excel (séparateur virgule, guillemets doublés). */
export const csvLine = (cells: readonly (string | number | null | undefined)[]) =>
  cells.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",");
