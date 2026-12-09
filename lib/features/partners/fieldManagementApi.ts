import { baseApi } from '../api/baseApi';

export type AgentCard = {
  firstName: string; lastName: string; photoUrl: string | null; organization: string; role: string;
  valid: boolean; issuanceStatus: 'DRAFT' | 'ACTIVE' | 'REVOKED'; identityStatus?: string;
  organizationActive: boolean; accountActive: boolean; updatedAt: string | null;
};
export type FieldRequest = {
  organizationId: string; organizationName: string; reviewerName: string | null;
  id: string; agentId: string; agentName: string; kind: 'CARD_CHANGE' | 'REFERRAL_CLAIM';
  targetUserId: string | null; targetFirstName: string | null; targetLastName: string | null;
  message: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; createdAt: string;
  reviewNote: string | null; reviewedAt: string | null;
};
const fieldManagementApi = baseApi.injectEndpoints({
  endpoints: builder => ({
    getDriverCard: builder.query<AgentCard, string>({
      query: userId => `/admin/users/${userId}/professional-card`,
      providesTags: (_r, _e, id) => [{ type: 'FieldAgents', id: `driver-card:${id}` }],
    }),
    saveDriverCard: builder.mutation<AgentCard, { userId: string; body: FormData }>({
      query: ({ userId, body }) => ({ url: `/admin/users/${userId}/professional-card`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { userId }) => [{ type: 'FieldAgents', id: `driver-card:${userId}` }],
    }),
    getAgentCard: builder.query<AgentCard, { organizationId: string; agentId: string }>({
      query: ({ organizationId, agentId }) => `/partners/admin/organizations/${organizationId}/field/agents/${agentId}/card`,
      providesTags: (_r, _e, { organizationId, agentId }) => [{ type: 'FieldAgents', id: `card:${organizationId}:${agentId}` }],
    }),
    saveAgentCard: builder.mutation<AgentCard, { organizationId: string; agentId: string; body: FormData }>({
      query: ({ organizationId, agentId, body }) => ({ url: `/partners/admin/organizations/${organizationId}/field/agents/${agentId}/card`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { organizationId, agentId }) => [{ type: 'FieldAgents', id: `card:${organizationId}:${agentId}` }],
    }),
    getFieldRequests: builder.query<{ items: FieldRequest[]; hasMore: boolean; page: number; total?: number; pendingCount?: number }, { organizationId?: string; status?: string; kind?: string; page: number; requestId?: string; search?: string }>({
      query: ({ organizationId, ...params }) => ({ url: organizationId ? `/partners/admin/organizations/${organizationId}/field/requests` : "/partners/admin/field/requests", params }),
      providesTags: ['FieldAgents'],
    }),
    reviewFieldRequest: builder.mutation<FieldRequest, { organizationId: string; requestId: string; status: 'APPROVED' | 'REJECTED'; note: string }>({
      query: ({ organizationId, requestId, ...body }) => ({ url: `/partners/admin/organizations/${organizationId}/field/requests/${requestId}`, method: 'PUT', body }),
      invalidatesTags: ['FieldAgents', 'Referrals'],
    }),
  }),
});
export const { useGetAgentCardQuery, useSaveAgentCardMutation, useGetDriverCardQuery, useSaveDriverCardMutation, useGetFieldRequestsQuery, useReviewFieldRequestMutation } = fieldManagementApi;
