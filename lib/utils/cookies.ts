import Cookies from "js-cookie";

const ACCESS_TOKEN_KEY = "accessToken";
const REFRESH_TOKEN_KEY = "refreshToken";
const SESSION_KEY = "adminSessionId";

export const setAuthTokens = (accessToken: string, refreshToken: string, rotating = false) => {
  // A login is a new identity boundary; a token rotation stays in that session.
  if (!rotating) Cookies.set(SESSION_KEY, crypto.randomUUID(), {
    expires: 90, secure: process.env.NODE_ENV === "production", sameSite: "strict",
  });
  // Stocker les tokens avec une expiration appropriée
  Cookies.set(ACCESS_TOKEN_KEY, accessToken, {
    expires: 1, // 1 jour
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
  });

  Cookies.set(REFRESH_TOKEN_KEY, refreshToken, {
    expires: 90, // 90 jours
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
  });
};

export const getAccessToken = (): string | undefined => {
  return Cookies.get(ACCESS_TOKEN_KEY);
};

export const getRefreshToken = (): string | undefined => {
  return Cookies.get(REFRESH_TOKEN_KEY);
};

export const clearAuthTokens = () => {
  Cookies.remove(SESSION_KEY);
  Cookies.remove(ACCESS_TOKEN_KEY);
  Cookies.remove(REFRESH_TOKEN_KEY);
};

export const getAuthSessionId = () => Cookies.get(SESSION_KEY);

export const isAuthenticated = (): boolean => {
  const accessToken = getAccessToken();
  const refreshToken = getRefreshToken();
  return !!accessToken || !!refreshToken;
};

