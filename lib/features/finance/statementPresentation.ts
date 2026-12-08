import type {
  FinancialStatements,
  Statement,
  StatementLine,
  StatementNature,
  StatementSegment,
  StatementSource,
} from "./financialStatementsApi";

const cdf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const tokens = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** « 1 250 000 FC », « −35 000 FC » : le signe moins typographique reste lisible. */
export function formatCdf(amount: number | null | undefined) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "—";
  const rounded = Math.round(amount);
  return `${rounded < 0 ? "−" : ""}${cdf.format(Math.abs(rounded))} FC`;
}
export function formatTokenCount(amount: number | null | undefined) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "—";
  return `${tokens.format(amount)} jeton${Math.abs(amount) > 1 ? "s" : ""}`;
}

export type VariationTone = "good" | "bad" | "neutral";
export interface Variation {
  /** Écart en CDF, current − previous. */
  delta: number;
  /** Écart relatif en %, null quand la comparaison part de zéro. */
  percent: number | null;
  tone: VariationTone;
  label: string;
}

/**
 * Écart avec la période de comparaison, coloré selon ce qu'une hausse veut dire
 * pour Zwanga : plus de produits est favorable, plus de charges ne l'est pas.
 */
export function variation(current: number | null | undefined, previous: number | null | undefined, nature: StatementNature = "neutral"): Variation | null {
  if (current === null || current === undefined || previous === null || previous === undefined) return null;
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return null;
  const delta = Math.round(current) - Math.round(previous);
  const rate = previous === 0 ? null : (delta / Math.abs(previous)) * 100;
  let tone: VariationTone = "neutral";
  if (delta !== 0 && nature !== "neutral") tone = (delta > 0) === (nature === "positive") ? "good" : "bad";
  let label: string;
  if (delta === 0) label = "Stable";
  else if (rate === null) label = delta > 0 ? "Nouveau" : "—";
  else label = `${rate > 0 ? "+" : "−"}${percent.format(Math.abs(rate))} %`;
  return { delta, percent: rate, tone, label };
}

export const SEGMENT_LABEL: Record<StatementSegment, string> = {
  trips: "Trajets",
  subscriptions: "Abonnements",
  tokens: "Jetons",
  referral: "Parrainage",
  promotions: "Promotions et bonus",
  asset_credit: "Crédit matériel",
  pro: "Zwanga Pro",
  other: "Autres",
};

/** Page de l'admin qui liste les opérations derrière une ligne. */
export const SOURCE_LINK: Record<StatementSource, { href: string; label: string }> = {
  payments: { href: "/payments", label: "Voir les paiements" },
  tokens: { href: "/tokens", label: "Voir les jetons" },
  subscriptions: { href: "/subscriptions", label: "Voir les abonnements" },
  referrals: { href: "/referrals", label: "Voir le parrainage" },
  credits: { href: "/zwanga-services/credits", label: "Voir les crédits" },
  pro: { href: "/zwanga-pro", label: "Voir Zwanga Pro" },
  trips: { href: "/trips", label: "Voir les trajets" },
  bookings: { href: "/bookings", label: "Voir les réservations" },
};

/** Les chiffres clés de la synthèse : le solde de chaque état, puis ses sections. */
export function headlineFigures(data: FinancialStatements) {
  const order: Statement[] = [data.statements.income, data.statements.cashFlow, data.statements.position];
  return order.map((statement) => ({
    statement,
    result: statement.result,
    totals: statement.sections.map((section) => section.total),
  }));
}

/** Toutes les lignes d'un état, dans l'ordre d'affichage : utile pour chercher ou compter. */
export function statementLines(statement: Statement): StatementLine[] {
  return [
    ...statement.sections.flatMap((section) => [...section.lines, section.total]),
    ...(statement.result ? [statement.result] : []),
  ];
}

/** Un état sans aucune opération sur les deux périodes. */
export function isEmptyStatement(statement: Statement) {
  return statementLines(statement).every((line) => !line.current && !line.previous);
}

/** Nom du fichier téléchargé, à défaut de celui proposé par le serveur. */
export function exportFileName(from: string, to: string, format: "xls" | "pdf") {
  return `zwanga-etats-financiers-${from}_${to}.${format}`;
}
