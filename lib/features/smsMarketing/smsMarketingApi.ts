import type { Target } from "../marketing/marketing";
import { baseApi } from "../api/baseApi";
import type { SmsPlaceholder } from "./smsText";

/**
 * SMS marketing envoyés par Mobishastra, le fournisseur des OTP. Contrat décrit
 * dans docs/sms-marketing-backend.md : le serveur reste juge de l'audience, des
 * désinscriptions, des plafonds et du coût ; l'admin prépare et explique.
 */

export const SMS_PERMISSIONS = {
  read: "sms.read",
  write: "sms.write",
  send: "sms.send",
  optOuts: "sms.optouts.manage",
} as const;

export interface SmsServiceStatus {
  /** Module activé sur le serveur (SMS_MARKETING_ENABLED). */
  enabled: boolean;
  provider: "mobishastra";
  /** Identifiants du fournisseur présents et proxy de sortie disponible. */
  configured: boolean;
  senderId: string | null;
  /** Crédit restant chez Mobishastra, quand l'API le donne. */
  credits: { balance: number | null; checkedAt: string | null };
  /** Plage horaire d'envoi à Kinshasa : hors plage, l'envoi attend l'ouverture suivante. */
  sendingWindow: { start: string; end: string; timezone: string };
  /** Pas plus d'un SMS marketing par personne sur ce nombre de jours. */
  frequencyCapDays: number;
  maxRecipientsPerCampaign: number;
  /** SMS au plus par personne : 1 tant que Mobishastra n'a pas confirmé les messages longs. */
  maxSegments?: number;
  /** Mention ajoutée à chaque SMS, lien de désinscription compris. */
  optOut: { suffixExample: string; suffixLength: number };
  placeholders: SmsPlaceholder[];
  permissions: string[];
  /** Numéro du compte connecté, masqué, qui reçoit les SMS de test. */
  testPhone: string | null;
}

export type SmsRole = "passenger" | "driver";
export type SmsTripsFilter = "any" | "none" | "atLeastOne";
export type SmsProFilter = "any" | "active" | "none";
export type SmsKycFilter = "any" | "approved" | "pending";

export interface SmsAudience extends Target {
  controlPercent?: number;
  experimentId?: string;
  /** Vide : passagers et conducteurs. Les comptes d'équipe ne sont jamais ciblés. */
  roles: SmsRole[];
  /** N'écrire qu'aux numéros confirmés par OTP (par défaut). */
  phoneVerifiedOnly: boolean;
  /** Connecté au moins une fois dans les N derniers jours. */
  activeWithinDays?: number | null;
  /** Aucune connexion depuis N jours (relance des inactifs). */
  inactiveForDays?: number | null;
  signedUpFrom?: string | null;
  signedUpTo?: string | null;
  trips: SmsTripsFilter;
  /** Conducteurs seulement. */
  proSubscription: SmsProFilter;
  kyc: SmsKycFilter;
  /** Liste nominative (numéros de comptes Zwanga existants) ; remplace les filtres. */
  phones?: string[] | null;
}

export interface SmsAudienceEstimate {
  controlRecipients?: number;
  recipients: number;
  /** Personnes écartées et pourquoi : rien n'est envoyé à ces numéros. */
  excluded: {
    optedOut: number;
    noPhone: number;
    invalidPhone: number;
    unverifiedPhone: number;
    frequencyCap: number;
    inactiveAccount: number;
    duplicates: number;
    /** Numéros de la liste nominative qui ne correspondent à aucun compte. */
    unknownPhones: number;
  };
  /** Total de SMS facturés, avec les vrais prénoms. */
  segments: number;
  credits: number;
  computedAt: string;
}

export type SmsCampaignStatus = "draft" | "scheduled" | "sending" | "paused" | "completed" | "cancelled" | "failed";

export interface SmsCampaignStats {
  recipients: number;
  queued: number;
  /** Acceptés par Mobishastra. */
  sent: number;
  /** Accusés de réception de l'opérateur, quand le fournisseur les transmet. */
  delivered: number;
  failed: number;
  /** Destinataires désinscrits avant leur tour : jamais envoyés. */
  skipped: number;
  /** Désinscriptions par le lien de cette campagne. */
  optOuts: number;
  segments: number;
  credits: number;
}

export interface SmsCampaign {
  id: string;
  /** Incrémentée à chaque modification : le test et l'envoi la confirment. */
  revision: number;
  name: string;
  message: string;
  audience: SmsAudience;
  status: SmsCampaignStatus;
  kind?: "field" | "admin";
  pauseReason?: string | null;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string } | null;
  launchedBy: { id: string; name: string } | null;
  /** Dernier test réussi ; l'envoi exige un test de la révision courante. */
  test: { sentAt: string; revision: number } | null;
  estimate: SmsAudienceEstimate | null;
  stats: SmsCampaignStats | null;
  failures: { code: string; count: number }[];
}

export interface SmsRecipient {
  id: string;
  /** Masqué par le serveur : +243 81••••567. */
  phone: string;
  name: string;
  status: "queued" | "sent" | "delivered" | "failed" | "skipped";
  segments: number;
  errorCode: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
}

export interface SmsOptOut {
  id: string;
  phone: string;
  name: string | null;
  source: "link" | "team" | "support";
  reason: string | null;
  campaignName: string | null;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface SmsCampaignDraft {
  name: string;
  message: string;
  audience: SmsAudience;
}

const prefix = "/admin/sms-marketing";
const campaignPath = (id: string) => `${prefix}/campaigns/${encodeURIComponent(id)}`;

export const smsMarketingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getSmsStatus: builder.query<SmsServiceStatus, void>({
      query: () => `${prefix}/status`,
      providesTags: ["SmsMarketing"],
    }),
    estimateSmsAudience: builder.mutation<SmsAudienceEstimate, { audience: SmsAudience; message: string }>({
      query: (body) => ({ url: `${prefix}/audience/estimate`, method: "POST", body, timeout: 30_000 }),
    }),
    getSmsCampaigns: builder.query<Paged<SmsCampaign>, { page: number; limit: number; status?: SmsCampaignStatus }>({
      query: (params) => ({ url: `${prefix}/campaigns`, params }),
      providesTags: ["SmsMarketing"],
    }),
    getSmsCampaign: builder.query<SmsCampaign, string>({
      query: campaignPath,
      providesTags: ["SmsMarketing"],
    }),
    createSmsCampaign: builder.mutation<SmsCampaign, SmsCampaignDraft & { requestId: string }>({
      query: (body) => ({ url: `${prefix}/campaigns`, method: "POST", body }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
    updateSmsCampaign: builder.mutation<SmsCampaign, SmsCampaignDraft & { id: string; revision: number }>({
      query: ({ id, ...body }) => ({ url: campaignPath(id), method: "PUT", body }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
    testSmsCampaign: builder.mutation<SmsCampaign, { id: string; revision: number; requestId: string }>({
      query: ({ id, ...body }) => ({ url: `${campaignPath(id)}/test`, method: "POST", body }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
    launchSmsCampaign: builder.mutation<
      SmsCampaign,
      { id: string; revision: number; requestId: string; scheduledAt: string | null; expectedRecipients: number }
    >({
      query: ({ id, ...body }) => ({ url: `${campaignPath(id)}/launch`, method: "POST", body, timeout: 60_000 }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
    /** Relance une campagne mise en pause par le serveur (crédit épuisé, fournisseur indisponible). */
    resumeSmsCampaign: builder.mutation<SmsCampaign, { id: string; revision: number }>({
      query: ({ id, ...body }) => ({ url: `${campaignPath(id)}/resume`, method: "POST", body }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
    cancelSmsCampaign: builder.mutation<SmsCampaign, { id: string; revision: number }>({
      query: ({ id, ...body }) => ({ url: `${campaignPath(id)}/cancel`, method: "POST", body }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
    duplicateSmsCampaign: builder.mutation<SmsCampaign, { id: string; requestId: string }>({
      query: ({ id, ...body }) => ({ url: `${campaignPath(id)}/duplicate`, method: "POST", body }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
    getSmsRecipients: builder.query<Paged<SmsRecipient>, { id: string; page: number; limit: number; status?: SmsRecipient["status"] }>({
      query: ({ id, ...params }) => ({ url: `${campaignPath(id)}/recipients`, params }),
      providesTags: ["SmsMarketing"],
    }),
    getSmsOptOuts: builder.query<Paged<SmsOptOut>, { page: number; limit: number; search?: string }>({
      query: (params) => ({ url: `${prefix}/opt-outs`, params }),
      providesTags: ["SmsMarketing"],
    }),
    addSmsOptOut: builder.mutation<SmsOptOut, { phone: string; reason: string; source: "team" | "support" }>({
      query: (body) => ({ url: `${prefix}/opt-outs`, method: "POST", body }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
    removeSmsOptOut: builder.mutation<void, { id: string; reason: string }>({
      query: ({ id, ...body }) => ({ url: `${prefix}/opt-outs/${encodeURIComponent(id)}`, method: "DELETE", body }),
      invalidatesTags: ["SmsMarketing", {type:"Marketing", id:"budget"}],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetSmsStatusQuery,
  useEstimateSmsAudienceMutation,
  useGetSmsCampaignsQuery,
  useGetSmsCampaignQuery,
  useCreateSmsCampaignMutation,
  useUpdateSmsCampaignMutation,
  useTestSmsCampaignMutation,
  useLaunchSmsCampaignMutation,
  useResumeSmsCampaignMutation,
  useCancelSmsCampaignMutation,
  useDuplicateSmsCampaignMutation,
  useGetSmsRecipientsQuery,
  useGetSmsOptOutsQuery,
  useAddSmsOptOutMutation,
  useRemoveSmsOptOutMutation,
} = smsMarketingApi;
