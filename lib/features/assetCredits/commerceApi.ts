import { baseApi } from "../api/baseApi";
export interface CommerceTerms {
  version: "commerce-v1";
  acquisitionMinor: string;
  expensesMinor: string;
  marginMinor: string;
  minimumMarginMinor: string;
  depositMinor: string;
  plans: { id: string; period: "week" | "month"; count: number }[];
}
export interface CatalogueProduct {
  id: string;
  name: string;
  kind: string;
  description: string;
  enabled: boolean;
  revision: number;
  categoryId?: string;
  commerce?: CommerceTerms;
  /* Champs supplémentaires renvoyés par GET /zwanga-pro/admin/catalogue. */
  code?: string;
  priceMinor?: string;
  availableStock?: number;
  supplierName?: string;
  creditorName?: string;
  financingModel?: "ZWANGA_DIRECT" | "PARTNER_DIRECT";
  policyVersion?: string;
  rules?: { maxInstallments: number; minDepositBps: number; netIncomeBps?: number };
  details: {
    brand?: string;
    model?: string;
    imageUrl?: string;
    specifications?: string;
    warranty?: string;
  };
}
export interface ProductInput {
  mutationId: string;
  kind: "phone" | "equipment" | "document" | "vehicle";
  code: string;
  name: string;
  description: string;
  supplierId: string;
  sellerId: string;
  creditorId: string;
  policyId: string;
  financingModel: "ZWANGA_DIRECT" | "PARTNER_DIRECT";
  currency: "CDF";
  priceMinor: string;
  feeMinor: string;
  vehicleTypes: string[];
  requiredEvidence: string[];
  processingDays: number;
  brand?: string;
  model?: string;
  imageUrl?: string;
  specifications?: string;
  warranty?: string;
}
const api = baseApi
  .enhanceEndpoints({ addTagTypes: ["CommerceAdmin"] })
  .injectEndpoints({
    endpoints: (b) => ({
      commerceConfiguration: b.query<
        {
          parties: {
            organizationId: string;
            legalName: string;
            supplier: boolean;
            funder: boolean;
            operator: boolean;
            enabled: boolean;
          }[];
          policies: {
            id: string;
            version: string;
            terms: string;
            rules: {
              maxInstallments: number;
              minDepositBps: number;
              netIncomeBps: number;
            };
          }[];
        },
        void
      >({ query: () => "/zwanga-pro/admin/configuration" }),
      adminCommerceCategories: b.query<
        {
          items: {
            id: string;
            code: string;
            name: string;
            kind: string;
            enabled: boolean;
          }[];
        },
        void
      >({
        query: () => "/zwanga-pro/commerce/admin/categories",
        providesTags: ["CommerceAdmin"],
      }),
      adminCommerceProducts: b.query<
        { items: CatalogueProduct[]; nextCursor: string | null },
        string | void
      >({
        query: (after) => ({
          url: "/zwanga-pro/admin/catalogue",
          params: { limit: 25, after: after || undefined },
        }),
        providesTags: ["CommerceAdmin"],
      }),
      createCommerceProduct: b.mutation<{ id: string }, ProductInput>({
        query: (body) => ({
          url: "/zwanga-pro/admin/products",
          method: "POST",
          body,
        }),
        invalidatesTags: ["CommerceAdmin"],
      }),
      configureCommerceProduct: b.mutation<
        { id: string; revision: number },
        {
          id: string;
          mutationId: string;
          revision: number;
          categoryId: string;
          commerce: CommerceTerms;
          metadata?: {
            name: string;
            description: string;
            brand?: string;
            model?: string;
            imageUrl?: string;
            specifications?: string;
            warranty?: string;
          };
        }
      >({
        query: ({ id, ...body }) => ({
          url: `/zwanga-pro/commerce/admin/products/${encodeURIComponent(id)}`,
          method: "POST",
          body,
        }),
        invalidatesTags: ["CommerceAdmin"],
      }),
      enableCommerceProduct: b.mutation<
        { id: string },
        { id: string; enabled: boolean }
      >({
        query: ({ id, ...body }) => ({
          url: `/zwanga-pro/admin/products/${encodeURIComponent(id)}`,
          method: "PATCH",
          body,
        }),
        invalidatesTags: ["CommerceAdmin"],
      }),
      saveCommerceCategory: b.mutation<
        { id: string },
        {
          mutationId: string;
          code: string;
          name: string;
          kind: string;
          enabled: boolean;
        }
      >({
        query: (body) => ({
          url: "/zwanga-pro/commerce/admin/categories",
          method: "POST",
          body,
        }),
        invalidatesTags: ["CommerceAdmin"],
      }),
    }),
  });
export const {
  useCommerceConfigurationQuery,
  useAdminCommerceCategoriesQuery,
  useAdminCommerceProductsQuery,
  useCreateCommerceProductMutation,
  useConfigureCommerceProductMutation,
  useEnableCommerceProductMutation,
  useSaveCommerceCategoryMutation,
} = api;
