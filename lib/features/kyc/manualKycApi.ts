import { baseApi } from '../api/baseApi';

export interface ManualField { key: string; label: string; type: 'text' | 'date' | 'number' | 'boolean' | 'email'; maxLength: number }
export interface ManualDossier {
  kycId: string | null; archiveId: string | null; revision: number;
  fields: Record<string, string>; note: string; recordedBy: string | null; recordedAt: string | null;
  files: { kind: string; nodeId: string | null; index: number; mimeType: string; size: number }[];
}
export const manualKycApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getManualKycSchema: builder.query<{ groups: { id: string; title: string; fields: ManualField[] }[] }, void>({
      query: () => '/admin/manual-kyc/schema',
    }),
    getManualKyc: builder.query<ManualDossier, string>({
      query: (id) => `/admin/users/${id}/manual-kyc`,
      keepUnusedDataFor: 0,
      providesTags: (_result, _error, id) => [{ type: 'KYC', id: `manual-${id}` }],
    }),
    saveManualKyc: builder.mutation<{ kycId: string; archiveId: string; revision: number }, { userId: string; body: FormData }>({
      query: ({ userId, body }) => ({ url: `/admin/users/${userId}/manual-kyc`, method: 'POST', body, timeout: 120_000 }),
      invalidatesTags: (_result, error, { userId }) => error ? [] : [
        { type: 'KYC', id: `manual-${userId}` }, { type: 'KYC', id: 'LIST' }, { type: 'Users', id: userId }, 'Dashboard',
      ],
    }),
    downloadManualKycFile: builder.mutation<Blob, { kycId: string; archiveId: string; index: number }>({
      query: ({ kycId, archiveId, index }) => ({ url: `/admin/kyc/${kycId}/evidence/${archiveId}/files/${index}`,
        responseHandler: async (response) => response.ok ? response.blob() : response.json(), timeout: 60_000 }),
    }),
  }),
});
export const { useGetManualKycSchemaQuery, useGetManualKycQuery, useSaveManualKycMutation, useDownloadManualKycFileMutation } = manualKycApi;
