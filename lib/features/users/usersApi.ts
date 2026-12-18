import { baseApi } from "../api/baseApi";
import type {
  AdminAccount,
  AdminAccountsResponse,
  AdminUserDetailsResponse,
  PaginatedUsersResponse,
  User,
  UserStatus,
  Trip, Booking, PaymentTransaction, TripRequest,
} from "../admin/types";
import { listProvidesTags, unwrapList } from "@/lib/utils/toList";

export type UserHistoryKind = "trips" | "bookings-passenger" | "bookings-driver" | "payments" | "requests";
export type UserHistoryRecord = Trip | Booking | PaymentTransaction | TripRequest;

export type AdminUserRoleFilter =
  | "driver"
  | "passenger"
  | "verified_passenger";

export type AdminVehicleTypeFilter =
  | "car"
  | "motorcycle_2_wheels"
  | "motorcycle_3_wheels";

export interface UsersQueryParams {
  page?: number;
  limit?: number;
  role?: AdminUserRoleFilter;
  /** Type du véhicule actif du conducteur. */
  vehicleType?: AdminVehicleTypeFilter;
  /** Jour calendaire AAAA-MM-JJ, inclus, fuseau de Kinshasa. */
  registeredFrom?: string;
  /** Jour calendaire AAAA-MM-JJ, inclus, fuseau de Kinshasa. */
  registeredTo?: string;
  search?: string;
  status?: UserStatus;
  sortBy?: "createdAt" | "updatedAt" | "lastLoginAt" | "name" | "firstName" | "lastName";
  sortOrder?: "ASC" | "DESC";
}

export type UsersFilters = Omit<UsersQueryParams, "page" | "limit">;

export interface UserReferralsFilters {
  role?: User["role"];
  registeredFrom?: string;
  registeredTo?: string;
}
export interface UserReferralItem {
  id: string;
  user: Pick<User, "id" | "firstName" | "lastName" | "phone" | "email" | "role" | "status" | "isDriver" | "isActive" | "createdAt">;
  referredAt: string | null;
}

// List and export share filters; pagination belongs only to the displayed list.
const usersFilterParams = ({ role, vehicleType, registeredFrom, registeredTo, search, status, sortBy, sortOrder }: UsersFilters) => ({
  ...(role ? { role } : {}),
  ...(vehicleType ? { vehicleType } : {}),
  ...(registeredFrom ? { registeredFrom } : {}),
  ...(registeredTo ? { registeredTo } : {}),
  ...(search ? { search } : {}),
  ...(status ? { status } : {}),
  ...(sortBy ? { sortBy } : {}),
  ...(sortOrder ? { sortOrder } : {}),
});

export interface CreateAdminAccountPayload {
  phone: string;
  firstName: string;
  lastName: string;
  defaultPassword: string;
  role?: "admin" | "marketer" | "marketing_manager";
}

export interface ResetAdminAccountPasswordPayload {
  userId: string;
  newPassword: string;
}

export interface VerifyUserPhonePayload {
  userId: string;
  phone: string;
  reason: string;
}

export const usersApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getUsers: builder.query<PaginatedUsersResponse, UsersQueryParams | void>({
      query: ({
        page = 1,
        limit = 10,
        ...filters
      } = {}) => ({
        url: "/admin/users",
        params: {
          page,
          limit,
          ...usersFilterParams(filters),
        },
      }),
      serializeQueryArgs: ({ queryArgs }) => {
        const args = queryArgs ?? {};
        return JSON.stringify(["users", args.page ?? 1, args.limit ?? 10, args.role ?? "all", args.vehicleType ?? "any", args.registeredFrom ?? "", args.registeredTo ?? "", args.search ?? "", args.status ?? "", args.sortBy ?? "createdAt", args.sortOrder ?? "DESC"]);
      },
      forceRefetch({ currentArg, previousArg }) {
        return (
          currentArg?.role !== previousArg?.role ||
          currentArg?.vehicleType !== previousArg?.vehicleType ||
          currentArg?.page !== previousArg?.page ||
          currentArg?.limit !== previousArg?.limit ||
          currentArg?.registeredFrom !== previousArg?.registeredFrom ||
          currentArg?.registeredTo !== previousArg?.registeredTo ||
          currentArg?.search !== previousArg?.search ||
          currentArg?.status !== previousArg?.status ||
          currentArg?.sortBy !== previousArg?.sortBy ||
          currentArg?.sortOrder !== previousArg?.sortOrder
        );
      },
      transformResponse: (response: unknown): PaginatedUsersResponse => {
        const users = unwrapList<User>(response, "users");
        const record =
          response && typeof response === "object" && !Array.isArray(response)
            ? (response as Record<string, unknown>)
            : {};
        return {
          users,
          total: typeof record.total === "number" ? record.total : users.length,
        };
      },
      providesTags: (result) => listProvidesTags("Users", result?.users),
    }),
    exportUsersXls: builder.mutation<
      Blob,
      UsersFilters | void
    >({
      query: (filters = {}) => ({
        url: "/admin/users/export",
        timeout: 120_000,
        params: usersFilterParams(filters ?? {}),
        responseHandler: async (response) => {
          if (!response.ok) {
            const payload = (await response.json().catch(() => null)) as
              | { message?: string | string[] }
              | null;
            const message = Array.isArray(payload?.message)
              ? payload.message.join(", ")
              : payload?.message;
            throw new Error(message || "Impossible d'exporter les utilisateurs.");
          }
          return response.blob();
        },
      }),
    }),
    getUserDetails: builder.query<AdminUserDetailsResponse, string>({
      query: (userId) => `/admin/users/${userId}/details?view=summary`,
      providesTags: (result, _error, userId) => [
        { type: "Users", id: userId },
        { type: "Rides", id: "LIST" },
        { type: "Bookings", id: "LIST" },
        { type: "TripRequests", id: "LIST" },
        { type: "Payments", id: "LIST" },
        ...(result?.kycDocuments ?? []).map((document) => ({
          type: "KYC" as const,
          id: document.id,
        })),
      ],
    }),
    getUserHistory: builder.query<{ data: UserHistoryRecord[]; total: number; nextCursor: string | null }, { userId: string; kind: UserHistoryKind; before?: string }>({
      query: ({ userId, kind, before }) => ({ url: `/admin/users/${userId}/history/${kind}`, params: { limit: 25, ...(before ? { before } : {}) } }),
      providesTags: (_result, _error, { userId }) => [
        { type: "Users", id: userId }, { type: "Rides", id: "LIST" },
        { type: "Bookings", id: "LIST" }, { type: "Payments", id: "LIST" }, { type: "TripRequests", id: "LIST" },
      ],
      keepUnusedDataFor: 30,
    }),
    getUserReferrals: builder.query<
      { items: UserReferralItem[]; total: number; page: number; limit: number },
      UserReferralsFilters & { userId: string; page?: number; limit?: number }
    >({
      query: ({ userId, page = 1, limit = 25, ...filters }) => ({
        url: `/admin/users/${encodeURIComponent(userId)}/referrals`,
        params: { ...filters, page, limit },
      }),
      providesTags: (_result, _error, { userId }) => ['Referrals', { type: 'Users', id: userId }],
    }),
    exportUserReferrals: builder.mutation<Blob, UserReferralsFilters & { userId: string }>({
      query: ({ userId, role, registeredFrom, registeredTo }) => ({
        url: `/admin/users/${encodeURIComponent(userId)}/referrals/export`,
        params: { role, registeredFrom, registeredTo },
        timeout: 120_000,
        responseHandler: response => response.ok ? response.blob() : response.json(),
      }),
    }),
    verifyUserPhone: builder.mutation<
      { userId: string; phone: string; isPhoneVerified: true },
      VerifyUserPhonePayload
    >({
      query: ({ userId, phone, reason }) => ({
        url: `/admin/users/${encodeURIComponent(userId)}/phone-verification`,
        method: "PUT",
        body: { phone, reason },
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        { type: "Users", id: userId },
        { type: "Users", id: "LIST" },
        { type: "Users", id: "ADMIN_ACCOUNTS" },
      ],
    }),
    getAdminAccounts: builder.query<AdminAccountsResponse, UsersQueryParams | void>({
      query: ({ page = 1, limit = 25 } = {}) => ({
        url: "/admin/accounts",
        params: { page, limit },
      }),
      providesTags: (result) =>
        listProvidesTags("Users", result?.accounts, "ADMIN_ACCOUNTS"),
    }),
    createAdminAccount: builder.mutation<AdminAccount, CreateAdminAccountPayload>({
      query: (body) => ({
        url: "/admin/accounts",
        method: "POST",
        body,
      }),
      invalidatesTags: [
        { type: "Users", id: "ADMIN_ACCOUNTS" },
        { type: "Users", id: "LIST" },
      ],
    }),
    deactivateAdminAccount: builder.mutation<AdminAccount, string>({
      query: (userId) => ({
        url: `/admin/accounts/${userId}/deactivate`,
        method: "PUT",
      }),
      invalidatesTags: [
        { type: "Users", id: "ADMIN_ACCOUNTS" },
        { type: "Users", id: "LIST" },
        "Dashboard",
      ],
    }),
    activateAdminAccount: builder.mutation<AdminAccount, string>({
      query: (userId) => ({
        url: `/admin/accounts/${userId}/activate`,
        method: "PUT",
      }),
      invalidatesTags: [
        { type: "Users", id: "ADMIN_ACCOUNTS" },
        { type: "Users", id: "LIST" },
        "Dashboard",
      ],
    }),
    resetAdminAccountPassword: builder.mutation<
      AdminAccount,
      ResetAdminAccountPasswordPayload
    >({
      query: ({ userId, newPassword }) => ({
        url: `/admin/accounts/${userId}/password`,
        method: "PUT",
        body: { newPassword },
      }),
      invalidatesTags: [{ type: "Users", id: "ADMIN_ACCOUNTS" }],
    }),
    suspendUser: builder.mutation<User, string>({
      query: (userId) => ({
        url: `/admin/users/${userId}/suspend`,
        method: "PUT",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Users", id },
        { type: "Users", id: "LIST" },
        "Dashboard",
      ],
    }),
    activateUser: builder.mutation<User, string>({
      query: (userId) => ({
        url: `/admin/users/${userId}/activate`,
        method: "PUT",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Users", id },
        { type: "Users", id: "LIST" },
        "Dashboard",
      ],
    }),
    deactivateUser: builder.mutation<User, string>({
      query: (userId) => ({
        url: `/admin/users/${userId}/deactivate`,
        method: "PUT",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Users", id },
        { type: "Users", id: "LIST" },
        "Dashboard",
      ],
    }),
  }),
  overrideExisting: true,
});

export const {
  useGetUsersQuery,
  useExportUsersXlsMutation,
  useGetUserDetailsQuery,
  useGetUserHistoryQuery,
  useGetUserReferralsQuery,
  useExportUserReferralsMutation,
  useVerifyUserPhoneMutation,
  useGetAdminAccountsQuery,
  useCreateAdminAccountMutation,
  useDeactivateAdminAccountMutation,
  useActivateAdminAccountMutation,
  useResetAdminAccountPasswordMutation,
  useSuspendUserMutation,
  useActivateUserMutation,
  useDeactivateUserMutation,
} = usersApi;
