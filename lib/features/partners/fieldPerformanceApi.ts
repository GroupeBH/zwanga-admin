import { baseApi } from '../api/baseApi';

export interface FieldRankingEntry { userId: string; name: string; team: string; rank: number | null; registered: number; activeDrivers: number }
/** Le responsable marketing reçoit seulement période, lauréat et date : montant, note et score sont absents. */
export interface FieldMonthlyBonus { id?: string; period: string; userId: string; amountTokens?: string; note?: string; winnerName: string; scoreSnapshot?: number; createdAt: string }
export interface FieldRanking {
  period: string; currentPeriod: string; generatedAt: string; total: number; page: number; hasMore: boolean;
  winner: FieldRankingEntry | null; items: FieldRankingEntry[]; bonus: FieldMonthlyBonus | null;
}
export const fieldPerformanceApi = baseApi.injectEndpoints({
  endpoints: builder => ({
    getFieldRanking: builder.query<FieldRanking, { period?: string; page: number }>({
      query: params => ({ url: '/partners/admin/field/performance', params }),
      providesTags: ['FieldAgents'],
      keepUnusedDataFor: 30,
    }),
    awardFieldBonus: builder.mutation<FieldMonthlyBonus, { period: string; userId: string; amountTokens: number; note: string; otpCode: string }>({
      query: body => ({ url: '/partners/admin/field/performance/bonus', method: 'POST', body }),
      invalidatesTags: ['FieldAgents'],
    }),
  }),
});
export const { useGetFieldRankingQuery, useAwardFieldBonusMutation } = fieldPerformanceApi;
