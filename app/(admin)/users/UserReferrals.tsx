"use client";
import Link from "next/link";
import { useState } from "react";
import {
  useGetUserReferralsQuery,
  useExportUserReferralsMutation,
  type UserReferralsFilters,
} from "@/lib/features/users/usersApi";
import { downloadBlob } from "@/lib/utils/downloadBlob";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import shared from "../styles/page.module.css";

const ROLE_LABELS = {
  driver: "Conducteur",
  passenger: "Passager",
  admin: "Administrateur",
  super_admin: "Super administrateur",
  marketer: "Marketeur",
  marketing_manager: "Responsable marketing",
};
const STATUS_LABELS = {
  active: "Actif",
  inactive: "Désactivé",
  suspended: "Suspendu",
  pending_kyc: "En vérification",
};
const date = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("fr-CD", {
        timeZone: "Africa/Kinshasa",
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";

export default function UserReferrals({ userId }: { userId: string }) {
  const [role, setRole] = useState<UserReferralsFilters["role"] | "">("");
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const [page, setPage] = useState(1),
    [limit, setLimit] = useState(25);
  const [exportError, setExportError] = useState("");
  const invalidRange = Boolean(from && to && from > to);
  const filters: UserReferralsFilters = {
    role: role || undefined,
    registeredFrom: from || undefined,
    registeredTo: to || undefined,
  };
  const query = useGetUserReferralsQuery(
    { userId, ...filters, page, limit },
    { skip: invalidRange, refetchOnMountOrArgChange: true },
  );
  const data = invalidRange ? undefined : query.currentData;
  const [exportReferrals, exporting] = useExportUserReferralsMutation();
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / limit));
  const exportAll = async () => {
    setExportError("");
    try {
      const blob = await exportReferrals({ userId, ...filters }).unwrap();
      downloadBlob(
        blob,
        `filleuls-zwanga-${userId}-${new Date().toISOString().slice(0, 10)}.xls`,
      );
    } catch (error) {
      setExportError(
        getApiErrorMessage(error, "Impossible d’exporter les filleuls."),
      );
    }
  };
  return (
    <section
      className={shared.section}
      aria-label="Filleuls de cet utilisateur"
      aria-busy={query.isFetching}
    >
      <div className={shared.sectionHeader}>
        <div>
          <h2>Filleuls</h2>
          <p className={shared.filterSummary}>
            {data
              ? `${data.total} personne(s) parrainée(s) par ce compte`
              : "Personnes parrainées par ce compte"}
          </p>
        </div>
        <button
          type="button"
          className={shared.primaryButton}
          onClick={exportAll}
          disabled={invalidRange || exporting.isLoading}
        >
          {exporting.isLoading
            ? "Export complet en cours…"
            : "Exporter les filleuls (XLS)"}
        </button>
      </div>
      <div className={shared.toolbar}>
        <div className={shared.filterField}>
          <label className={shared.filterLabel} htmlFor="referrals-role">
            Rôle du compte
          </label>
          <select
            id="referrals-role"
            value={role}
            onChange={(event) => {
              setRole(event.target.value as typeof role);
              setPage(1);
            }}
          >
            <option value="">Tous les rôles</option>
            {Object.entries(ROLE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className={shared.filterField}>
          <label className={shared.filterLabel} htmlFor="referrals-from">
            Compte créé du
          </label>
          <input
            id="referrals-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className={shared.filterField}>
          <label className={shared.filterLabel} htmlFor="referrals-to">
            Compte créé au
          </label>
          <input
            id="referrals-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className={shared.filterField}>
          <label className={shared.filterLabel} htmlFor="referrals-limit">
            Filleuls par page
          </label>
          <select
            id="referrals-limit"
            value={limit}
            onChange={(event) => {
              setLimit(Number(event.target.value));
              setPage(1);
            }}
          >
            {[10, 25, 50, 100, 200].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>
        {(role || from || to) && (
          <button
            type="button"
            className={shared.secondaryButton}
            onClick={() => {
              setRole("");
              setFrom("");
              setTo("");
              setPage(1);
            }}
          >
            Réinitialiser les filtres
          </button>
        )}
      </div>
      <p className={shared.helpText}>
        Les dates portent sur la création du compte du filleul (heure de
        Kinshasa), pas sur la date du parrainage. L’export contient tous les
        résultats filtrés.
      </p>
      {invalidRange && (
        <p role="alert" className={shared.errorText}>
          La date de début doit être antérieure ou égale à la date de fin.
        </p>
      )}
      {exportError && (
        <p role="alert" className={shared.errorText}>
          {exportError}
        </p>
      )}
      {query.error && !invalidRange && (
        <p role="alert" className={shared.errorText}>
          {getApiErrorMessage(
            query.error,
            "Impossible de charger les filleuls.",
          )}
          <button
            type="button"
            className={shared.secondaryButton}
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            Réessayer
          </button>
        </p>
      )}
      {query.isFetching && <p role="status">Chargement des filleuls…</p>}
      {data && (
        <>
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Filleul</th>
                  <th>Contact</th>
                  <th>Rôle du compte</th>
                  <th>Statut</th>
                  <th>Création du compte</th>
                  <th>Parrainé le</th>
                </tr>
              </thead>
              <tbody>
                {data.items.length ? (
                  data.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Link
                          href={`/users?fiche=${encodeURIComponent(item.user.id)}`}
                          className={shared.textLink}
                        >
                          {item.user.firstName} {item.user.lastName}
                        </Link>
                      </td>
                      <td>
                        {item.user.phone ?? "—"}
                        <br />
                        {item.user.email ?? "—"}
                      </td>
                      <td>{ROLE_LABELS[item.user.role] ?? item.user.role}</td>
                      <td>
                        <span className={`${shared.badge} ${item.user.status === "active" ? shared.badgeSuccess : item.user.status === "pending_kyc" ? shared.badgeWarning : shared.badgeDanger}`}>
                          {STATUS_LABELS[item.user.status] ?? item.user.status}
                        </span>
                      </td>
                      <td>{date(item.user.createdAt)}</td>
                      <td>{date(item.referredAt)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6}>
                      Aucun filleul ne correspond à ces filtres.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className={shared.pagination}>
            <p className={shared.paginationInfo}>
              Page {page} sur {pages} · {data.total} filleul(s)
            </p>
            <div className={shared.paginationButtons}>
              <button
                type="button"
                className={shared.secondaryButton}
                disabled={query.isFetching || page === 1}
                onClick={() => setPage((previous) => previous - 1)}
              >
                Page précédente
              </button>
              <button
                type="button"
                className={shared.secondaryButton}
                disabled={query.isFetching || page >= pages}
                onClick={() => setPage((previous) => previous + 1)}
              >
                Page suivante
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
