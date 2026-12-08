"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import { setAuthenticated, setLoading } from "@/lib/features/auth/authSlice";
import { isBackOfficeRole, isMarketerRole } from "@/lib/features/auth/adminRoles";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { getApiErrorStatus } from "@/lib/utils/apiErrors";
import { beginNavigation } from "@/app/components/navigation/NavigationLoader";
import { clearAuthTokens, isAuthenticated as checkAuthCookies } from "@/lib/utils/cookies";

interface AuthGuardProps {
  children: React.ReactNode;
}

// Pages accessibles sans compte, uniquement via un lien transmis aux utilisateurs.
const PUBLIC_ROUTES = [
  "/login",
  "/privacy",
  "/terms",
  "/sales-policy",
  "/demande-documents",
  "/enquiry",
  "/recrutement-terrain",
];

const PUBLIC_ROUTE_PREFIXES = ["/track/", "/payments/return/", "/subscriptions/payment/"];

// These workspaces additionally enforce the per-feature permissions returned by NestJS.
const MARKETER_ROUTES = new Set(["/dashboard", "/settings", "/profile", "/stores", "/mobile-operations"]);

export const AuthGuard = ({ children }: AuthGuardProps) => {
  const router = useRouter();
  const pathname = usePathname();
  const dispatch = useAppDispatch();
  const { isAuthenticated, isLoading } = useAppSelector((state) => state.auth);
  const isLoginPage = pathname === "/login";
  const isSettingsPage = pathname === "/settings";
  const isPublicRoute = (PUBLIC_ROUTES.includes(pathname) || PUBLIC_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) && !isLoginPage;
  const hasAuthCookies = checkAuthCookies();
  const shouldCheckProfile = hasAuthCookies && !isPublicRoute;
  const { data: profile, error: profileError, isFetching: isProfileLoading, isUninitialized, refetch } =
    useGetCurrentUserProfileQuery(undefined, {
      skip: !shouldCheckProfile,
    });

  useEffect(() => {
    if (isPublicRoute) {
      dispatch(setLoading(false));
      return;
    }

    dispatch(setLoading(true));

    if (!hasAuthCookies) {
      dispatch(setAuthenticated(false));
      if (!isLoginPage) {
        beginNavigation("/login");
        router.push("/login");
      }
      return;
    }

    if (isProfileLoading) {
      return;
    }

    const profileStatus = getApiErrorStatus(profileError);
    const hasAccessDenied = profileStatus === 401 || profileStatus === 403;
    const allowed = isBackOfficeRole(profile?.user?.role);

    if (hasAccessDenied || (profile && !allowed)) {
      clearAuthTokens();
      dispatch(setAuthenticated(false));
      if (!isLoginPage) {
        beginNavigation("/login");
        router.push("/login");
      }
      return;
    }

    if (profileError || !profile?.user) {
      // A cookie or a cached UI flag is not proof of an authorized profile.
      // Preserve tokens on transient failures so retry can recover the session.
      dispatch(setAuthenticated(false));
      return;
    }

    dispatch(setAuthenticated(true));
    if (profile?.user.passwordChangeRequired && !isSettingsPage) {
      beginNavigation("/settings");
      router.push("/settings");
      return;
    }

    if (
      isMarketerRole(profile?.user.role) &&
      !isLoginPage &&
      !MARKETER_ROUTES.has(pathname)
    ) {
      beginNavigation("/dashboard");
      router.push("/dashboard");
      return;
    }

    if (isLoginPage) {
      const destination = profile?.user.passwordChangeRequired ? "/settings" : "/dashboard";
      beginNavigation(destination);
      router.push(destination);
    }
  }, [
    dispatch,
    hasAuthCookies,
    isLoginPage,
    isSettingsPage,
    isProfileLoading,
    isPublicRoute,
    pathname,
    profile,
    profileError,
    router,
  ]);

  if (isPublicRoute) {
    return <>{children}</>;
  }

  const verifiedProfile = hasAuthCookies && !profileError && isBackOfficeRole(profile?.user?.role);
  const verificationUnavailable = hasAuthCookies && !isProfileLoading && !isUninitialized &&
    (Boolean(profileError) || !profile?.user);

  if (isLoading || verificationUnavailable || (!isLoginPage && !verifiedProfile)) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          background: "var(--color-bg)",
          color: "var(--color-text)",
        }}
      >
        {verificationUnavailable ? <div role="alert">
          <p>Impossible de vérifier votre accès pour le moment.</p>
          <button type="button" onClick={() => { void refetch(); }}>Réessayer</button>
        </div> : <div>Verification de l'authentification admin...</div>}
      </div>
    );
  }

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (isAuthenticated) {
    return <>{children}</>;
  }

  return null;
};
