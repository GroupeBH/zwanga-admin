import { withStoreNavigation, workspaceGroups, type NavItem } from "@/app/components/admin/navigation";
import type { Budget } from "@/lib/features/marketing/marketing";

/* Profil du responsable marketing : ses espaces de travail, tirés du même menu
   que la barre latérale pour ne jamais promettre un écran qu'il ne peut pas ouvrir. */

const WORKSPACE_DETAILS: Readonly<Record<string, string>> = {
  "/marketing": "Audiences, rétention, zones, promotions et budget SMS.",
  "/marketing/trajets": "Trajets en cours, départs et réservations, actualisés toutes les 30 secondes.",
  "/marketing/rapports": "Exports Excel et PDF de la croissance, des trajets et des stores.",
  "/terrain-agents": "Équipes, objectifs, zones, rapports et classement des agents.",
  "/sms-marketing": "Campagnes et relances SMS, dans la limite du plafond du jour.",
  "/stores": "Téléchargements, impressions, conversion et avis des deux stores.",
  "/mobile-operations": "Installations, versions et campagnes push marketing.",
};

const ACCOUNT_PAGES = new Set(["/settings", "/profile"]);

export interface Workspace extends NavItem {
  readonly description: string;
}

export function managerWorkspaces(role: string | undefined, permissions: readonly string[]): Workspace[] {
  return withStoreNavigation(workspaceGroups(role), permissions)
    .flatMap((group) => group.items)
    .filter((item) => !item.paletteOnly && !ACCOUNT_PAGES.has(item.href))
    .map((item) => ({ ...item, description: WORKSPACE_DETAILS[item.href] ?? "" }));
}

/* Ce que le rôle ne fait pas, dit une fois pour éviter les allers-retours. */
export const RESERVED_TO_ADMINS = [
  "Comptes, KYC, paiements et soldes",
  "Publication des réponses aux avis et imports des stores",
  "Ajout ou retrait d’agents, cartes d’agent et primes terrain",
  "Validation des promotions et plafond SMS, par un super admin",
] as const;

export type BudgetTone = "success" | "warning" | "danger" | "empty";

/** Part consommée (0 à 100) et ton de la jauge du plafond SMS partagé. */
export function budgetGauge(budget: Pick<Budget, "dailyCredits" | "used" | "remaining">) {
  if (budget.dailyCredits <= 0) return { usedPercent: 0, tone: "empty" as BudgetTone };
  const usedPercent = Math.min(100, Math.max(0, (budget.used * 100) / budget.dailyCredits));
  const tone: BudgetTone =
    budget.remaining <= 0 ? "danger" : budget.remaining * 100 <= budget.dailyCredits * 20 ? "warning" : "success";
  return { usedPercent, tone };
}
