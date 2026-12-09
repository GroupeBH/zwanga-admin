import { baseApi } from "../api/baseApi";

export type FieldOrganization = { id: string; displayName: string; status: string; partnerTypes: { type: string; status: string }[]; createdAt?: string };
export type FieldCoverage = { latitude: number; longitude: number; radiusMeters: 5000 };
export type FieldAgent = { userId: string; name: string; phone: string | null; role: string; target: number | null; zones?: string[]; coverage?: FieldCoverage | null };
/** Derniere version d'un rapport ; revisionCount et modifiedAt viennent du serveur avec l'historique des modifications. */
export type FieldDailyReport = { id: string; agentId: string; agentName?: string | null; reportDate: string; contactsCount: number; zone: string | null; summary: string; obstacles: string | null; updatedAt: string; createdAt?: string; modifiedAt?: string | null; revisionCount?: number };
export type FieldReportsQuery = { organizationId: string; search?: string; createdFrom?: string; createdTo?: string; filter?: "all" | "modified"; page?: number; limit?: number };
export type FieldReportVersion = { revision: number; contactsCount: number; zone: string | null; summary: string; obstacles: string | null; createdAt: string };
export type FieldReportRevisions = { report: FieldDailyReport; items: FieldReportVersion[] };
export type FieldTeam = {
  organization: { id: string; displayName: string; status: string };
  myRole: string;
  members: { userId: string; name: string; role: string; zones: string[] }[];
  performance: { period: string; agents: number; contacted: number; registered: number; kycApproved: number; readyToDrive: number; firstTrips: number; targetGoal: number | null; targetsDefined: number };
};
export type PartnerOrganization = FieldOrganization & { legalType: string; legalName: string | null };
/** Compte rattache a un espace : utilisateur existant (profil et PIN inchanges) ou nouveau compte. */
export type AccountChoice =
  | { accountMode: "existing"; userId: string }
  | { accountMode: "new"; phone: string; firstName: string; lastName: string; initialPin: string };
export type CreateFieldAgentPayload = { organizationId: string; role: "FIELD_AGENT" | "FIELD_SUPERVISOR" } & AccountChoice;
export type CompanyActivity = "FLEET_OWNER" | "AFFILIATE";
export type CompanyManagerRole = "ORG_ADMIN" | "ORG_MANAGER";
export type CreateCompanyPayload = { displayName: string; legalName?: string; partnerTypes: CompanyActivity[] };
export type AddCompanyManagerPayload = { organizationId: string; role: CompanyManagerRole } & AccountChoice;

export const fieldAgentsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getFieldOrganizations: builder.query<{ items: PartnerOrganization[] }, void>({
      query: () => "/partners/admin/organizations?scope=FIELD",
      providesTags: ["FieldAgents"],
    }),
    getPartnerOrganizations: builder.query<{ items: PartnerOrganization[]; total: number }, void>({
      query: () => "/partners/admin/organizations?scope=PARTNER",
      providesTags: ["FieldAgents"],
    }),
    getCompanyOrganizations: builder.query<{ items: PartnerOrganization[]; total: number }, void>({
      query: () => "/partners/admin/organizations?scope=COMPANY",
      providesTags: ["FieldAgents"],
    }),
    getPartnerOrganizationMembers: builder.query<{ items: FieldAgent[] }, string>({
      query: (organizationId) => `/partners/admin/organizations/${encodeURIComponent(organizationId)}/members`,
      providesTags: ["FieldAgents"],
    }),
    activatePartnerOrganization: builder.mutation<{ id: string; status: string; partnerTypes: { type: string; status: string }[] }, string>({
      query: (organizationId) => ({ url: `/partners/admin/organizations/${encodeURIComponent(organizationId)}/activate`, method: "POST" }),
      invalidatesTags: ["FieldAgents"],
    }),
    // Entreprises creees par Zwanga : routes B6 a B8 de zwanga-partner/docs/integration-zwanga-backend.md.
    createCompanyOrganization: builder.mutation<PartnerOrganization, CreateCompanyPayload>({
      query: (body) => ({ url: "/partners/admin/organizations", method: "POST", body }),
      invalidatesTags: ["FieldAgents"],
    }),
    addCompanyManager: builder.mutation<FieldAgent, AddCompanyManagerPayload>({
      query: ({ organizationId, ...body }) => ({ url: `/partners/admin/organizations/${encodeURIComponent(organizationId)}/managers`, method: "POST", body }),
      invalidatesTags: ["FieldAgents", { type: "Users", id: "LIST" }],
    }),
    removeCompanyManager: builder.mutation<{ ok: boolean }, { organizationId: string; userId: string }>({
      query: ({ organizationId, userId }) => ({ url: `/partners/admin/organizations/${encodeURIComponent(organizationId)}/managers/${encodeURIComponent(userId)}`, method: "DELETE" }),
      invalidatesTags: ["FieldAgents"],
    }),
    getFieldMembers: builder.query<{ items: FieldAgent[] }, { organizationId: string; period: string }>({
      query: ({ organizationId, period }) => `/partners/admin/organizations/${organizationId}/members?period=${encodeURIComponent(period)}`,
      providesTags: ["FieldAgents"],
    }),
    getAdminFieldReports: builder.query<{ items: FieldDailyReport[]; total: number; page: number; limit: number }, string | FieldReportsQuery>({
      query: (args) => {
        if (typeof args === "string") return `/partners/admin/organizations/${encodeURIComponent(args)}/field/reports`;
        const { organizationId, search, createdFrom, createdTo, ...params } = args;
        return { url: `/partners/admin/organizations/${encodeURIComponent(organizationId)}/field/reports`,
          params: { ...params, search: search?.trim() || undefined, createdFrom: createdFrom || undefined, createdTo: createdTo || undefined } };
      },
      providesTags: ["FieldAgents"],
    }),
    downloadFieldReportPdf: builder.mutation<Blob, { organizationId: string; reportId: string }>({
      query: ({ organizationId, reportId }) => ({
        url: `/partners/admin/organizations/${encodeURIComponent(organizationId)}/field/reports/${encodeURIComponent(reportId)}/pdf`,
        responseHandler: async (response) => {
          if (!response.ok) {
            const error = await response.json().catch(() => null);
            throw new Error(typeof error?.message === "string" ? error.message : "Téléchargement du rapport impossible.");
          }
          if (!response.headers.get("content-type")?.includes("application/pdf")) throw new Error("Le serveur n’a pas renvoyé un PDF.");
          return response.blob();
        },
      }),
    }),
    // Toutes les versions d'un rapport, de la plus recente a la plus ancienne (admins Zwanga seulement).
    // `versions` ne part pas dans l'URL : il change quand l'agent modifie le rapport, ce qui recharge l'historique.
    getAdminFieldReportRevisions: builder.query<FieldReportRevisions, { organizationId: string; reportId: string; versions: number }>({
      query: ({ organizationId, reportId }) => `/partners/admin/organizations/${encodeURIComponent(organizationId)}/field/reports/${encodeURIComponent(reportId)}/revisions`,
      providesTags: ["FieldAgents"],
    }),
    getAdminFieldTeam: builder.query<FieldTeam, string>({
      query: (organizationId) => `/partners/admin/organizations/${encodeURIComponent(organizationId)}/field/team`,
      providesTags: ["FieldAgents"],
    }),
    setFieldZones: builder.mutation<{ agentId: string; zones: string[]; coverage: FieldCoverage | null }, { organizationId: string; agentId: string; zones: string[]; coverage: Omit<FieldCoverage, "radiusMeters"> | null }>({
      query: ({ organizationId, agentId, zones, coverage }) => ({ url: `/partners/admin/organizations/${encodeURIComponent(organizationId)}/field/agents/${encodeURIComponent(agentId)}/zones`, method: "PUT", body: { zones, coverage } }),
      invalidatesTags: ["FieldAgents"],
    }),
    createFieldOrganization: builder.mutation<FieldOrganization, { displayName: string }>({
      query: (body) => ({ url: "/partners/admin/field/organizations", method: "POST", body }),
      invalidatesTags: ["FieldAgents"],
    }),
    createFieldAgent: builder.mutation<FieldAgent, CreateFieldAgentPayload>({
      query: ({ organizationId, ...body }) => ({ url: `/partners/admin/organizations/${organizationId}/field/agents`, method: "POST", body }),
      invalidatesTags: ["FieldAgents", { type: "Users", id: "LIST" }],
    }),
    removeFieldAgent: builder.mutation<{ ok: boolean }, { organizationId: string; userId: string }>({
      query: ({ organizationId, userId }) => ({ url: `/partners/admin/organizations/${organizationId}/field/agents/${userId}`, method: "DELETE" }),
      invalidatesTags: ["FieldAgents"],
    }),
    setFieldTarget: builder.mutation<unknown, { organizationId: string; agentId: string; period: string; goal: number }>({
      query: ({ organizationId, agentId, period, goal }) => ({ url: `/partners/admin/organizations/${organizationId}/field/targets/${agentId}`, method: "PUT", body: { period, goal } }),
      invalidatesTags: ["FieldAgents"],
    }),
  }),
});

export const { useGetFieldOrganizationsQuery, useGetPartnerOrganizationsQuery, useGetCompanyOrganizationsQuery, useGetPartnerOrganizationMembersQuery, useActivatePartnerOrganizationMutation, useCreateCompanyOrganizationMutation, useAddCompanyManagerMutation, useRemoveCompanyManagerMutation, useGetFieldMembersQuery, useLazyGetFieldMembersQuery, useGetAdminFieldReportsQuery, useDownloadFieldReportPdfMutation, useGetAdminFieldReportRevisionsQuery, useGetAdminFieldTeamQuery, useSetFieldZonesMutation, useCreateFieldOrganizationMutation, useCreateFieldAgentMutation, useRemoveFieldAgentMutation, useSetFieldTargetMutation } = fieldAgentsApi;
