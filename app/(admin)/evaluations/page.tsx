"use client";

/**
 * Évaluations — notes réellement laissées après les trajets (1 à 5) et fiabilité
 * des conducteurs, calculées par zwanga-backend (GET /admin/ratings/stats).
 * Plus de « note estimée » déduite du taux de complétion.
 */

import Link from "next/link";
import { AlertTriangle, Award, CheckCircle2, MessageSquareWarning, Star, XCircle } from "lucide-react";

import {
  Definition,
  PeriodPicker,
  StatTile,
  StatsError,
  TileGrid,
  TilesSkeleton,
  usePeriod,
} from "@/app/components/stats/StatsKit";
import {
  driverName,
  formatCount,
  formatRate,
  formatRating,
  periodLabel,
  share,
  useGetRatingStatsQuery,
  type TripDriverRow,
} from "@/lib/features/analytics/analyticsApi";
import { useGetReportsQuery } from "@/lib/features/reports/reportsApi";

import shared from "../styles/page.module.css";
import styles from "./evaluations.module.css";

const REASON_LABEL: Record<string, string> = {
  inappropriate_behavior: "Comportement inapproprié",
  harassment: "Harcèlement",
  safety_concern: "Sécurité",
  fraud: "Fraude",
  other: "Autre",
};
const REPORT_STATUS_LABEL: Record<string, string> = {
  pending: "À traiter",
  under_review: "En cours",
  resolved: "Résolu",
  dismissed: "Classé",
};
const reportBadge = (status: string) =>
  status === "resolved"
    ? `${shared.badge} ${shared.badgeSuccess}`
    : status === "pending"
      ? `${shared.badge} ${shared.badgeDanger}`
      : `${shared.badge} ${shared.badgeWarning}`;

/** Repères de suivi, appliqués par l'équipe de modération. */
const LOW_RATING = 3.5;
const MIN_RATINGS = 3;
const HIGH_CANCELLATION = 25;

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));

function Stars({ value, size = 16 }: { value: number | null; size?: number }) {
  const rounded = value === null ? 0 : Math.round(value * 2) / 2;
  return (
    <span className={styles.stars} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} className={i <= rounded ? styles.starOn : i - 0.5 === rounded ? styles.starHalf : styles.starOff} />
      ))}
    </span>
  );
}

function DriverFlag({ row }: { row: TripDriverRow }) {
  const cancelShare = share(row.cancelled, row.total);
  if (row.averageRating !== null && row.ratingCount >= MIN_RATINGS && row.averageRating < LOW_RATING)
    return (
      <span className={`${styles.flag} ${styles.flagBad}`}>
        <AlertTriangle size={14} aria-hidden="true" />
        Note faible
      </span>
    );
  if (row.total >= 4 && cancelShare !== null && cancelShare > HIGH_CANCELLATION)
    return (
      <span className={`${styles.flag} ${styles.flagWarn}`}>
        <AlertTriangle size={14} aria-hidden="true" />
        Annulations élevées
      </span>
    );
  if (row.ratingCount === 0) return <span className={styles.flagNone}>Pas encore noté</span>;
  return (
    <span className={`${styles.flag} ${styles.flagGood}`}>
      <CheckCircle2 size={14} aria-hidden="true" />
      Rien à signaler
    </span>
  );
}

export default function EvaluationsPage() {
  const [period, setPeriod] = usePeriod("30d");
  const { data, error, isFetching, isLoading, refetch } = useGetRatingStatsQuery(period.range);
  const pending = useGetReportsQuery({ status: "pending", page: 1, limit: 1 });
  const recent = useGetReportsQuery({ page: 1, limit: 5 });

  const distribution = data ? [...data.distribution].sort((a, b) => b.rating - a.rating) : [];
  const maxCount = Math.max(1, ...distribution.map((d) => d.count));

  return (
    <div className={shared.page}>
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>
            <Star size={24} aria-hidden="true" />
            Évaluations
          </h1>
          <p className={styles.subtitle}>
            Notes de 1 à 5 réellement laissées après les trajets, et fiabilité des conducteurs. Aucune note n&apos;est estimée.
          </p>
        </div>
        <PeriodPicker value={period} onChange={setPeriod} />
      </header>

      {error && !data ? (
        <StatsError error={error} onRetry={refetch} what="les notes" />
      ) : !data ? (
        <TilesSkeleton />
      ) : (
        <>
          <p className={styles.periodLabel} aria-live="polite">
            {periodLabel(data.period)}
            {isFetching && !isLoading && <span className={styles.busy}> · mise à jour…</span>}
          </p>
          {error && <StatsError error={error} onRetry={refetch} what="la période choisie" />}

          <section className={`${shared.section} ${styles.summary}`} aria-label="Notes reçues sur la période">
            <div className={styles.average}>
              <span className={styles.averageLabel}>Note moyenne</span>
              <strong className={styles.averageValue}>
                {formatRating(data.averageRating)}
                <span>/ 5</span>
              </strong>
              <Stars value={data.averageRating} size={20} />
              <span className={styles.averageHint}>
                {data.total === 0 ? "Aucune note reçue sur la période" : `sur ${formatCount(data.total)} note${data.total > 1 ? "s" : ""} reçue${data.total > 1 ? "s" : ""}`}
              </span>
            </div>
            <div className={styles.distribution}>
              <h2 className={styles.h2}>Répartition des notes</h2>
              <ul className={styles.distList}>
                {distribution.map((d) => (
                  <li key={d.rating}>
                    <span className={styles.distLabel}>
                      {d.rating} <Star size={13} className={styles.starOn} aria-hidden="true" />
                    </span>
                    <span className={styles.distTrack} aria-hidden="true">
                      <span className={styles.distFill} style={{ width: `${(d.count / maxCount) * 100}%` }} />
                    </span>
                    <b>{formatCount(d.count)}</b>
                    <small>{formatRate(share(d.count, data.total))}</small>
                  </li>
                ))}
              </ul>
              <Definition>Toutes les notes créées sur la période, quel que soit le compte noté (conducteur ou passager).</Definition>
            </div>
          </section>

          <TileGrid>
            <StatTile icon={<CheckCircle2 size={16} aria-hidden="true" />} label="Taux de complétion" value={formatRate(data.trips.completionRate)} hint={`${formatCount(data.trips.byStatus.completed)} trajets terminés sur ${formatCount(data.trips.total)}`} />
            <StatTile icon={<XCircle size={16} aria-hidden="true" />} label="Taux d'annulation" value={formatRate(data.trips.cancellationRate)} hint={`${formatCount(data.trips.byStatus.cancelled)} trajets annulés`} />
            <StatTile
              icon={<MessageSquareWarning size={16} aria-hidden="true" />}
              label="Signalements à traiter"
              value={pending.error ? "—" : formatCount(pending.data?.total ?? null)}
              hint={<Link href="/reports" className={shared.textLink}>Ouvrir les signalements</Link>}
            />
          </TileGrid>

          <section className={shared.section}>
            <div className={shared.sectionHeader}>
              <div>
                <h2 className={`${styles.h2} ${styles.withIcon}`}>
                  <Award size={18} aria-hidden="true" />
                  Conducteurs les plus actifs
                </h2>
                <p className={styles.sectionHint}>
                  10 conducteurs ayant terminé le plus de trajets créés sur la période, puis classés par note moyenne.
                </p>
              </div>
            </div>
            {data.trips.drivers.length === 0 ? (
              <p className={shared.emptyState}>Aucun trajet publié sur la période.</p>
            ) : (
              <div className={shared.tableWrapper}>
                <table className={shared.table}>
                  <thead>
                    <tr>
                      <th className={styles.rank}>#</th>
                      <th>Conducteur</th>
                      <th className={styles.num}>Trajets</th>
                      <th className={styles.num}>Terminés</th>
                      <th className={styles.num}>Annulés</th>
                      <th>Note moyenne</th>
                      <th>Repère</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.trips.drivers.map((row, index) => (
                      <tr key={row.driverId}>
                        <td className={styles.rank}>{index + 1}</td>
                        <td>
                          <Link href={`/users?fiche=${encodeURIComponent(row.driverId)}`} className={shared.textLink}>
                            {driverName(row)}
                          </Link>
                        </td>
                        <td className={styles.num}>{formatCount(row.total)}</td>
                        <td className={styles.num}>{formatCount(row.completed)}</td>
                        <td className={styles.num}>
                          {formatCount(row.cancelled)}
                          <small className={styles.muted}> · {formatRate(share(row.cancelled, row.total))}</small>
                        </td>
                        <td>
                          {row.averageRating === null ? (
                            <span className={styles.muted}>Aucune note</span>
                          ) : (
                            <span className={styles.ratingCell}>
                              <b>{formatRating(row.averageRating)}</b>
                              <Stars value={row.averageRating} size={13} />
                              <small className={styles.muted}>{formatCount(row.ratingCount)} note{row.ratingCount > 1 ? "s" : ""}</small>
                            </span>
                          )}
                        </td>
                        <td>
                          <DriverFlag row={row} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Definition>
              Note moyenne : notes reçues comme conducteur sur ces trajets, sans les notes qu&apos;il a lui-même données. Repères : note inférieure à {formatRating(LOW_RATING)} sur au moins {MIN_RATINGS} notes, ou plus de {HIGH_CANCELLATION} % d&apos;annulations sur au moins 4 trajets.
            </Definition>
          </section>
        </>
      )}

      <section className={shared.section}>
        <div className={shared.sectionHeader}>
          <div>
            <h2 className={styles.h2}>Signalements récents</h2>
            <p className={styles.sectionHint}>Les 5 derniers reçus, tous statuts confondus.</p>
          </div>
          <Link href="/reports" className={shared.secondaryButton}>
            Voir tous les signalements
          </Link>
        </div>
        {recent.isLoading ? (
          <p className={shared.emptyState}>Chargement des signalements…</p>
        ) : recent.error ? (
          <p className={shared.errorText} role="alert">
            Impossible de charger les signalements récents.
          </p>
        ) : !recent.data?.reports?.length ? (
          <p className={shared.emptyState}>Aucun signalement pour l&apos;instant.</p>
        ) : (
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Personne signalée</th>
                  <th>Signalée par</th>
                  <th>Motif</th>
                  <th>Trajet</th>
                  <th>Statut</th>
                  <th>Reçu le</th>
                </tr>
              </thead>
              <tbody>
                {recent.data.reports.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <strong>
                        {report.reportedUser
                          ? `${report.reportedUser.firstName} ${report.reportedUser.lastName}`.trim()
                          : `Compte désactivé (réf. ${report.reportedUserId.slice(0, 8)})`}
                      </strong>
                    </td>
                    <td>
                      {report.reporter
                        ? `${report.reporter.firstName} ${report.reporter.lastName}`.trim()
                        : `Compte désactivé (réf. ${report.reporterId.slice(0, 8)})`}
                    </td>
                    <td>{REASON_LABEL[report.reason] ?? report.reason}</td>
                    <td className={shared.mutedText}>{report.tripRoute ?? "—"}</td>
                    <td>
                      <span className={reportBadge(report.status)}>{REPORT_STATUS_LABEL[report.status] ?? report.status}</span>
                    </td>
                    <td className={shared.mutedText}>{formatDate(report.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={shared.section}>
        <h2 className={styles.h2}>Repères de suivi de l&apos;équipe</h2>
        <p className={styles.sectionHint}>
          Ces seuils aident l&apos;équipe de modération à décider quoi examiner en premier. Le back-office ne déclenche aucune sanction à partir d&apos;eux.
        </p>
        <ul className={styles.guides}>
          <li>
            <AlertTriangle size={16} aria-hidden="true" className={styles.guideIconBad} />
            <div>
              <strong>Note inférieure à 3,5 sur au moins 3 notes</strong>
              <span>Examiner les avis et les signalements du conducteur, puis le contacter.</span>
            </div>
          </li>
          <li>
            <AlertTriangle size={16} aria-hidden="true" className={styles.guideIconWarn} />
            <div>
              <strong>Plus de 25 % d&apos;annulations</strong>
              <span>Vérifier les motifs d&apos;annulation et proposer un entretien.</span>
            </div>
          </li>
          <li>
            <MessageSquareWarning size={16} aria-hidden="true" className={styles.guideIconWarn} />
            <div>
              <strong>3 signalements ou plus en attente pour une même personne</strong>
              <span>Traiter le dossier en priorité, sous 48 heures.</span>
            </div>
          </li>
        </ul>
      </section>
    </div>
  );
}
