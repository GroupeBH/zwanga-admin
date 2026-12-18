import { baseApi } from "../api/baseApi";
import type {
  Agent,
  Audience,
  Audit,
  Budget,
  Decision,
  Filters,
  Impact,
  Offer,
  Overview,
  Period,
  Promotion,
  Segment,
  TripInterval,
  TripStats,
  Zone,
} from "./marketing";

type Page = { page: number; limit: number };
type TripFilters = Period & { interval?: TripInterval };
type List<T> = { items: T[]; total: number };
type Totals = { accounts: number; passengers: number; drivers: number };
const prefix = "/admin/marketing";
const budget = prefix + "/sms-budget";
const offers = prefix + "/promotions";
const tag = (id: string) => ({ type: "Marketing" as const, id });
const updates = [tag("offers"), tag("audit")];
const marketingApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    marketingOverview: b.query<Overview, Filters>({
      query: (params) => ({ url: prefix + "/overview", params, timeout: 45000 }),
    }),
    marketingTrips: b.query<TripStats, TripFilters>({
      query: (params) => ({ url: prefix + "/trips", params }),
    }),
    marketingTripsExport: b.mutation<Blob, TripFilters & { format: "pdf" | "xls" }>({
      query: (params) => ({
        url: prefix + "/trips/export",
        params,
        timeout: 60000,
        responseHandler: (response) => (response.ok ? response.blob() : response.json()),
      }),
      invalidatesTags: [tag("audit")],
    }),
    marketingZones: b.query<{ items: Zone[] }, Partial<Period>>({
      query: (params) => ({ url: prefix + "/zones", params }),
    }),
    marketingField: b.query<{ items: Agent[] }, Period>({
      query: (params) => ({ url: prefix + "/field-performance", params }),
    }),
    marketingSegments: b.query<{ segments: Segment[] }, void>({
      query: () => prefix + "/segments",
    }),
    marketingAudience: b.query<Totals, Audience>({
      query: (body) => ({ url: prefix + "/audiences/estimate", method: "POST", body }),
    }),
    smsPerformance: b.query<Impact, string>({
      query: (id) => prefix + "/campaigns/sms/" + encodeURIComponent(id) + "/performance",
    }),
    marketingExport: b.mutation<Blob, Filters & { format: "pdf" | "xls" }>({
      query: (params) => ({
        url: prefix + "/reports/export",
        params,
        timeout: 60000,
        responseHandler: (response) => (response.ok ? response.blob() : response.json()),
      }),
      invalidatesTags: [tag("audit")],
    }),
    marketingBudget: b.query<Budget, void>({
      query: () => budget,
      providesTags: [tag("budget")],
    }),
    setMarketingBudget: b.mutation<Budget, Pick<Budget, "revision" | "dailyCredits">>({
      query: (body) => ({ url: budget, method: "PUT", body }),
      invalidatesTags: [tag("budget"), tag("audit")],
    }),
    marketingPromotions: b.query<List<Promotion>, Page>({
      query: (params) => ({ url: offers, params }),
      providesTags: [tag("offers")],
    }),
    proposePromotion: b.mutation<Promotion, Offer & { requestId: string }>({
      query: (body) => ({ url: offers, method: "POST", body }),
      invalidatesTags: updates,
    }),
    reviewPromotion: b.mutation<
      Promotion,
      { id: string; revision: number; decision: Decision; reason: string }
    >({
      query: ({ id, ...body }) => ({
        url: offers + "/" + encodeURIComponent(id) + "/review",
        method: "POST",
        body,
      }),
      invalidatesTags: updates,
    }),
    withdrawPromotion: b.mutation<Promotion, { id: string; revision: number }>({
      query: ({ id, ...body }) => ({
        url: offers + "/" + encodeURIComponent(id) + "/withdraw",
        method: "POST",
        body,
      }),
      invalidatesTags: updates,
    }),
    marketingAudit: b.query<List<Audit>, Page>({
      query: (params) => ({ url: prefix + "/audit", params }),
      providesTags: [tag("audit")],
    }),
  }),
});
export const {
  useMarketingOverviewQuery,
  useMarketingTripsQuery,
  useMarketingTripsExportMutation,
  useMarketingZonesQuery,
  useMarketingFieldQuery,
  useMarketingSegmentsQuery,
  useMarketingAudienceQuery,
  useSmsPerformanceQuery,
  useMarketingExportMutation,
  useMarketingBudgetQuery,
  useSetMarketingBudgetMutation,
  useMarketingPromotionsQuery,
  useProposePromotionMutation,
  useReviewPromotionMutation,
  useWithdrawPromotionMutation,
  useMarketingAuditQuery,
} = marketingApi;
