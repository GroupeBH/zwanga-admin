/**
 * Périodes des états financiers. Les dates sont des jours calendaires de
 * Kinshasa, bornes incluses : « 2026-11-01 » à « 2026-11-30 » couvre tout novembre.
 */

export type PeriodKind = "month" | "quarter" | "year" | "custom";
export type CompareMode = "previous" | "lastYear" | "none";
export interface DayRange {
  from: string;
  to: string;
}
export interface StatementPeriod extends DayRange {
  kind: PeriodKind;
  /** La fin choisie est dans le futur : les chiffres s'arrêtent à aujourd'hui. */
  inProgress: boolean;
  label: string;
}

export const STATEMENT_TIMEZONE = "Africa/Kinshasa";
/** Une année bissextile au plus, comme le contrat du serveur. */
export const MAX_PERIOD_DAYS = 366;

export const PERIOD_KIND_LABEL: Record<PeriodKind, string> = {
  month: "Mois",
  quarter: "Trimestre",
  year: "Année",
  custom: "Dates libres",
};
export const COMPARE_LABEL: Record<CompareMode, string> = {
  previous: "Période précédente",
  lastYear: "Même période l’an dernier",
  none: "Sans comparaison",
};

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const SHORT_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const pad = (value: number) => String(value).padStart(2, "0");
const iso = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const parts = (day: string) => day.split("-").map(Number) as [number, number, number];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Aujourd'hui à Kinshasa, au format AAAA-MM-JJ. */
export function kinshasaToday(now = new Date()) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: STATEMENT_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export function isValidDay(value: string) {
  if (!DAY.test(value)) return false;
  const [year, month, day] = parts(value);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month);
}

/** Nombre de jours d'une période, bornes incluses. */
export function dayCount({ from, to }: DayRange) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
}

export function addDays(day: string, offset: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
}

/** Décale une date de n mois en gardant le jour, ramené à la fin du mois si besoin (31 → 30). */
export function shiftMonths(day: string, months: number) {
  const [year, month, date] = parts(day);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = (index % 12) + 1;
  return iso(targetYear, targetMonth, Math.min(date, daysIn(targetYear, targetMonth)));
}
const isMonthEnd = (day: string) => {
  const [year, month, date] = parts(day);
  return date === daysIn(year, month);
};
/** Comme shiftMonths, mais une fin de mois reste une fin de mois (30 nov. → 31 oct.). */
const shiftEnd = (day: string, months: number) => {
  const shifted = shiftMonths(day, months);
  if (!isMonthEnd(day)) return shifted;
  const [year, month] = parts(shifted);
  return iso(year, month, daysIn(year, month));
};

const formatShort = (day: string, withYear = true, withMonth = true) => {
  const [year, month, date] = parts(day);
  return `${date === 1 ? "1er" : date}${withMonth ? ` ${SHORT_MONTHS[month - 1]}` : ""}${withYear ? ` ${year}` : ""}`;
};
export function rangeLabel({ from, to }: DayRange) {
  if (from === to) return `Le ${formatShort(from)}`;
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const sameMonth = sameYear && from.slice(5, 7) === to.slice(5, 7);
  return `Du ${formatShort(from, !sameYear, !sameMonth)} au ${formatShort(to)}`;
}

/** Valeur par défaut de chaque nature de période : celle qui contient aujourd'hui. */
export function defaultPeriodValue(kind: PeriodKind, today = kinshasaToday()) {
  const [year, month] = parts(today);
  if (kind === "month") return `${year}-${pad(month)}`;
  if (kind === "quarter") return `${year}-T${Math.ceil(month / 3)}`;
  if (kind === "year") return String(year);
  return `${iso(year, month, 1)}_${today}`;
}

/**
 * Transforme le choix de l'écran (« 2026-11 », « 2026-T4 », « 2026 » ou
 * « 2026-11-01_2026-11-17 ») en période. Une fin future est ramenée à aujourd'hui.
 */
export function resolvePeriod(kind: PeriodKind, value: string, today = kinshasaToday()): StatementPeriod | null {
  let from: string;
  let to: string;
  let label: string;
  if (kind === "month") {
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    if (!match) return null;
    const [year, month] = [Number(match[1]), Number(match[2])];
    if (month < 1 || month > 12) return null;
    from = iso(year, month, 1);
    to = iso(year, month, daysIn(year, month));
    label = `${MONTHS[month - 1][0].toUpperCase()}${MONTHS[month - 1].slice(1)} ${year}`;
  } else if (kind === "quarter") {
    const match = /^(\d{4})-T([1-4])$/.exec(value);
    if (!match) return null;
    const [year, quarter] = [Number(match[1]), Number(match[2])];
    const first = (quarter - 1) * 3 + 1;
    from = iso(year, first, 1);
    to = iso(year, first + 2, daysIn(year, first + 2));
    label = `T${quarter} ${year} (${SHORT_MONTHS[first - 1]} – ${SHORT_MONTHS[first + 1]})`;
  } else if (kind === "year") {
    if (!/^\d{4}$/.test(value)) return null;
    from = `${value}-01-01`;
    to = `${value}-12-31`;
    label = `Année ${value}`;
  } else {
    const [start, end] = value.split("_");
    if (!start || !end || !isValidDay(start) || !isValidDay(end) || start > end) return null;
    from = start;
    to = end;
    label = "";
  }
  if (from > today) return null;
  const inProgress = to > today;
  if (inProgress) to = today;
  if (dayCount({ from, to }) > MAX_PERIOD_DAYS) return null;
  return { kind, from, to, inProgress, label: label || rangeLabel({ from, to }) };
}

/**
 * Période de comparaison de même longueur. Une période en cours se compare au
 * même nombre de jours (du 1er au 26 novembre ↔ du 1er au 26 octobre), pour ne
 * pas opposer un mois entamé à un mois complet.
 */
export function comparisonRange(period: StatementPeriod, mode: CompareMode): DayRange | null {
  if (mode === "none") return null;
  if (mode === "lastYear") return { from: shiftMonths(period.from, -12), to: shiftEnd(period.to, -12) };
  const months = period.kind === "month" ? 1 : period.kind === "quarter" ? 3 : period.kind === "year" ? 12 : 0;
  if (months) return { from: shiftMonths(period.from, -months), to: period.inProgress ? shiftMonths(period.to, -months) : shiftEnd(period.to, -months) };
  const length = dayCount(period);
  return { from: addDays(period.from, -length), to: addDays(period.from, -1) };
}

/** Années proposées : depuis le lancement de Zwanga jusqu'à l'année en cours. */
export function selectableYears(today = kinshasaToday(), first = 2025) {
  const current = Number(today.slice(0, 4));
  return Array.from({ length: Math.max(1, current - first + 1) }, (_, index) => current - index);
}
