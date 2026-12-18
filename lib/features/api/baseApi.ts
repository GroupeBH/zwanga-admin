import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { setAuthenticated } from "../auth/authSlice";
import { withSessionRefresh } from "./sessionQuery";
import {
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  getAuthSessionId,
  setAuthTokens,
} from "@/lib/utils/cookies";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_PUBLIC_URL || "http://localhost:3333";

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,
  credentials: "include",
  timeout: 20_000,
  prepareHeaders: (headers) => {
    const token = getAccessToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    return headers;
  },
});

const sessionQuery = withSessionRefresh(rawBaseQuery, {
  sessionId: getAuthSessionId,
  refreshToken: getRefreshToken,
  rotate: ({ accessToken, refreshToken }) => setAuthTokens(accessToken, refreshToken, true),
  clear: clearAuthTokens,
});

const baseQueryWithAuth: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extraOptions
) => {
  const result = await sessionQuery(args, api, extraOptions);
  const status = result.error?.status === 'PARSING_ERROR' ? result.error.originalStatus : result.error?.status;
  if (!getRefreshToken() && (status === 401 || status === 403)) api.dispatch(setAuthenticated(false));
  return result;
};

export const baseApi = createApi({
  reducerPath: "adminApi",
  baseQuery: baseQueryWithAuth,
  tagTypes: [
    "AppUpdates",
    "Dashboard",
    "Users",
    "KYC",
    "Rides",
    "Bookings",
    "TripRequests",
    "Payments",
    "Wallets",
    "Referrals",
    "Vehicles",
    "Subscriptions",
    "ProServices",
    "Reports",
    "Support",
    "Notifications",
    "AdminProfile",
    "StoreManagement",
    "FieldAgents",
    "FleetRegistry",
    "AssetCredits",
    "SmsMarketing",
    "Marketing",
  ],
  endpoints: () => ({}),
});

