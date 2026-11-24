import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";

type Query = BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError>;
type Tokens = { accessToken: string; refreshToken: string };
type SessionStore = {
  sessionId: () => string | undefined;
  refreshToken: () => string | undefined;
  rotate: (tokens: Tokens) => void;
  clear: () => void;
};
const statusOf = (error?: FetchBaseQueryError) => error?.status === 'PARSING_ERROR' ? error.originalStatus : error?.status;

// The same old token always uses the same rotation receipt, including across tabs
// or after a lost HTTP response. Never persist or log the token/hash elsewhere.
async function rotationRequestId(token: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`zwanga-admin-refresh-v1:${token}`)));
  digest[6] = (digest[6] & 15) | 64;
  digest[8] = (digest[8] & 63) | 128;
  const hex = Array.from(digest.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function withSessionRefresh(raw: Query, store: SessionStore): Query {
  let flight: { token: string; session: string | undefined; promise: Promise<Awaited<ReturnType<Query>>> } | undefined;
  const changed = (): Awaited<ReturnType<Query>> => ({ error: { status: "CUSTOM_ERROR", error: "La session a changé. Réessayez." } });
  return async (args, api, options) => {
    const session = store.sessionId();
    const sentToken = store.refreshToken();
    const result = await raw(args, api, options);
    if (session !== store.sessionId()) return changed();
    const url = typeof args === "string" ? args : args.url;
    if (statusOf(result.error) !== 401 || !sentToken || url.startsWith("/auth/")) return result;
    const currentToken = store.refreshToken();
    if (!currentToken) return result;
    const retry = async () => {
      if (session !== store.sessionId()) return changed();
      const retried = await raw(args, api, options);
      return session === store.sessionId() ? retried : changed();
    };
    // Another request already rotated while this request was in flight.
    if (currentToken !== sentToken) return retry();
    if (!flight || flight.token !== sentToken || flight.session !== session) {
      const pending: Promise<Awaited<ReturnType<Query>>> = (async () => {
        const requestId = await rotationRequestId(sentToken);
        const refresh = await raw({ url: "/auth/refresh", method: "POST", body: { refreshToken: sentToken, requestId } }, api, options);
        if (session !== store.sessionId()) return changed();
        // A different tab may have completed this same rotation. Don't undo it.
        if (store.refreshToken() !== sentToken) return { data: null };
        const data = refresh.data as Partial<Tokens> | undefined;
        if (typeof data?.accessToken === "string" && data.accessToken && typeof data.refreshToken === "string" && data.refreshToken) {
          store.rotate(data as Tokens);
          return { data: null };
        }
        if (statusOf(refresh.error) === 401 || statusOf(refresh.error) === 403) store.clear();
        // Never return the original 401 after a transient refresh failure: the
        // auth guard would interpret it as an invalid session and log out.
        return refresh.error ? refresh : { error: { status: 502, data: { message: "Réponse de renouvellement invalide." } } };
      })().catch(() => ({ error: { status: "CUSTOM_ERROR" as const, error: "Renouvellement temporairement indisponible. Réessayez via une connexion HTTPS." } }));
      flight = { token: sentToken, session, promise: pending };
      void pending.finally(() => { if (flight?.promise === pending) flight = undefined; }).catch(() => {});
    }
    const refresh = await flight.promise;
    if (refresh.error) return refresh;
    if (session !== store.sessionId()) return changed();
    return retry();
  };
}
