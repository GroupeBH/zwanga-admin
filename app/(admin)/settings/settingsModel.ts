import { BarChart3, Megaphone, Shield, ShieldCheck, type LucideIcon } from "lucide-react";

import type { AdminAccount } from "@/lib/features/admin/types";

/* Ce que l'écran Paramètres sait des rôles du back-office : libellé, icône et
   portée, dits simplement pour qu'un super admin choisisse le bon rôle. */

export type CreatableRole = "admin" | "marketing_manager" | "marketer";
export type TeamRole = "super_admin" | CreatableRole;

export interface RoleInfo {
  readonly label: string;
  /** Forme courte pour les décomptes : [un, plusieurs]. */
  readonly count: readonly [string, string];
  readonly icon: LucideIcon;
  readonly tone: "super" | "admin" | "manager" | "marketer";
  readonly scope: string;
}

export const ROLE_INFO: Record<TeamRole, RoleInfo> = {
  super_admin: {
    label: "Super admin",
    count: ["super admin", "super admins"],
    icon: ShieldCheck,
    tone: "super",
    scope: "Accès complet, dont la gestion des comptes de l’équipe et le pilotage marketing.",
  },
  admin: {
    label: "Administrateur",
    count: ["admin", "admins"],
    icon: Shield,
    tone: "admin",
    scope: "Exploitation du back-office. Certaines actions sensibles restent réservées au super admin. Peut créer des marketeurs.",
  },
  marketing_manager: {
    label: "Responsable marketing",
    count: ["resp. marketing", "resp. marketing"],
    icon: Megaphone,
    tone: "manager",
    scope: "Statistiques agrégées, trajets en direct, rapports, croissance des stores, agents de terrain, campagnes et propositions de promotions.",
  },
  marketer: {
    label: "Marketeur",
    count: ["marketeur", "marketeurs"],
    icon: BarChart3,
    tone: "marketer",
    scope: "Tableau de bord des statistiques, paramètres et profil.",
  },
};

export const CREATABLE_ROLES: readonly CreatableRole[] = ["admin", "marketing_manager", "marketer"];

export const ROLE_ORDER: readonly TeamRole[] = ["super_admin", "admin", "marketing_manager", "marketer"];

export const roleInfo = (role?: string | null): RoleInfo | null =>
  role && role in ROLE_INFO ? ROLE_INFO[role as TeamRole] : null;

export const roleRank = (role: string) => {
  const index = ROLE_ORDER.indexOf(role as TeamRole);
  return index === -1 ? ROLE_ORDER.length : index;
};

export const initialsOf = (firstName?: string | null, lastName?: string | null) =>
  `${firstName?.trim()[0] ?? ""}${lastName?.trim()[0] ?? ""}`.toLocaleUpperCase("fr") || "?";

const dateFormatter = new Intl.DateTimeFormat("fr-CD", {
  dateStyle: "medium",
  timeStyle: "short",
});

export const formatDate = (value?: string | null) => {
  if (!value) return "Jamais";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date inconnue" : dateFormatter.format(date);
};

export const fullName = (account: Pick<AdminAccount, "firstName" | "lastName">) =>
  `${account.firstName} ${account.lastName}`.trim();

export const MIN_PASSWORD_LENGTH = 8;

/* Même argument partout : l'onglet et la liste partagent le cache RTK Query. */
export const TEAM_QUERY = { page: 1, limit: 50 } as const;

export const plural = (count: number, one: string, many: string) =>
  `${count} ${count > 1 ? many : one}`;
