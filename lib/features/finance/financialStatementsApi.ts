import { baseApi } from "../api/baseApi";

/**
 * États financiers de gestion, calculés par le serveur à partir des opérations
 * enregistrées. Contrat décrit dans docs/etats-financiers-backend.md : le serveur
 * fournit les libellés et les définitions pour que l'écran, l'Excel et le PDF
 * affichent exactement les mêmes intitulés.
 */

/** Activité à laquelle une ligne est rattachée, pour le détail par activité. */
export type StatementSegment =
  | "trips"
  | "subscriptions"
  | "tokens"
  | "referral"
  | "promotions"
  | "asset_credit"
  | "pro"
  | "other";

/**
 * Sens d'une hausse : « positive » si elle est favorable à Zwanga (un produit),
 * « negative » si elle est défavorable (une charge, une dette), « neutral » sinon.
 */
export type StatementNature = "positive" | "negative" | "neutral";

/** Page de l'admin où retrouver les opérations d'une ligne. */
export type StatementSource =
  | "payments"
  | "tokens"
  | "subscriptions"
  | "referrals"
  | "credits"
  | "pro"
  | "trips"
  | "bookings";

export interface StatementLine {
  /** Identifiant stable, par exemple « income.trip_commissions ». */
  id: string;
  label: string;
  /** Mode de calcul en une ou deux phrases, en français courant. */
  definition: string;
  /**
   * Montant en CDF, positif dans une section ; un total peut être négatif.
   * null quand le serveur ne sait pas le reconstituer (un solde passé que les
   * données ne permettent pas de recalculer) : un contrôle explique pourquoi.
   */
  current: number | null;
  /** Même calcul sur la période de comparaison ; null sans comparaison ou si non reconstituable. */
  previous: number | null;
  nature: StatementNature;
  segment?: StatementSegment | null;
  /** Nombre d'opérations retenues sur la période. */
  count?: number | null;
  /** Pour une valeur détenue en jetons : la quantité, en plus de sa valeur en CDF. */
  tokens?: { current: number | null; previous: number | null } | null;
  source?: StatementSource | null;
}

export interface StatementSection {
  id: string;
  label: string;
  lines: StatementLine[];
  total: StatementLine;
}

export interface Statement {
  id: "income" | "cashFlow" | "position";
  title: string;
  /** Rappel de ce que l'état mesure, affiché sous le titre. */
  subtitle: string;
  sections: StatementSection[];
  /** Résultat net, flux net… ; null quand un solde global n'aurait pas de sens. */
  result: StatementLine | null;
}

export interface StatementAmount {
  current: number;
  previous: number | null;
}

export interface SegmentRow {
  id: StatementSegment;
  label: string;
  revenue: StatementAmount;
  expenses: StatementAmount;
  result: StatementAmount;
  cashIn: StatementAmount;
  cashOut: StatementAmount;
}

/** Contrôle de qualité des données : ce qui peut rendre un chiffre incomplet. */
export interface StatementCheck {
  code: string;
  severity: "info" | "warning";
  message: string;
  count?: number | null;
  amount?: number | null;
  currency?: string | null;
}

/** Opérations dans une autre devise que le CDF : jamais converties ni additionnées. */
export interface OtherCurrencyTotal {
  currency: string;
  cashIn: number;
  cashOut: number;
  count: number;
}

export interface FinancialStatements {
  period: { from: string; to: string; timezone: string };
  comparison: { from: string; to: string } | null;
  currency: "CDF";
  generatedAt: string;
  /** Valeur d'un jeton en CDF à la fin de la période, pour les soldes en jetons. */
  tokenValueCdf: number;
  statements: {
    income: Statement;
    cashFlow: Statement;
    position: Statement;
  };
  segments: SegmentRow[];
  otherCurrencies: OtherCurrencyTotal[];
  checks: StatementCheck[];
}

export interface FinancialStatementsQuery {
  from: string;
  to: string;
  compareFrom?: string;
  compareTo?: string;
}

/** « xls » : classeur Excel au format SpreadsheetML, comme les autres exports du serveur. */
export type StatementExportFormat = "xls" | "pdf";

export const financialStatementsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getFinancialStatements: builder.query<FinancialStatements, FinancialStatementsQuery>({
      query: (params) => ({ url: "/admin/finance/statements", params, timeout: 60_000 }),
      providesTags: ["Payments", "Wallets"],
    }),
    exportFinancialStatements: builder.mutation<Blob, FinancialStatementsQuery & { format: StatementExportFormat }>({
      query: (params) => ({
        url: "/admin/finance/statements/export",
        params,
        timeout: 120_000,
        responseHandler: (response) => (response.ok ? response.blob() : response.json()),
      }),
    }),
  }),
  overrideExisting: false,
});

export const { useGetFinancialStatementsQuery, useExportFinancialStatementsMutation } = financialStatementsApi;
