"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Download, Info, RotateCcw } from "lucide-react";

import {
  useActivateUserMutation,
  useExportUsersXlsMutation,
  useGetUsersQuery,
  useSuspendUserMutation,
  type AdminUserRoleFilter,
  type AdminVehicleTypeFilter,
  type UsersFilters,
} from "@/lib/features/users/usersApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { DRIVER_CATEGORY_LABEL, type User, type UserStatus } from "@/lib/features/admin/types";

import UserDetailsPage from "./UserDetails";

import shared from "../styles/page.module.css";

import { confirmAction } from "@/app/components/ui/Feedback";

import { SkeletonRows } from "@/app/components/ui/Skeleton";

const statusLabel: Record<string, string> = {
  active: "Actif",
  inactive: "Désactivé",
  suspended: "Suspendu",
  pending_kyc: "En vérification",
};

const segmentLabel: Record<AdminUserRoleFilter | "all", string> = {
  all: "Tous les utilisateurs",
  driver: "Conducteurs verifies",
  passenger: "Passagers sans KYC valide",
  verified_passenger: "Passagers KYC sans vehicule",
};

const statusFilterOptions = ["active", "pending_kyc", "suspended", "inactive"] as const;

type UserSort =
  | "recent"
  | "oldest"
  | "name_asc"
  | "name_desc"
  | "login_recent"
  | "login_oldest";

const sortLabel: Record<UserSort, string> = {
  recent: "Enregistrement : plus récents",
  oldest: "Enregistrement : plus anciens",
  name_asc: "Nom : A → Z",
  name_desc: "Nom : Z → A",
  login_recent: "Connexion : plus récente",
  login_oldest: "Connexion : plus ancienne",
};

const sortQuery: Record<UserSort, Required<Pick<UsersFilters, "sortBy" | "sortOrder">>> = {
  recent: { sortBy: "createdAt", sortOrder: "DESC" },
  oldest: { sortBy: "createdAt", sortOrder: "ASC" },
  name_asc: { sortBy: "name", sortOrder: "ASC" },
  name_desc: { sortBy: "name", sortOrder: "DESC" },
  login_recent: { sortBy: "lastLoginAt", sortOrder: "DESC" },
  login_oldest: { sortBy: "lastLoginAt", sortOrder: "ASC" },
};

const vehicleTypeLabel: Record<AdminVehicleTypeFilter, string> = {
  car: "Voiture",
  motorcycle_2_wheels: "Moto",
  motorcycle_3_wheels: "Tricycle",
};

const roleLabel: Record<string, string> = {
  driver: "Conducteur",
  passenger: "Passager",
  admin: "Admin",
  super_admin: "Super admin",
  marketer: "Marketeur",
  marketing_manager: "Responsable marketing",
};

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const formatRegistrationDay = (value: string) => {
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
};

const registrationPeriodLabel = (from: string, to: string) => {
  if (from && to) {
    return `enregistrés du ${formatRegistrationDay(from)} au ${formatRegistrationDay(to)}`;
  }
  if (from) return `enregistrés à partir du ${formatRegistrationDay(from)}`;
  if (to) return `enregistrés jusqu'au ${formatRegistrationDay(to)}`;
  return "";
};

const formatRecordedAt = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-CD", {
    timeZone: "Africa/Kinshasa",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
};

function UsersPageContent() {
  const ficheId = useSearchParams().get("fiche");
  if (ficheId) {
    // Une fiche par personne : passer d'un parrain à son filleul repart de la vue d'ensemble.
    return <UserDetailsPage key={ficheId} userId={ficheId} />;
  }
  return <UsersList />;
}

function UsersList() {
  /* La recherche de la barre supérieure arrive par ?q=. La page est souvent
     déjà ouverte quand ce paramètre change : il faut le suivre, sinon la
     recherche resterait sans effet. */
  const urlSearch = useSearchParams().get("q") ?? "";
  const [search, setSearch] = useState(urlSearch);
  const [appliedSearch, setAppliedSearch] = useState(urlSearch.trim());
  const appliedSearchRef = useRef(urlSearch.trim());
  const urlRole = useSearchParams().get("role");
  const [roleFilter, setRoleFilter] = useState<AdminUserRoleFilter | "all">(
    urlRole === "driver" || urlRole === "passenger" || urlRole === "verified_passenger"
      ? urlRole
      : "all"
  );
  /* Le lien « Conducteurs » du menu change le filtre sur une page deja ouverte. */
  useEffect(() => {
    setRoleFilter(
      urlRole === "driver" || urlRole === "passenger" || urlRole === "verified_passenger"
        ? urlRole
        : "all"
    );
    setPage(1);
  }, [urlRole]);
  const [vehicleType, setVehicleType] = useState<AdminVehicleTypeFilter | "">("");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "">("");
  const [sort, setSort] = useState<UserSort>("recent");
  const [registeredFrom, setRegisteredFrom] = useState("");
  const [registeredTo, setRegisteredTo] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [pageSizeInput, setPageSizeInput] = useState("10");
  const [exportError, setExportError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const role = roleFilter === "all" ? undefined : roleFilter;
  const searchPending = search.trim() !== appliedSearch;
  const filters: UsersFilters = {
    role,
    vehicleType: vehicleType || undefined,
    registeredFrom: registeredFrom || undefined,
    registeredTo: registeredTo || undefined,
    search: appliedSearch || undefined,
    status: statusFilter || undefined,
    ...sortQuery[sort],
  };
  const registrationRangeInvalid = Boolean(
    registeredFrom && registeredTo && registeredFrom > registeredTo
  );
  const periodLabel = registrationPeriodLabel(registeredFrom, registeredTo);

  useEffect(() => {
    const next = urlSearch.trim();
    appliedSearchRef.current = next;
    setSearch(urlSearch);
    setAppliedSearch(next);
    setPage(1);
  }, [urlSearch]);
  useEffect(() => {
    const next = search.trim();
    const timeout = window.setTimeout(() => {
      if (appliedSearchRef.current === next) return;
      appliedSearchRef.current = next;
      setAppliedSearch(next);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [search]);
  const { currentData: data, error: usersError, isFetching, refetch } = useGetUsersQuery(
    {
      page,
      limit,
      ...filters,
    },
    { skip: registrationRangeInvalid, refetchOnMountOrArgChange: true }
  );
  const users = registrationRangeInvalid ? [] : (data?.users ?? []);
  const total = registrationRangeInvalid ? 0 : (data?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const [suspendUser, { isLoading: isSuspending }] = useSuspendUserMutation();
  const [activateUser, { isLoading: isActivating }] = useActivateUserMutation();
  const [exportUsersXls, { isLoading: isExporting }] = useExportUsersXlsMutation();

  const statusClass = (status: string) => {
    if (status === "active") return `${shared.badge} ${shared.badgeSuccess}`;
    if (status === "suspended") return `${shared.badge} ${shared.badgeDanger}`;
    return `${shared.badge} ${shared.badgeWarning}`;
  };

  // Suspendre coupe l'acces au compte: l'action demande une confirmation
  // explicite et rapporte son échec au lieu d'échouer en silence.
  const handleSuspend = async (user: User) => {
    setActionError(null);
    const confirmed = await confirmAction(
      `Suspendre le compte de ${user.firstName} ${user.lastName} ?\n\nLa personne ne pourra plus se connecter jusqu'a sa reactivation.`
    );
    if (!confirmed) {
      return;
    }

    try {
      await suspendUser(user.id).unwrap();
    } catch (error) {
      setActionError(
        getApiErrorMessage(error, "Impossible de suspendre ce compte.")
      );
    }
  };

  const handleActivate = async (user: User) => {
    setActionError(null);
    try {
      await activateUser(user.id).unwrap();
    } catch (error) {
      setActionError(
        getApiErrorMessage(error, "Impossible de reactiver ce compte.")
      );
    }
  };

  const handleRoleFilterChange = (value: AdminUserRoleFilter | "all") => {
    setRoleFilter(value);
    setPage(1);
  };

  const handleExport = async () => {
    setExportError(null);
    try {
      const blob = await exportUsersXls(filters).unwrap();
      const suffix =
        roleFilter === "driver"
          ? "conducteurs"
          : roleFilter === "passenger"
            ? "passagers"
            : roleFilter === "verified_passenger"
              ? "passagers-kyc"
              : "tous";
      downloadBlob(
        blob,
        `utilisateurs-zwanga-${suffix}-${new Date().toISOString().slice(0, 10)}.xls`
      );
    } catch (error) {
      setExportError(
        getApiErrorMessage(error, "Impossible d'exporter les utilisateurs.")
      );
    }
  };

  return (
    <div className={shared.page}>
      <section className={shared.section}>
        <div className={shared.sectionHeader}>
          <div>
            <h1>Utilisateurs</h1>
            <p className={shared.filterSummary}>
              {total} compte{total > 1 ? "s" : ""} · {segmentLabel[roleFilter]}
              {vehicleType ? ` · ${vehicleTypeLabel[vehicleType]}` : ""}
              {statusFilter ? ` · ${statusLabel[statusFilter]}` : ""}
              {periodLabel ? ` · ${periodLabel}` : ""}
            </p>
          </div>
          <div className={shared.toolbar}>
            <div className={shared.filterField}>
              <label className={shared.filterLabel} htmlFor="users-search">
                Rechercher une personne
              </label>
              <input
                id="users-search"
                className={shared.filterSearch}
                placeholder="Nom, email ou téléphone"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className={shared.filterField}>
              <label className={shared.filterLabel} htmlFor="users-segment">
                Filtrer par profil
              </label>
              <select
                id="users-segment"
                value={roleFilter}
                onChange={(event) =>
                  handleRoleFilterChange(event.target.value as AdminUserRoleFilter | "all")
                }
              >
                <option value="all">{segmentLabel.all}</option>
                <option value="driver">{segmentLabel.driver}</option>
                <option value="passenger">{segmentLabel.passenger}</option>
                <option value="verified_passenger">
                  {segmentLabel.verified_passenger}
                </option>
              </select>
            </div>
            <div className={shared.filterField}>
              <label className={shared.filterLabel} htmlFor="users-status">
                Statut du compte
              </label>
              <select
                id="users-status"
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value as UserStatus | "");
                  setPage(1);
                }}
              >
                <option value="">Tous les statuts</option>
                {statusFilterOptions.map((status) => (
                  <option key={status} value={status}>
                    {statusLabel[status]}
                  </option>
                ))}
              </select>
            </div>
            <div className={shared.filterField}>
              <label className={shared.filterLabel} htmlFor="users-sort">
                Trier par
              </label>
              <select
                id="users-sort"
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as UserSort);
                  setPage(1);
                }}
              >
                {(Object.keys(sortLabel) as UserSort[]).map((key) => (
                  <option key={key} value={key}>
                    {sortLabel[key]}
                  </option>
                ))}
              </select>
            </div>
            <div className={shared.filterField}>
              <label className={shared.filterLabel} htmlFor="users-vehicle-type">
                Type de véhicule
              </label>
              <select
                id="users-vehicle-type"
                value={vehicleType}
                onChange={(event) => {
                  setVehicleType(event.target.value as AdminVehicleTypeFilter | "");
                  setPage(1);
                }}
              >
                <option value="">Tous les véhicules</option>
                {(Object.keys(vehicleTypeLabel) as AdminVehicleTypeFilter[]).map(
                  (type) => (
                    <option key={type} value={type}>
                      {vehicleTypeLabel[type]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className={shared.filterField}>
              <label className={shared.filterLabel} htmlFor="users-registered-from">
                Enregistré du
              </label>
              <input
                id="users-registered-from"
                type="date"
                value={registeredFrom}
                max={registeredTo || undefined}
                onChange={(event) => {
                  setRegisteredFrom(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className={shared.filterField}>
              <label className={shared.filterLabel} htmlFor="users-registered-to">
                au
              </label>
              <input
                id="users-registered-to"
                type="date"
                value={registeredTo}
                min={registeredFrom || undefined}
                onChange={(event) => {
                  setRegisteredTo(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            {search || roleFilter !== "all" || vehicleType || statusFilter || registeredFrom || registeredTo ? (
              <button
                type="button"
                className={shared.secondaryButton}
                onClick={() => {
                  setSearch("");
                  setVehicleType("");
                  setStatusFilter("");
                  setSort("recent");
                  setRegisteredFrom("");
                  setRegisteredTo("");
                  handleRoleFilterChange("all");
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Réinitialiser
              </button>
            ) : null}
            <button
              type="button"
              className={shared.primaryButton}
              onClick={handleExport}
              disabled={isExporting || registrationRangeInvalid || searchPending}
              aria-describedby="users-export-help"
            >
              <Download size={16} style={{ marginRight: 8 }} />
              {isExporting ? "Export complet en cours..." : "Exporter tous les résultats (XLS)"}
            </button>
          </div>
        </div>

        <p id="users-export-help" className={shared.helpText}>
          <Info size={16} aria-hidden="true" />
          <span>
            Un compte est « conducteur » seulement si son KYC est validé et
            qu’un véhicule actif est enregistré. « Suspendre » bloque la
            connexion, « Réactiver » la rétablit. Les dates portent sur le jour
            d’enregistrement du compte, à Kinshasa. L’export XLS inclut tous les
            résultats correspondant aux filtres actifs, sur toutes les pages,
            dans le même ordre que la liste.
          </span>
        </p>

        {registrationRangeInvalid ? (
          <p className={shared.errorText} role="alert">
            La date de début doit être antérieure ou égale à la date de fin.
          </p>
        ) : null}

        {exportError ? (
          <p className={shared.errorText} role="alert">
            {exportError}
          </p>
        ) : null}

        {usersError && !registrationRangeInvalid ? (
          <p className={shared.errorText} role="alert">
            {getApiErrorMessage(usersError, "Impossible de charger les utilisateurs.")}
            <button type="button" className={shared.secondaryButton} onClick={() => refetch()} disabled={isFetching}>
              Réessayer
            </button>
          </p>
        ) : null}

        {actionError ? (
          <p className={shared.errorText} role="alert">
            {actionError}
          </p>
        ) : null}

        <div className={shared.tableWrapper}>
          <table className={shared.table}>
            <thead>
              <tr>
                <th>Utilisateur</th>
                <th>Contact</th>
                <th>Conducteur</th>
                <th>Statut</th>
                <th>Enregistré le</th>
                <th>Dernière connexion</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody key={`${roleFilter}-${vehicleType}-${registeredFrom}-${registeredTo}-${page}`}>
              {users.length === 0 && isFetching ? (
                <SkeletonRows columns={7} />
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <p className={shared.emptyState}>
                      {registrationRangeInvalid
                          ? "Corrigez la période d’enregistrement pour afficher les comptes."
                          : registeredFrom || registeredTo
                            ? "Aucun utilisateur enregistré sur cette période."
                            : "Aucun utilisateur ne correspond à cette recherche. Effacez le texte saisi ou repassez sur « Tous les utilisateurs »."}
                    </p>
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>
                      {user.firstName} {user.lastName}
                    </strong>
                  </td>
                  <td>
                    <div>{user.email ?? "—"}</div>
                    <small style={{ color: "var(--color-text-muted)" }}>
                      {user.phone}
                    </small>
                  </td>
                  <td>
                    <span
                      className={
                        user.isQualifiedDriver
                          ? `${shared.badge} ${shared.badgeSuccess}`
                          : `${shared.badge} ${shared.badgeWarning}`
                      }
                    >
                      {user.isQualifiedDriver ? "Oui" : "Non"}
                    </span>
                    {user.driverCategory ? (
                      <div>
                        <small style={{ color: "var(--color-text-muted)" }} title="Activité déclarée par le conducteur, non certifiée">
                          {DRIVER_CATEGORY_LABEL[user.driverCategory] ?? user.driverCategory}
                        </small>
                      </div>
                    ) : null}
                    {user.role === "driver" && !user.isQualifiedDriver ? (
                      <div>
                        <small style={{ color: "var(--color-text-muted)" }}>
                          Profil déclaré: conducteur
                        </small>
                      </div>
                    ) : user.role === "admin" ||
                      user.role === "super_admin" ||
                      user.role === "marketer" || user.role === "marketing_manager" ? (
                      <div>
                        <small style={{ color: "var(--color-text-muted)" }}>
                          {roleLabel[user.role]}
                        </small>
                      </div>
                    ) : null}
                  </td>
                  <td>
                    <span className={statusClass(user.status)}>
                      {statusLabel[user.status] ?? user.status}
                    </span>
                  </td>
                  <td>{formatRecordedAt(user.createdAt)}</td>
                  <td>
                    {user.lastLoginAt
                      ? new Intl.DateTimeFormat("fr-CD", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(user.lastLoginAt))
                      : "—"}
                  </td>
                  <td>
                    <div className={shared.rowActions}>
                      <a
                        href={
                          user.id
                            ? `/users?fiche=${encodeURIComponent(user.id)}`
                            : "/users"
                        }
                        className={shared.secondaryButton}
                      >
                        Voir la fiche
                      </a>
                      {user.status === "suspended" ? (
                        <button
                          type="button"
                          className={shared.primaryButton}
                          onClick={() => handleActivate(user)}
                          disabled={isActivating}
                        >
                          Réactiver
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={shared.dangerButton}
                          onClick={() => handleSuspend(user)}
                          disabled={isSuspending}
                        >
                          Suspendre
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className={shared.pagination}>
          <form className={shared.paginationButtons} onSubmit={(event) => {
            event.preventDefault();
            const nextLimit = Number(pageSizeInput);
            if (!Number.isInteger(nextLimit) || nextLimit < 1 || nextLimit > 200) return;
            setLimit(nextLimit);
            setPageSizeInput(String(nextLimit));
            setPage(1);
          }}>
            <label className={shared.filterLabel} htmlFor="users-page-size">Éléments par page (1 à 200)</label>
            <input id="users-page-size" type="number" min={1} max={200} step={1} required
              value={pageSizeInput} onChange={(event) => setPageSizeInput(event.target.value)} />
            <button type="submit" className={shared.secondaryButton}
              disabled={isFetching || pageSizeInput === String(limit)}>Appliquer</button>
          </form>
          <p className={shared.paginationInfo}>
            Page {page} sur {totalPages} · {total} résultat
            {total > 1 ? "s" : ""} pour « {segmentLabel[roleFilter]} »
            {periodLabel ? ` · ${periodLabel}` : ""}
          </p>
          <div className={shared.paginationButtons}>
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
              disabled={page === 1 || isFetching}
            >
              Page précédente
            </button>
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={() => setPage((prev) => prev + 1)}
              disabled={isFetching || page >= totalPages}
            >
              Page suivante
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={null}>
      <UsersPageContent />
    </Suspense>
  );
}
