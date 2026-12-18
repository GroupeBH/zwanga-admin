import { baseApi } from '../api/baseApi';

export type FinanceOtpIntent = {
  action: 'direct_payout' | 'driver_payout_retry' | 'referral_withdrawal_retry'
    | 'wallet_adjustment' | 'field_performance_bonus' | 'driver_payout_resolve' | 'driver_payout_close';
  targetId?: string;
  payload: Record<string, unknown>;
};
export const financeOtpApi = baseApi.injectEndpoints({ endpoints: builder => ({
  sendFinanceOtp: builder.mutation<{ maskedPhone: string; expiresInSeconds?: number }, FinanceOtpIntent>({
    query: body => ({ url: '/admin/finance/otp', method: 'POST', body }),
  }),
}) });
export const { useSendFinanceOtpMutation } = financeOtpApi;
