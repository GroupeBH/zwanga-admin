"use client";

/**
 * Promotions et fidélisation — activité des conducteurs et récompenses réellement
 * enregistrées (parrainage, fidélité), calculées par zwanga-backend
 * (GET /admin/promotions/stats). Les anciens codes promo et niveaux de fidélité
 * de démonstration sont retirés : aucun programme de ce type n'existe côté serveur.
 */

import Link from "next/link";
import { Coins, Gift, Info, Tag, TrendingUp, UserPlus, Users } from "lucide-react";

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
  REFERRAL_SOURCE_LABEL,
  REFERRAL_STATUS_LABEL,
  formatCount,
  periodLabel,
  useGetPromotionStatsQuery,
  type PromotionStats,
} from "@/lib/features/analytics/analyticsApi";
import { formatMoney, formatTokens } from "@/lib/features/finance/format";

import shared from "../styles/page.module.css";
import styles from "./promotions.module.css";

const oneDecimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const STATUS_ORDER = ["available", "pending", "reversed"] as const;

function ReferralSummary({ rows }: { rows: PromotionStats["referralRewards"] }) {
  const byStatus = STATUS_ORDER.map((status) => {
    const items = rows.filter((r) => r.status === status);
    return { status, count: items.reduce((sum, r) => sum + r.count, 0), tokens: items.reduce((sum, r) => sum + Number(r.tokens), 0) };
  });
  return (
    <div className={styles.statusRow}>
      {byStatus.map((s) => (
        <div key={s.status} className={`${styles.statusCard} ${styles[s.status]}`}>
          <span className={styles.statusLabel}>{REFERRAL_STATUS_LABEL[s.status]}</span>
          <strong>{formatCount(s.count)}</strong>
          <span className={styles.statusHint}>{formatTokens(s.tokens)}</span>
        </div>
      ))}
    </div>
  );
}

export default function PromotionsPage() {
  const [period, setPeriod] = usePeriod("30d");
  const { data, error, isLoading, isFetching, refetch } = useGetPromotionStatsQuery(period.range);

  return (
    <div className={shared.page}>
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>
            <Gift size={24} aria-hidden="true" />
            Promotions et fidélisation
          </h1>
          <p className={styles.subtitle}>
            Activité des conducteurs et récompenses réellement créditées sur la période : parrainage et fidélité.
          </p>
        </div>
        <PeriodPicker value={period} onChange={setPeriod} />
      </header>

      {error && !data ? (
        <StatsError error={error} onRetry={refetch} what="les statistiques de promotion" />
      ) : !data ? (
        <TilesSkeleton />
      ) : (
        <>
          <p className={styles.periodLabel} aria-live="polite">
            {periodLabel(data.period)}
            {isFetching && !isLoading && <span className={styles.busy}> · mise à jour…</span>}
          </p>
          {error && <StatsError error={error} onRetry={refetch} what="la période choisie" />}

          <TileGrid>
            <StatTile icon={<Users size={16} aria-hidden="true" />} label="Conducteurs inscrits" value={formatCount(data.totalDrivers)} hint="Tous les comptes conducteur, actifs ou non" />
            <StatTile icon={<UserPlus size={16} aria-hidden="true" />} label="Nouveaux conducteurs" value={formatCount(data.newDrivers)} hint="Comptes conducteur créés sur la période" />
            <StatTile icon={<TrendingUp size={16} aria-hidden="true" />} label="Conducteurs actifs" value={formatCount(data.activeDriverCount)} hint={`Au moins un trajet créé · ${formatCount(data.totalTrips)} trajets au total`} />
            <StatTile
              icon={<TrendingUp size={16} aria-hidden="true" />}
              label="Trajets par conducteur actif"
              value={data.avgTripsPerDriver === null ? "—" : oneDecimal.format(data.avgTripsPerDriver)}
              hint="Moyenne sur la période"
            />
          </TileGrid>

          <section className={shared.section}>
            <div className={shared.sectionHeader}>
              <div>
                <h2 className={`${styles.h2} ${styles.withIcon}`}>
                  <Gift size={18} aria-hidden="true" />
                  Récompenses de parrainage
                </h2>
                <p className={styles.sectionHint}>Créées sur la période, selon leur statut actuel.</p>
              </div>
              <Link href="/referrals" className={shared.secondaryButton}>
                Gérer le parrainage
              </Link>
            </div>
            {data.referralRewards.length === 0 ? (
              <p className={shared.emptyState}>Aucune récompense de parrainage créée sur la période.</p>
            ) : (
              <>
                <ReferralSummary rows={data.referralRewards} />
                <div className={shared.tableWrapper}>
                  <table className={shared.table}>
                    <thead>
                      <tr>
                        <th>Statut</th>
                        <th>Origine</th>
                        <th>Devise du paiement</th>
                        <th className={styles.num}>Récompenses</th>
                        <th className={styles.num}>Jetons</th>
                        <th className={styles.num}>Valeur</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.referralRewards.map((r) => (
                        <tr key={`${r.status}-${r.sourceType}-${r.sourceCurrency}`}>
                          <td>{REFERRAL_STATUS_LABEL[r.status] ?? r.status}</td>
                          <td>{REFERRAL_SOURCE_LABEL[r.sourceType] ?? r.sourceType}</td>
                          <td>{r.sourceCurrency}</td>
                          <td className={styles.num}>{formatCount(r.count)}</td>
                          <td className={styles.num}>{formatTokens(Number(r.tokens))}</td>
                          <td className={styles.num}>{formatMoney(Number(r.amount), r.sourceCurrency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <Definition>Les jetons ne sont pas de l&apos;argent : la valeur indiquée est celle calculée sur le paiement d&apos;origine, dans sa devise. « Annulée » : récompense reprise après correction du paiement.</Definition>
          </section>

          <div className={styles.split}>
            <section className={shared.section}>
              <h2 className={`${styles.h2} ${styles.withIcon}`}>
                <Coins size={18} aria-hidden="true" />
                Récompenses de fidélité
              </h2>
              {data.loyaltyRewards.length === 0 ? (
                <p className={shared.emptyState}>Aucune récompense de fidélité créditée sur la période.</p>
              ) : (
                <ul className={styles.loyaltyList}>
                  {data.loyaltyRewards.map((l) => (
                    <li key={l.currency}>
                      <strong>{formatTokens(Number(l.tokens))}</strong>
                      <span>
                        {formatCount(l.count)} crédit{l.count > 1 ? "s" : ""} de fidélité · portefeuille {l.currency}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <Definition>Écritures « fidélité » du portefeuille, créées sur la période.</Definition>
            </section>

            <section className={shared.section}>
              <h2 className={`${styles.h2} ${styles.withIcon}`}>
                <Tag size={18} aria-hidden="true" />
                Codes promotionnels
              </h2>
              <p className={styles.notice}>
                <Info size={16} aria-hidden="true" />
                <span>
                  Zwanga n&apos;a pas encore de programme de codes promotionnels : le serveur n&apos;en enregistre aucun. Les codes affichés auparavant sur cette page étaient des exemples et ont été retirés.
                </span>
              </p>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
