import { baseApi } from '../api/baseApi';
import type { ReconcileResult } from './types';
import { PAYMENT_REVIEW_PAGE_SIZE, type PaymentReviewsPage } from './paymentReviews';

export const paymentReviewsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPaymentReviews: builder.query<PaymentReviewsPage, number>({
      query: (page) => ({
        url: '/admin/payments/reviews',
        params: { page, limit: PAYMENT_REVIEW_PAGE_SIZE },
      }),
      // Any reconciliation (also from Transactions) refreshes this queue.
      providesTags: [{ type: 'Payments', id: 'LIST' }],
      keepUnusedDataFor: 0,
    }),
    verifyPaymentReview: builder.mutation<ReconcileResult, { paymentId: string; orderNumber?: string }>({
      query: ({ paymentId, orderNumber }) => ({
        url: `/admin/payments/${encodeURIComponent(paymentId)}/reconcile`,
        method: 'POST',
        body: orderNumber === undefined ? {} : { orderNumber },
      }),
      invalidatesTags: ['Payments', 'Wallets', 'Referrals', 'Users', 'Dashboard', 'Subscriptions', 'Bookings'],
    }),
    resumePaymentReview: builder.mutation<{ paymentId: string; code: 'REVIEW_RESUMED'; message: string }, { paymentId: string; revision: number }>({
      query: ({ paymentId, revision }) => ({
        url: `/admin/payments/${encodeURIComponent(paymentId)}/review/resume`,
        method: 'POST',
        body: { revision },
      }),
      invalidatesTags: [{ type: 'Payments', id: 'LIST' }],
    }),
  }),
});

export const { useGetPaymentReviewsQuery, useVerifyPaymentReviewMutation, useResumePaymentReviewMutation } = paymentReviewsApi;
