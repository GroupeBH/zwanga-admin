import { baseApi } from "../api/baseApi";

/**
 * Crédit matériel des conducteurs (zwanga-backend `src/asset-credit/`). Lecture : ADMIN ;
 * émission d'une offre et remise du matériel : SUPER_ADMIN. Montants en centimes CDF.
 * V2 : taux défini par contrat et additionné aux autres crédits, hors commission de 5 %.
 */
export type AssetKind = "phone" | "helmet" | "gps_tracker" | "delivery_equipment" | "vehicle" | "equipment";
export interface AssetProduct { kind: AssetKind; label: string; enabled: boolean }
export type AssetCreditStatus = "offered" | "accepted" | "active" | "settled" | "declined" | "cancelled";
export type AssetRequestStatus = "submitted" | "offered" | "closed";
/** trip_earning : retenu sur un gain électronique ; trip_cash : prélevé sur le solde après un trajet cash ;
 *  wallet : remboursement volontaire ; reversal : annulation après correction d'un trajet. */
export type AssetEntryKind = "trip_earning" | "trip_cash" | "wallet" | "reversal";

export interface AssetCreditRequest {
  id: string;
  driverId: string;
  assetKind: AssetKind;
  notes: string;
  status: AssetRequestStatus;
  createdAt: string;
}

export interface AssetCredit {
  id: string;
  driverId: string;
  assetKind: AssetKind;
  label: string;
  principalMinor: string;
  cashPriceMinor?: string | null;
  creditFeeMinor?: string | null;
  costDisclosureVersion?: string | null;
  installmentCount?: number | null;
  installmentPeriod?: 'week' | 'month' | null;
  minimumDueMinor?: number;
  installments?: { ordinal: number; dueAt: string | null; amountMinor: number; remainingMinor: number }[];
  /** Première échéance datée non couverte (liste admin) : la plus ancienne en retard s'il y en a une. */
  nextInstallment?: { ordinal: number; dueAt: string | null; amountMinor: number; remainingMinor: number } | null;
  paidMinor: string;
  /** Part non prélevée après un trajet cash : comprise dans le restant, due par le conducteur. */
  dueMinor: string;
  status: AssetCreditStatus;
  terms: string;
  policyVersion: string;
  repaymentBps: number;
  acceptedAt: string | null;
  activatedAt: string | null;
  createdAt: string;
}

export interface AssetCreditEntry {
  id: string;
  kind: AssetEntryKind;
  amountMinor: string;
  dueDeltaMinor: string;
  createdAt: string;
  bookingId: string | null;
}

export interface AssetCreditDetail extends AssetCredit {
  validationReference?: string | null;
  deliveryReference?: string | null;
  assetReference?: string | null;
  createdBy?: string | null;
  entries: AssetCreditEntry[];
  commissionBps: number;
  repaymentBps: number;
  totalRepaymentBps?: number;
  policyText: string;
}

export interface AssetCreditList {
  items: AssetCredit[];
  commissionBps: number;
  policyText: string;
  policyVersion: string;
  currency: "CDF";
}

export interface DriverPublicProfile {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  driverCategory?: 'private' | 'transport' | 'intercity' | null;
}

export interface OfferAssetCreditPayload {
  /** UUID gardé pendant toute la saisie : un renvoi identique ne crée pas un second contrat. */
  mutationId: string;
  driverId: string;
  assetKind: AssetKind;
  label: string;
  principalMinor: number;
  cashPriceMinor: number;
  creditFeeMinor: number;
  installmentCount?: number;
  installmentPeriod?: 'week' | 'month';
  repaymentBps: number;
  terms: string;
  validationReference: string;
}

export const assetCreditApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAssetProducts: builder.query<{ items: AssetProduct[] }, void>({
      query: () => '/asset-credits/products',
    }),
    // Profil public léger (nom, type de conducteur) : le crédit matériel ne renvoie que l'identifiant.
    getDriverPublicProfile: builder.query<DriverPublicProfile, string>({
      query: (id) => `/users/${encodeURIComponent(id)}/public`,
      keepUnusedDataFor: 600,
    }),
    getAssetCreditAccess: builder.query<{ canRead: boolean; canManage: boolean }, void>({
      query: () => "/asset-credits/access",
    }),
    getAssetCreditRequests: builder.query<{ items: AssetCreditRequest[] }, void>({
      query: () => "/asset-credits/admin-requests",
      providesTags: [{ type: "AssetCredits", id: "REQUESTS" }],
    }),
    getAssetCredits: builder.query<AssetCreditList, void>({
      query: () => "/asset-credits/admin",
      providesTags: [{ type: "AssetCredits", id: "LIST" }],
    }),
    getAssetCredit: builder.query<AssetCreditDetail, string>({
      query: (id) => `/asset-credits/admin/${encodeURIComponent(id)}`,
      providesTags: (_result, _error, id) => [{ type: "AssetCredits", id }],
    }),
    offerAssetCredit: builder.mutation<{ id: string }, OfferAssetCreditPayload>({
      query: (body) => ({ url: "/asset-credits/admin", method: "POST", body }),
      invalidatesTags: [{ type: "AssetCredits", id: "LIST" }, { type: "AssetCredits", id: "REQUESTS" }],
    }),
    activateAssetCredit: builder.mutation<{ id: string }, { id: string; deliveryReference: string; assetReference: string }>({
      query: ({ id, ...body }) => ({ url: `/asset-credits/admin/${encodeURIComponent(id)}/activate`, method: "POST", body }),
      invalidatesTags: (_result, _error, { id }) => [{ type: "AssetCredits", id: "LIST" }, { type: "AssetCredits", id }],
    }),
  }),
});

export const {
  useGetAssetProductsQuery,
  useGetDriverPublicProfileQuery,
  useGetAssetCreditAccessQuery,
  useGetAssetCreditRequestsQuery,
  useGetAssetCreditsQuery,
  useGetAssetCreditQuery,
  useOfferAssetCreditMutation,
  useActivateAssetCreditMutation,
} = assetCreditApi;

export * from "./assetCreditModel";
