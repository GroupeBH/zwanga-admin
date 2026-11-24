import { baseApi } from "../api/baseApi";
import type {
  AdminSearchResult,
  AnalyticsOverview,
  DateRange,
  PaymentGroupBy,
  PaymentStats,
  PromotionStats,
  RatingStats,
  ReportStats,
} from "./analyticsModel";

/*
 * Agrégations PostgreSQL de zwanga-backend (ADMIN et SUPER_ADMIN), sur toute la base :
 * plus d'échantillon de 500 ou 1 000 lignes côté navigateur. Le serveur limite ces
 * routes à 20 appels par minute : chaque page ne charge que l'onglet affiché.
 */
const STATS_CACHE_SECONDS = 120;

export const analyticsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAnalyticsOverview: builder.query<AnalyticsOverview, DateRange>({
      query: (range) => ({ url: "/admin/analytics/overview", params: { ...range, compare: "previous" } }),
      keepUnusedDataFor: STATS_CACHE_SECONDS,
    }),
    getPaymentStats: builder.query<PaymentStats, DateRange & { groupBy: PaymentGroupBy }>({
      query: (params) => ({ url: "/admin/payments/stats", params }),
      keepUnusedDataFor: STATS_CACHE_SECONDS,
    }),
    getRatingStats: builder.query<RatingStats, DateRange>({
      query: (params) => ({ url: "/admin/ratings/stats", params }),
      keepUnusedDataFor: STATS_CACHE_SECONDS,
    }),
    getPromotionStats: builder.query<PromotionStats, DateRange>({
      query: (params) => ({ url: "/admin/promotions/stats", params }),
      keepUnusedDataFor: STATS_CACHE_SECONDS,
    }),
    getReportStats: builder.query<ReportStats, DateRange>({
      query: (params) => ({ url: "/safety/admin/reports/stats", params }),
      keepUnusedDataFor: STATS_CACHE_SECONDS,
    }),
    /** Téléphones, identifiants de trajet, références de paiement et tickets ; 10 résultats par type. */
    adminSearch: builder.query<AdminSearchResult, string>({
      query: (q) => ({ url: "/admin/search", params: { q } }),
      keepUnusedDataFor: 60,
    }),
  }),
});

export const {
  useGetAnalyticsOverviewQuery,
  useGetPaymentStatsQuery,
  useGetRatingStatsQuery,
  useGetPromotionStatsQuery,
  useGetReportStatsQuery,
  useAdminSearchQuery,
} = analyticsApi;

export * from "./analyticsModel";
