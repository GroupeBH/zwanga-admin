import { baseApi } from "../api/baseApi";
import type { CaseRow, Offering, ServiceCase } from "./types";
import type { DocumentPackCatalogue, DocumentPackConfig } from './documentPacks';
type CaseFilters = {
  cursor?: string;
  status?: string;
  search?: string;
  documentCode?: string;
  from?: string;
  toExclusive?: string;
};
type CasesPage = { items: CaseRow[]; nextCursor: string | null };
const casesPage = (params: CaseFilters) => ({ url: "/pro-services/admin/cases", params });
export const proServicesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    documentPacks: builder.query<DocumentPackCatalogue, void>({
      query: () => '/pro-services/admin/document-packs',
      providesTags: ['ProServices'],
    }),
    configureDocumentPacks: builder.mutation<DocumentPackCatalogue, { expectedVersion: number; config: DocumentPackConfig }>({
      query: body => ({ url: '/pro-services/admin/document-packs', method: 'PUT', body, timeout: 15000 }),
      invalidatesTags: ['ProServices'],
    }),
    previewDocumentPacks: builder.mutation<DocumentPackCatalogue, { expectedVersion: number; config: DocumentPackConfig }>({
      query: body => ({ url: '/pro-services/admin/document-packs/preview', method: 'POST', body, timeout: 15000 }),
    }),
    proCatalogue: builder.query<Offering[], void>({
      query: () => "/pro-services/admin/catalogue",
      providesTags: ["ProServices"],
    }),
    proCases: builder.query<CasesPage, CaseFilters>({
      query: casesPage,
      providesTags: ["ProServices"],
    }),
    // Lecture ponctuelle sans conserver toutes les pages dans le cache de la liste.
    exportCasesPage: builder.mutation<CasesPage, CaseFilters>({ query: casesPage }),
    proCase: builder.query<ServiceCase, string>({
      forceRefetch: () => true,
      keepUnusedDataFor: 0,
      query: (id) => `/pro-services/admin/cases/${encodeURIComponent(id)}`,
      providesTags: ["ProServices"],
    }),
    proCaseAction: builder.mutation<
      unknown,
      {
        id: string;
        action: "quote" | "status" | "owner" | "ledger" | "verify-signatures" | "appointment" | `documents/${string}`;
        body: unknown;
      }
    >({
      query: ({ id, action, body }) => ({
        url: `/pro-services/admin/cases/${encodeURIComponent(id)}/${action}`,
        method: action === "status" ? "PUT" : "POST",
        body,
        timeout: 15000,
      }),
      invalidatesTags: ["ProServices"],
    }),
    publishDocumentIntake: builder.mutation<{ version: string }, unknown>({
      query: body => ({ url: '/pro-services/admin/document-intake', method: 'PUT', body, timeout: 15000 }),
      invalidatesTags: ['ProServices'],
    }),
    documentAttachment: builder.mutation<{ url: string }, { id: string; index: number; digest: string }>({
      query: ({ id, index, digest }) => ({ url: `/pro-services/admin/cases/${encodeURIComponent(id)}/attachments/${index}`, method: 'POST', body: { digest } }),
    }),
    configureProService: builder.mutation<
      unknown,
      { code: string; body: unknown }
    >({
      query: ({ code, body }) => ({
        url: `/pro-services/admin/catalogue/${encodeURIComponent(code)}`,
        method: "PUT",
        body,
        timeout: 15000,
      }),
      invalidatesTags: ["ProServices"],
    }),
  }),
});
export const {
  useDocumentPacksQuery,
  useConfigureDocumentPacksMutation,
  usePreviewDocumentPacksMutation,
  useProCatalogueQuery,
  useProCasesQuery, useExportCasesPageMutation,
  useProCaseQuery,
  useProCaseActionMutation,
  useConfigureProServiceMutation,
  usePublishDocumentIntakeMutation, useDocumentAttachmentMutation,
} = proServicesApi;
