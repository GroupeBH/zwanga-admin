"use client";

/**
 * Recherche globale de la barre du haut.
 * - Personnes : liste des utilisateurs (nom, e-mail, téléphone) et GET /admin/search (téléphone).
 * - Trajets, paiements, tickets : GET /admin/search (identifiant de trajet, référence de
 *   paiement, identifiant ou objet de ticket), 10 résultats au plus par type.
 */

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { CreditCard, LifeBuoy, Route, Search, UserRound } from "lucide-react";

import { StatsError } from "@/app/components/stats/StatsKit";
import {
  PAYMENT_STATUS_LABEL,
  TRIP_STATUS_LABEL,
  formatCount,
  useAdminSearchQuery,
} from "@/lib/features/analytics/analyticsApi";
import { formatMoney } from "@/lib/features/finance/format";
import { useGetUsersQuery } from "@/lib/features/users/usersApi";
import { useUrlState } from "@/lib/utils/useUrlState";

import shared from "../styles/page.module.css";
import styles from "./search.module.css";

const MIN = 2;
const MAX = 160;
const TICKET_STATUS_LABEL: Record<string, string> = {
  open: "Ouvert",
  in_progress: "En cours",
  waiting_user: "En attente de l'utilisateur",
  resolved: "Résolu",
  closed: "Fermé",
};
const USER_STATUS_LABEL: Record<string, string> = { active: "Actif", inactive: "Inactif", suspended: "Suspendu", pending_kyc: "Identité à vérifier" };

const fullName = (u: { firstName?: string | null; lastName?: string | null }) =>
  `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || "Sans nom";
const day = (value: string) =>
  new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export default function SearchPage() {
  const [q, setQ] = useUrlState<string>("q", "");
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);

  const term = q.trim();
  const ready = term.length >= MIN && term.length <= MAX;
  const people = useGetUsersQuery({ page: 1, limit: 6, search: term }, { skip: !ready });
  const global = useAdminSearchQuery(term, { skip: !ready });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setQ(draft.trim());
  };

  // Les deux sources se recoupent sur le téléphone : une personne n'apparaît qu'une fois.
  const peopleRows = (() => {
    const rows = new Map<string, { id: string; name: string; phone: string; detail: string }>();
    for (const u of people.data?.users ?? [])
      rows.set(u.id, { id: u.id, name: fullName(u), phone: u.phone, detail: [u.isDriver ? "Conducteur" : "Passager", u.email].filter(Boolean).join(" · ") });
    for (const u of global.data?.users.items ?? [])
      if (!rows.has(u.id)) rows.set(u.id, { id: u.id, name: fullName(u), phone: u.phone, detail: USER_STATUS_LABEL[u.status] ?? u.status });
    return [...rows.values()];
  })();
  const peopleTotal = Math.max(people.data?.total ?? 0, global.data?.users.total ?? 0, peopleRows.length);
  const loading = ready && (people.isFetching || global.isFetching);
  const nothing =
    ready && !loading && !people.error && !global.error && peopleRows.length === 0 &&
    !global.data?.trips.total && !global.data?.payments.total && !global.data?.tickets.total;

  return (
    <div className={shared.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <Search size={24} aria-hidden="true" />
          Recherche
        </h1>
        <form className={styles.form} onSubmit={submit} role="search">
          <label htmlFor="global-search" className={styles.srOnly}>
            Rechercher
          </label>
          <Search size={18} aria-hidden="true" className={styles.formIcon} />
          <input
            id="global-search"
            type="search"
            autoFocus
            maxLength={MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Nom, téléphone, identifiant de trajet, référence de paiement, ticket…"
          />
          <button type="submit" className={shared.primaryButton}>
            Rechercher
          </button>
        </form>
        <p className={styles.hint}>
          Les trajets se trouvent par leur identifiant, les paiements par leur référence Zwanga ou prestataire, les tickets par leur identifiant ou leur objet.
        </p>
      </header>

      {!term ? (
        <p className={shared.emptyState}>Saisissez au moins {MIN} caractères.</p>
      ) : !ready ? (
        <p className={shared.emptyState}>Recherche : {MIN} à {MAX} caractères.</p>
      ) : (
        <>
          <p className={styles.status} aria-live="polite">
            {loading ? "Recherche en cours…" : nothing ? `Aucun résultat pour « ${term} ».` : `Résultats pour « ${term} »`}
          </p>
          {global.error && <StatsError error={global.error} onRetry={global.refetch} what="la recherche dans les trajets, paiements et tickets" />}

          <div className={styles.results}>
            <ResultGroup
              icon={<UserRound size={18} aria-hidden="true" />}
              title="Personnes"
              total={peopleTotal}
              shown={peopleRows.length}
              more={peopleTotal > peopleRows.length ? { href: `/users?q=${encodeURIComponent(term)}`, label: "Voir tous dans Utilisateurs" } : undefined}
              error={people.error ? "Impossible de rechercher dans les utilisateurs." : undefined}
            >
              {peopleRows.map((u) => (
                <li key={u.id}>
                  <Link href={`/users?fiche=${encodeURIComponent(u.id)}`} className={styles.row}>
                    <span className={styles.rowMain}>
                      <strong>{u.name}</strong>
                      <span>{u.detail}</span>
                    </span>
                    <span className={styles.rowSide}>{u.phone}</span>
                  </Link>
                </li>
              ))}
            </ResultGroup>

            {global.data && (
              <>
                <ResultGroup icon={<Route size={18} aria-hidden="true" />} title="Trajets" total={global.data.trips.total} shown={global.data.trips.items.length}>
                  {global.data.trips.items.map((t) => (
                    <li key={t.id}>
                      <Link href={`/trips?fiche=${encodeURIComponent(t.id)}`} className={styles.row}>
                        <span className={styles.rowMain}>
                          <strong>
                            {t.departureLocation} → {t.arrivalLocation}
                          </strong>
                          <span>
                            {TRIP_STATUS_LABEL[t.status] ?? t.status} · départ le {day(t.departureDate)}
                          </span>
                        </span>
                        <code className={styles.rowSide}>{t.id.slice(0, 8)}</code>
                      </Link>
                    </li>
                  ))}
                </ResultGroup>

                <ResultGroup icon={<CreditCard size={18} aria-hidden="true" />} title="Paiements" total={global.data.payments.total} shown={global.data.payments.items.length}>
                  {global.data.payments.items.map((p) => (
                    <li key={p.id}>
                      <Link href={`/payments?q=${encodeURIComponent(p.reference)}`} className={styles.row}>
                        <span className={styles.rowMain}>
                          <strong>{formatMoney(Number(p.amount), p.currency)}</strong>
                          <span>{PAYMENT_STATUS_LABEL[p.status] ?? p.status}</span>
                        </span>
                        <code className={styles.rowSide}>{p.reference}</code>
                      </Link>
                    </li>
                  ))}
                </ResultGroup>

                <ResultGroup icon={<LifeBuoy size={18} aria-hidden="true" />} title="Tickets d'assistance" total={global.data.tickets.total} shown={global.data.tickets.items.length}>
                  {global.data.tickets.items.map((t) => (
                    <li key={t.id}>
                      <Link href={`/support?ticket=${encodeURIComponent(t.id)}`} className={styles.row}>
                        <span className={styles.rowMain}>
                          <strong>{t.subject}</strong>
                          <span>
                            {TICKET_STATUS_LABEL[t.status] ?? t.status} · reçu le {day(t.createdAt)}
                          </span>
                        </span>
                        <code className={styles.rowSide}>{t.id.slice(0, 8)}</code>
                      </Link>
                    </li>
                  ))}
                </ResultGroup>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ResultGroup({
  icon,
  title,
  total,
  shown,
  more,
  error,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  total: number;
  shown: number;
  more?: { href: string; label: string };
  error?: string;
  children: React.ReactNode;
}) {
  if (!error && total === 0) return null;
  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <h2 className={styles.h2}>
          {icon}
          {title}
          <span className={styles.count}>{formatCount(total)}</span>
        </h2>
        {more && (
          <Link href={more.href} className={shared.textLink}>
            {more.label}
          </Link>
        )}
      </div>
      {error ? <p className={shared.errorText}>{error}</p> : <ul className={styles.list}>{children}</ul>}
      {!error && total > shown && !more && (
        <p className={styles.more}>
          {formatCount(shown)} premiers résultats sur {formatCount(total)} : précisez la recherche.
        </p>
      )}
    </section>
  );
}
