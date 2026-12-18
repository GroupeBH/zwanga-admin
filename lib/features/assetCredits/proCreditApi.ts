import { baseApi } from "../api/baseApi";

export interface ProPage<T> {
  items: T[];
  nextCursor: string | null;
}
export interface ProContract {
  id: string;
  label: string;
  status: string;
  principalMinor: string;
  paidMinor: string;
  deliveryState: string;
}
export interface ProApplication {
  id: string;
  driverId: string;
  status: string;
  notes: string;
  createdAt: string;
}
export interface ProProduct {
  id: string;
  name: string;
  kind: string;
  priceMinor: string;
  feeMinor: string;
  enabled: boolean;
  availableStock: number;
}
export interface ProOverview {
  totals: {
    creditorId: string;
    status: string;
    count: number;
    principalMinor: string;
    paidMinor: string;
    remainingMinor: string;
  }[];
  queue: { pending: number; oldestSeconds: number; retrying: number };
  reconciliation: { mismatches: { id: string }[]; limit: number };
  overdue: { id: string; driverId: string; overdueDays: number }[];
}
export interface ProDetail extends ProContract {
  discountMinor?: string;
  creditedMinor?: string;
  remainingMinor: string;
  depositMinor: string;
  depositPaidMinor: string;
  termsHash: string;
  mandateUntil: string | null;
  mandateRevokedAt: string | null;
  snapshot: {
    purchase?: {
      mode: "cash" | "credit";
      totalMinor: string;
      beforeDeliveryMinor: string;
      installments: number;
      period: "week" | "month";
    };
    product: {
      id: string;
      kind: string;
      name: string;
      creditorId: string;
      priceMinor: string;
      feeMinor: string;
    };
    policy: {
      version: string;
      terms: string;
      rules?: { maxInstallments: number; minDepositBps?: number; netIncomeBps?: number };
    };
  };
  installments: {
    ordinal: number;
    dueAt: string;
    amountMinor: string;
    remainingMinor: string;
    overdueDays: number;
  }[];
  /** Vrai quand l'échéancier doit être revu (remboursements annulés après correction). */
  scheduleReviewRequired?: boolean;
  /** 20 dernières propositions de rééchelonnement, la plus récente d'abord. */
  rescheduleProposals?: ProRescheduleProposal[];
}
export interface ProRescheduleProposal {
  id: string;
  expectedRemainingMinor: string;
  installments: number;
  period: "week" | "month";
  reason: string;
  consentedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
  schedule: { ordinal: number; dueAt: string; amountMinor: string }[];
}
/** Seules transitions de remise ouvertes aux agents : le serveur refuse les autres. */
export type ProExecutionStatus = "processing" | "rejected" | "returned";
export interface ProApplicationDetail extends ProApplication {
  proApplication: {
    snapshot: ProDetail["snapshot"];
    evaluation: { eligible: boolean; reasons: string[] };
    evidence: { code: string; attachmentId: string }[];
  };
}
export interface ProReceipt {
  id: string;
  amountMinor: string;
  currency: string;
  createdAt: string;
  purpose: string;
  status: string;
}
const api = baseApi
  .enhanceEndpoints({ addTagTypes: ["ZwangaPro"] })
  .injectEndpoints({
    endpoints: (b) => ({
      getProAccess: b.query<
        { overview: boolean; review: boolean; activate: boolean; refundRead?: boolean; refundWrite?: boolean },
        void
      >({ query: () => "/zwanga-pro/admin/access", keepUnusedDataFor: 0 }),
      getProOverview: b.query<ProOverview, void>({
        query: () => "/zwanga-pro/admin/overview",
        providesTags: ["ZwangaPro"],
        keepUnusedDataFor: 0,
      }),
      getProContracts: b.query<ProPage<ProContract>, string | undefined>({
        query: (after) => ({
          url: "/zwanga-pro/admin/contracts",
          params: { limit: 25, after },
        }),
        providesTags: ["ZwangaPro"],
        keepUnusedDataFor: 0,
      }),
      getProApplications: b.query<ProPage<ProApplication>, string | undefined>({
        query: (after) => ({
          url: "/zwanga-pro/admin/applications",
          params: { limit: 25, after },
        }),
        providesTags: ["ZwangaPro"],
        keepUnusedDataFor: 0,
      }),
      getProProducts: b.query<ProPage<ProProduct>, string | undefined>({
        query: (after) => ({
          url: "/zwanga-pro/admin/catalogue",
          params: { limit: 25, after },
        }),
        providesTags: ["ZwangaPro"],
      }),
      getProContract: b.query<ProDetail, string>({
        query: (id) => `/zwanga-pro/admin/contracts/${encodeURIComponent(id)}`,
        providesTags: ["ZwangaPro"],
        keepUnusedDataFor: 0,
      }),
      getProApplication: b.query<ProApplicationDetail, string>({
        query: (id) =>
          `/zwanga-pro/admin/applications/${encodeURIComponent(id)}`,
        providesTags: ["ZwangaPro"],
        keepUnusedDataFor: 0,
      }),
      getProReceipts: b.query<
        ProPage<ProReceipt>,
        { id: string; after?: string }
      >({
        query: ({ id, after }) => ({
          url: `/zwanga-pro/admin/contracts/${encodeURIComponent(id)}/receipts`,
          params: { limit: 25, after },
        }),
        providesTags: ["ZwangaPro"],
        keepUnusedDataFor: 0,
      }),
      reviewProApplication: b.mutation<
        { id: string },
        { id: string; mutationId: string; approve: boolean; reason: string }
      >({
        query: ({ id, ...body }) => ({
          url: `/zwanga-pro/admin/applications/${encodeURIComponent(id)}/review`,
          method: "POST",
          body,
        }),
        invalidatesTags: ["ZwangaPro"],
      }),
      activateProContract: b.mutation<
        { id: string },
        { id: string; mutationId: string }
      >({
        query: ({ id, ...body }) => ({
          url: `/zwanga-pro/admin/contracts/${encodeURIComponent(id)}/activate`,
          method: "POST",
          body,
        }),
        invalidatesTags: ["ZwangaPro"],
      }),
      // Rééchelonnement en deux temps : l'agent propose, la personne accepte dans
      // l'application, puis un second agent habilité approuve.
      proposeProReschedule: b.mutation<
        { id: string },
        { id: string; mutationId: string; installments: number; period: "week" | "month"; reason: string }
      >({
        query: ({ id, ...body }) => ({
          url: `/zwanga-pro/admin/contracts/${encodeURIComponent(id)}/reschedules`,
          method: "POST",
          body,
        }),
        invalidatesTags: ["ZwangaPro"],
      }),
      approveProReschedule: b.mutation<
        { id: string; approved: boolean },
        { rescheduleId: string; mutationId: string }
      >({
        query: ({ rescheduleId, mutationId }) => ({
          url: `/zwanga-pro/admin/reschedules/${encodeURIComponent(rescheduleId)}/approve`,
          method: "POST",
          body: { mutationId },
        }),
        invalidatesTags: ["ZwangaPro"],
      }),
      // « returned » constate la restitution du bien : les prélèvements automatiques
      // s'arrêtent, la dette reste due.
      updateProExecution: b.mutation<
        { id: string; deliveryState: ProExecutionStatus; financialReviewRequired: boolean },
        { id: string; mutationId: string; status: ProExecutionStatus; reason: string }
      >({
        query: ({ id, ...body }) => ({
          url: `/zwanga-pro/admin/contracts/${encodeURIComponent(id)}/execution`,
          method: "PATCH",
          body,
        }),
        invalidatesTags: ["ZwangaPro"],
      }),
    }),
  });
export const {
  useGetProAccessQuery,
  useGetProOverviewQuery,
  useGetProContractsQuery,
  useGetProApplicationsQuery,
  useGetProProductsQuery,
  useGetProContractQuery,
  useGetProApplicationQuery,
  useGetProReceiptsQuery,
  useReviewProApplicationMutation,
  useActivateProContractMutation,
  useProposeProRescheduleMutation,
  useApproveProRescheduleMutation,
  useUpdateProExecutionMutation,
} = api;
