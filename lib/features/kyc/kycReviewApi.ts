import { baseApi } from "../api/baseApi";

export interface ReviewWarning {
  code: string | null;
  severity: string | null;
  message: string | null;
}
export interface ReviewOperation {
  id: string;
  approved: boolean;
  state: "pending" | "processing" | "synced" | "blocked" | "cancelled";
  errorCode: string | null;
  reason?: string;
  createdAt?: string;
}
export interface DiditReview {
  kycId: string;
  userId: string;
  localStatus: string;
  fresh: boolean;
  canDecide: boolean;
  reviewVersion: string | null;
  account: { firstName: string; lastName: string };
  fetchedAt?: string;
  summary: null | {
    status: string | null;
    sessionId: string;
    documents: (Record<string, unknown> & {
      warnings: ReviewWarning[];
      duplicateCount: number;
    })[];
    checks: {
      feature: string;
      nodeId: string | null;
      status: string | null;
      score: number | null;
      warnings: ReviewWarning[];
    }[];
    warnings: ReviewWarning[];
    reviews: {
      status: string | null;
      comment: string | null;
      createdAt: string | null;
    }[];
  };
  files: { kind: string; index: number }[];
  archive: null | {
    id: string;
    state: string;
    capturedAt?: string;
    unavailable?: boolean;
    missing?: string[];
    files: { kind: string; index: number }[];
    attachments?: { kind: string }[];
  };
  history: ReviewOperation[];
}
export interface ReviewResult {
  id: string;
  userId: string;
  status: string;
  synchronization: ReviewOperation;
}
export interface ReviewInput {
  kycId: string;
  operationId: string;
  reviewVersion: string;
  approved: boolean;
  reason: string;
}

export const kycReviewApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDiditReview: builder.query<DiditReview, string>({
      query: (id) => ({
        url: `/admin/kyc/${id}/review`,
        cache: "no-store",
        timeout: 60000,
      }),
      keepUnusedDataFor: 0,
      providesTags: (_result, _error, id) => [{ type: "KYC", id }],
    }),
    decideDiditReview: builder.mutation<ReviewResult, ReviewInput>({
      query: ({ kycId, ...body }) => ({
        url: `/admin/kyc/${kycId}/verify`,
        method: "PUT",
        body,
        timeout: 120000,
      }),
      invalidatesTags: (result, _error, { kycId }) => [
        { type: "KYC", id: kycId },
        { type: "KYC", id: "LIST" },
        { type: "Users", id: "LIST" },
        "Dashboard",
        ...(result ? [{ type: "Users" as const, id: result.userId }] : []),
      ],
    }),
    retryDiditReview: builder.mutation<
      ReviewResult,
      { kycId: string; operationId: string }
    >({
      query: ({ kycId, operationId }) => ({
        url: `/admin/kyc/${kycId}/review/decisions/${operationId}/retry`,
        method: "POST",
        timeout: 120000,
      }),
      invalidatesTags: (result, _error, { kycId }) => [
        { type: "KYC", id: kycId },
        { type: "KYC", id: "LIST" },
        { type: "Users", id: "LIST" },
        "Dashboard",
        ...(result ? [{ type: "Users" as const, id: result.userId }] : []),
      ],
    }),
    readDiditReviewFile: builder.mutation<
      Blob,
      { kycId: string; archiveId?: string; index?: number; pdf?: boolean }
    >({
      query: ({ kycId, archiveId, index = 0, pdf }) => ({
        url: archiveId
          ? `/admin/kyc/${kycId}/evidence/${archiveId}/${pdf ? "attachments/report" : `files/${index}`}`
          : `/admin/kyc/${kycId}/review/files/${index}`,
        cache: "no-store",
        timeout: 60000,
        responseHandler: (response) =>
          response.ok ? response.blob() : response.json(),
      }),
    }),
  }),
});
export const {
  useGetDiditReviewQuery,
  useDecideDiditReviewMutation,
  useRetryDiditReviewMutation,
  useReadDiditReviewFileMutation,
} = kycReviewApi;
