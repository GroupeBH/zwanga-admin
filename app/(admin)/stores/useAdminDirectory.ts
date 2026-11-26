"use client";

import { useGetAdminAccountsQuery } from "@/lib/features/users/usersApi";

export interface AdminOption {
  id: string;
  name: string;
}

/**
 * Les membres de l'équipe, pour choisir un responsable par son nom plutôt que
 * par identifiant. La liste est réservée au Super Admin : sans elle, les écrans
 * gardent un champ d'identifiant en repli.
 */
export function useAdminDirectory(enabled = true) {
  const query = useGetAdminAccountsQuery({ page: 1, limit: 100 }, { skip: !enabled });
  const accounts = query.data?.accounts ?? [];
  const label = (account: (typeof accounts)[number]) =>
    [account.firstName, account.lastName].filter(Boolean).join(" ").trim() || account.phone || account.email || "Membre sans nom";
  const options: AdminOption[] = accounts
    .filter((account) => account.isActive !== false)
    .map((account) => ({ id: account.id, name: label(account) }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  // Les comptes désactivés restent nommés dans l'historique.
  const byId = new Map(accounts.map((account) => [account.id, label(account)]));
  return {
    options,
    available: !!query.data && !query.error,
    loading: query.isLoading,
    /** Nom du membre s'il est connu, sans repli. */
    known: (id: unknown) => (typeof id === "string" ? byId.get(id) ?? null : null),
    /** Nom du membre, ou identifiant abrégé quand la liste est indisponible. */
    name: (id: unknown) => {
      if (typeof id !== "string" || !id) return "";
      return byId.get(id) ?? `Membre ${id.slice(0, 8)}…`;
    },
  };
}
