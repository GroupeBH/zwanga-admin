import { baseApi } from "../api/baseApi";
import { REVIEW_PAGE_SIZE } from "./policy";
import type {
  RefundBacklog,
  RefundDetail,
  RefundHistoryRow,
  RefundPage,
  RefundReview,
  SubmittedRefundCommand,
} from "./types";

const root = "/zwanga-pro/admin";
const api = baseApi
  .enhanceEndpoints({ addTagTypes: ["CreditRefundReviews", "ZwangaPro"] })
  .injectEndpoints({
    endpoints: (b) => ({
      getCreditRefundReviews: b.query<
        RefundPage<RefundReview>,
        string | undefined
      >({
        query: (after) => ({
          url: `${root}/refund-reviews`,
          params: { limit: REVIEW_PAGE_SIZE, after },
          cache: "no-store",
        }),
        providesTags: ["CreditRefundReviews"],
        keepUnusedDataFor: 0,
      }),
      getCreditRefundBacklog: b.query<
        RefundPage<RefundBacklog>,
        string | undefined
      >({
        query: (after) => ({
          url: `${root}/refund-review-backlog`,
          params: { limit: REVIEW_PAGE_SIZE, after },
          cache: "no-store",
        }),
        providesTags: ["CreditRefundReviews"],
        keepUnusedDataFor: 0,
      }),
      getCreditRefundDetail: b.query<RefundDetail, string>({
        query: (id) => ({
          url: `${root}/refund-reviews/${encodeURIComponent(id)}`,
          cache: "no-store",
        }),
        providesTags: ["CreditRefundReviews"],
        keepUnusedDataFor: 0,
      }),
      getCreditRefundHistory: b.query<
        RefundPage<RefundHistoryRow>,
        { id: string; after?: string }
      >({
        query: ({ id, after }) => ({
          url: `${root}/refund-reviews/${encodeURIComponent(id)}/proposals`,
          params: { limit: REVIEW_PAGE_SIZE, after },
          cache: "no-store",
        }),
        providesTags: ["CreditRefundReviews"],
        keepUnusedDataFor: 0,
      }),
      sendCreditRefundCommand: b.mutation<RefundReview, SubmittedRefundCommand>(
        {
          query: (command) => {
            // Explicit fields: never forward client-supplied actor, status or financial snapshot.
            const body = {
              mutationId: command.mutationId,
              reason: command.reason,
            };
            if (command.kind === "open")
              return {
                url: `${root}/contracts/${encodeURIComponent(command.id)}/refund-review`,
                method: "POST",
                body,
              };
            const url = `${root}/refund-reviews/${encodeURIComponent(command.id)}`;
            if (command.kind === "propose")
              return {
                url: `${url}/proposals`,
                method: "POST",
                body: {
                  ...body,
                  expectedRevision: command.expectedRevision,
                  refundMinor: command.refundMinor,
                  debtReliefMinor: command.debtReliefMinor,
                },
              };
            return {
              url: `${url}/decisions`,
              method: "POST",
              body: {
                ...body,
                expectedRevision: command.expectedRevision,
                proposalId: command.proposalId,
                decision: command.decision,
              },
            };
          },
          invalidatesTags: (_result, error) =>
            error ? [] : ["CreditRefundReviews", "ZwangaPro"],
        },
      ),
    }),
  });
export const {
  useGetCreditRefundReviewsQuery,
  useGetCreditRefundBacklogQuery,
  useGetCreditRefundDetailQuery,
  useGetCreditRefundHistoryQuery,
  useSendCreditRefundCommandMutation,
} = api;
