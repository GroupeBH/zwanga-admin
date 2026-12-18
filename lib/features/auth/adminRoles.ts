import type { UserRole } from "../admin/types";

export const ADMIN_ROLES: UserRole[] = ["admin", "super_admin"];

export const isAdminRole = (role?: string | null): role is "admin" | "super_admin" =>
  role === "admin" || role === "super_admin";

export const isSuperAdminRole = (role?: string | null): role is "super_admin" => role === "super_admin";

export const isMarketerRole = (role?: string | null): role is "marketer" => role === "marketer";

export const isMarketingManager = (role?: string | null): role is "marketing_manager" =>
  role === "marketing_manager";

export const canAccessMarketing = (role?: string | null) => isMarketingManager(role) || isSuperAdminRole(role);

export const backOfficeHome = (role?: string | null) =>
  isMarketingManager(role) ? "/marketing" : "/dashboard";

const accountRoutes = ["/settings", "/profile", "/stores", "/mobile-operations"];
/** Espace marketing : pilotage, trajets en direct et rapports, sans autre sous-page. */
export const marketingRoutes = ["/marketing", "/marketing/trajets", "/marketing/rapports"];
const isMarketingPath = (path: string) => path === "/marketing" || path.startsWith("/marketing/");
export function allowsWorkspace(role: string | undefined, path: string) {
  if (isMarketingManager(role)) return [...accountRoutes, ...marketingRoutes, "/sms-marketing", "/terrain-agents"].includes(path);
  if (isMarketerRole(role)) return [...accountRoutes, "/dashboard"].includes(path);
  return isAdminRole(role) && (!isMarketingPath(path) || isSuperAdminRole(role));
}

export const isBackOfficeRole = (role?: string | null) =>
  isAdminRole(role) || isMarketerRole(role) || isMarketingManager(role);

export const getAdminRoleLabel = (role?: string | null) => {
  if (role === "super_admin") {
    return "Super admin";
  }
  if (role === "admin") {
    return "Admin";
  }
  if (isMarketingManager(role)) return "Responsable marketing";
  if (role === "marketer") {
    return "Marketeur";
  }
  return "Compte non admin";
};
