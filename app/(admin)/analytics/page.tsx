"use client";

/**
 * Analyses — indicateurs calculés par zwanga-backend sur toute la base
 * (routes /admin/analytics/overview, /admin/payments/stats et
 * /safety/admin/reports/stats). Plus aucun échantillon de 1 000 trajets :
 * la page choisit une période, le serveur agrège, la page affiche.
 */

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Route,
  ShieldAlert,
  XCircle,
} from "lucide-react";

import { BarList, CHART_COLORS } from "@/app/components/charts/Charts";
import { ColumnChart, SegmentedBar } from "@/app/components/charts/DataCharts";
import {
  Definition,
  PeriodPicker,
  StatTile,
  StatsError,
  TileGrid,
  TilesSkeleton,
  downloadCsv,
  usePeriod,
} from "@/app/components/stats/StatsKit";
import {
  PAYMENT_STATUS_LABEL,
  PROVIDER_LABEL,
  REPORT_REASON_LABEL,
  REPORT_STATUS_LABEL,
  TRIP_STATUS_LABEL,
  countTrend,
  csvLine,
  formatAge,
  formatCount,
  formatRate,
  operatorLabel,
  periodLabel,
  rateTrend,
  share,
  useGetAnalyticsOverviewQuery,
  useGetPaymentStatsQuery,
  useGetReportStatsQuery,
  type AnalyticsOverview,
  type DateRange,
  type PaymentGroupBy,
  type PaymentStats,
} from "@/lib/features/analytics/analyticsApi";
import { formatMoney } from "@/lib/features/finance/format";

import shared from "../styles/page.module.css";
import styles from "./analytics.module.css";

type TabKey = "trips" | "payments" | "reports";
const TABS: { key: TabKey; label: string; icon: typeof Route }[] = [
  { key: "trips", label: "Trajets", icon: Route },
  { key: "payments", label: "Paiements", icon: CreditCard },
  { key: "reports", label: "Signalements", icon: ShieldAlert },
];

const STATUS_COLORS = {
  completed: CHART_COLORS.green,
  cancelled: CHART_COLORS.red,
  ongoing: CHART_COLORS.blue,
  upcoming: CHART_COLORS.amber,
} as const;

export default function AnalyticsPage() {
  const [period, setPeriod] = usePeriod("30d");
  const [tab, setTab] = useState<TabKey>("trips");

  return (
    <div className={shared.page}>
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>
            <BarChart3 size={24} aria-hidden="true" />
            Analyses
          </h1>
          <p className={styles.subtitle}>
            Calculées par le serveur sur toute la base, en heure UTC. Chaque chiffre est comparé à la période précédente de même durée.
          </p>
        </div>
        <PeriodPicker value={period} onChange={setPeriod} />
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Thème analysé">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            id={`tab-${key}`}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-controls={`panel-${key}`}
            className={tab === key ? styles.tabActive : styles.tab}
            onClick={() => setTab(key)}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className={styles.panel}>
        {tab === "trips" && <TripsPanel range={period.range} />}
        {tab === "payments" && <PaymentsPanel range={period.range} />}
        {tab === "reports" && <ReportsPanel range={period.range} />}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- trajets */

function TripsPanel({ range }: { range: DateRange }) {
  const { data, error, isLoading, isFetching, refetch } = useGetAnalyticsOverviewQuery(range);

  if (error && !data) return <StatsError error={error} onRetry={refetch} what="les statistiques de trajets" />;
  if (!data) return <TilesSkeleton />;

  const prev = data.previous;
  const other = (day: AnalyticsOverview["daily"][number]) => Math.max(0, day.published - day.completed - day.cancelled);
  const statusParts = (["completed", "cancelled", "ongoing", "upcoming"] as const).map((key) => ({
    key,
    label: TRIP_STATUS_LABEL[key],
    value: data.byStatus[key],
    color: STATUS_COLORS[key],
  }));

  const exportCsv = () =>
    downloadCsv(
      [
        csvLine(["Période", periodLabel(data.period)]),
        csvLine(["Trajets publiés", data.total]),
        ...statusParts.map((p) => csvLine([`Statut actuel : ${p.label}`, p.value])),
        csvLine(["Taux de complétion (%)", data.completionRate?.toFixed(1)]),
        csvLine(["Taux d'annulation (%)", data.cancellationRate?.toFixed(1)]),
        "",
        csvLine(["Jour (UTC)", "Publiés", "Terminés", "Annulés"]),
        ...data.daily.map((d) => csvLine([d.date, d.published, d.completed, d.cancelled])),
        "",
        csvLine(["Départ", "Arrivée", "Trajets"]),
        ...data.popularRoutes.map((r) => csvLine([r.departureLocation, r.arrivalLocation, r.total])),
      ],
      `zwanga_trajets_${range.from}_${range.to}.csv`,
    );

  return (
    <>
      <PanelBar label={periodLabel(data.period)} busy={isFetching && !isLoading} onExport={exportCsv} />
      {error && <StatsError error={error} onRetry={refetch} what="la période choisie" />}

      <TileGrid>
        <StatTile icon={<Route size={16} aria-hidden="true" />} label="Trajets publiés" value={formatCount(data.total)} trend={countTrend(data.total, prev?.total)} goodWhen="up" />
        <StatTile
          icon={<CheckCircle2 size={16} aria-hidden="true" />}
          label="Trajets terminés"
          value={formatCount(data.byStatus.completed)}
          trend={countTrend(data.byStatus.completed, prev?.byStatus.completed)}
          hint="Statut actuel des trajets créés sur la période"
        />
        <StatTile
          icon={<CheckCircle2 size={16} aria-hidden="true" />}
          label="Taux de complétion"
          value={formatRate(data.completionRate)}
          trend={rateTrend(data.completionRate, prev?.completionRate)}
          hint="Terminés sur l'ensemble des trajets publiés"
        />
        <StatTile
          icon={<XCircle size={16} aria-hidden="true" />}
          label="Taux d'annulation"
          value={formatRate(data.cancellationRate)}
          trend={rateTrend(data.cancellationRate, prev?.cancellationRate)}
          goodWhen="down"
          hint={`${formatCount(data.byStatus.cancelled)} trajets annulés`}
        />
      </TileGrid>

      <section className={shared.section}>
        <div className={shared.sectionHeader}>
          <h2 className={styles.h2}>Trajets publiés par jour</h2>
        </div>
        <ColumnChart
          label="Trajets publiés par jour de création, selon leur statut actuel"
          points={data.daily.map((d) => ({
            date: d.date,
            values: { completed: d.completed, cancelled: d.cancelled, other: other(d) },
          }))}
          series={[
            { key: "completed", label: "Terminés", color: STATUS_COLORS.completed },
            { key: "cancelled", label: "Annulés", color: STATUS_COLORS.cancelled },
            { key: "other", label: "À venir ou en cours", color: CHART_COLORS.amber },
          ]}
        />
        <Definition>
          Chaque colonne regroupe les trajets créés ce jour-là (UTC) et indique leur statut actuel : ce n'est pas la date à laquelle ils ont été terminés ou annulés.
        </Definition>
      </section>

      <div className={styles.split}>
        <section className={shared.section}>
          <div className={shared.sectionHeader}>
            <h2 className={styles.h2}>Statut actuel des trajets de la période</h2>
          </div>
          {data.total === 0 ? (
            <p className={shared.emptyState}>Aucun trajet publié sur la période.</p>
          ) : (
            <>
              <SegmentedBar label="Répartition des statuts" parts={statusParts} />
              <ul className={styles.legendList}>
                {statusParts.map((p) => (
                  <li key={p.key}>
                    <i style={{ background: p.color }} aria-hidden="true" />
                    <span>{p.label}</span>
                    <b>{formatCount(p.value)}</b>
                    <small>{formatRate(share(p.value, data.total))}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className={shared.section}>
          <div className={shared.sectionHeader}>
            <h2 className={styles.h2}>Trajets les plus publiés</h2>
          </div>
          <BarList
            emptyLabel="Aucun trajet publié sur la période."
            items={data.popularRoutes.map((r) => ({
              label: `${r.departureLocation} → ${r.arrivalLocation}`,
              value: r.total,
              valueLabel: formatCount(r.total),
            }))}
          />
        </section>
      </div>

      <p className={styles.footNote}>
        Le classement des conducteurs et leurs notes réelles sont dans{" "}
        <Link href="/evaluations" className={shared.textLink}>Évaluations</Link>.
      </p>
    </>
  );
}

/* -------------------------------------------------------------- paiements */

const GROUPS: { key: PaymentGroupBy; label: string }[] = [
  { key: "day", label: "Par jour" },
  { key: "provider", label: "Par prestataire" },
  { key: "operator", label: "Par opérateur" },
];

function PaymentsPanel({ range }: { range: DateRange }) {
  const [groupBy, setGroupBy] = useState<PaymentGroupBy>("day");
  const { data, error, isLoading, isFetching, refetch } = useGetPaymentStatsQuery({ ...range, groupBy });

  const daily = useMemo(() => {
    if (!data || data.groupBy !== "day") return [];
    // Les volumes ne s'additionnent pas entre devises ; les nombres de transactions, si.
    const byDay = new Map<string, { succeeded: number; failed: number; pending: number; other: number }>();
    for (const g of data.groups) {
      const row = byDay.get(g.key) ?? { succeeded: 0, failed: 0, pending: 0, other: 0 };
      row.succeeded += g.succeeded;
      row.failed += g.failed;
      row.pending += g.pending;
      row.other += Math.max(0, g.count - g.succeeded - g.failed - g.pending);
      byDay.set(g.key, row);
    }
    // Le serveur n'envoie que les jours avec des transactions : les autres jours de la période valent zéro.
    const zero = { succeeded: 0, failed: 0, pending: 0, other: 0 };
    const days: { date: string; values: typeof zero }[] = [];
    for (let t = Date.parse(data.period.from); t < Date.parse(data.period.to); t += 86_400_000) {
      const date = new Date(t).toISOString().slice(0, 10);
      days.push({ date, values: byDay.get(date) ?? zero });
    }
    return days.length ? days : [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => ({ date, values }));
  }, [data]);

  if (error && !data) return <StatsError error={error} onRetry={refetch} what="les statistiques de paiement" />;
  if (!data) return <TilesSkeleton />;

  const groupLabel = (key: string) =>
    data.groupBy === "provider" ? PROVIDER_LABEL[key] ?? key : data.groupBy === "operator" ? operatorLabel(key) : key;
  const payouts = data.pendingPayouts;

  const exportCsv = () =>
    downloadCsv(
      [
        csvLine(["Période", periodLabel(data.period)]),
        csvLine(["Transactions", data.total]),
        csvLine(["Réussies", data.succeeded]),
        csvLine(["Échouées", data.failed]),
        csvLine(["Annulées", data.cancelled]),
        csvLine(["En attente", data.pending]),
        csvLine(["Taux de réussite (%)", data.successRate?.toFixed(1)]),
        "",
        csvLine(["Devise", "Transactions", "Montant demandé", "Montant réussi"]),
        ...data.volumes.map((v) => csvLine([v.currency, v.count, v.requestedAmount, v.succeededAmount])),
        "",
        csvLine([GROUPS.find((g) => g.key === data.groupBy)?.label, "Devise", "Transactions", "Réussies", "Échouées", "En attente", "Montant réussi", "Taux de réussite (%)"]),
        ...data.groups.map((g) => csvLine([groupLabel(g.key), g.currency, g.count, g.succeeded, g.failed, g.pending, g.succeededAmount, g.successRate?.toFixed(1)])),
        "",
        csvLine(["Échecs : prestataire", "Opérateur", "Devise", "Transactions", "Montant"]),
        ...data.failuresByOperator.map((f) => csvLine([PROVIDER_LABEL[f.provider] ?? f.provider, operatorLabel(f.operator), f.currency, f.count, f.amount])),
      ],
      `zwanga_paiements_${data.groupBy}_${range.from}_${range.to}.csv`,
    );

  return (
    <>
      <PanelBar label={periodLabel(data.period)} busy={isFetching && !isLoading} onExport={exportCsv}>
        <div className={styles.segmented} role="group" aria-label="Regrouper les transactions">
          {GROUPS.map((g) => (
            <button key={g.key} type="button" aria-pressed={groupBy === g.key} className={groupBy === g.key ? styles.segActive : styles.seg} onClick={() => setGroupBy(g.key)}>
              {g.label}
            </button>
          ))}
        </div>
      </PanelBar>
      {error && <StatsError error={error} onRetry={refetch} what="ce regroupement" />}

      <TileGrid>
        <StatTile icon={<CreditCard size={16} aria-hidden="true" />} label="Transactions" value={formatCount(data.total)} hint="Créées sur la période, tous statuts" />
        <StatTile icon={<CheckCircle2 size={16} aria-hidden="true" />} label="Taux de réussite" value={formatRate(data.successRate)} hint={`${formatCount(data.succeeded)} réussies`} />
        <StatTile icon={<XCircle size={16} aria-hidden="true" />} label="Échouées" value={formatCount(data.failed)} hint={`${formatCount(data.cancelled)} annulées en plus`} />
        <StatTile icon={<Clock size={16} aria-hidden="true" />} label="En attente" value={formatCount(data.pending)} hint="Initiées ou en attente du prestataire" />
      </TileGrid>

      <section className={shared.section}>
        <div className={shared.sectionHeader}>
          <h2 className={styles.h2}>Montants par devise</h2>
        </div>
        {data.volumes.length === 0 ? (
          <p className={shared.emptyState}>Aucune transaction sur la période.</p>
        ) : (
          <div className={styles.currencyGrid}>
            {data.volumes.map((v) => (
              <div key={v.currency} className={styles.currencyCard}>
                <span className={styles.currencyCode}>{v.currency}</span>
                <strong>{formatMoney(v.succeededAmount, v.currency)}</strong>
                <span className={shared.mutedText}>réussis sur {formatMoney(v.requestedAmount, v.currency)} demandés · {formatCount(v.count)} transactions</span>
              </div>
            ))}
          </div>
        )}
        <Definition>Montants bruts des transactions, séparés par devise. Ce n'est pas un revenu net : remboursements et commissions n'y sont pas déduits.</Definition>
      </section>

      <section className={shared.section}>
        <div className={shared.sectionHeader}>
          <h2 className={styles.h2}>{data.groupBy === "day" ? "Transactions par jour" : GROUPS.find((g) => g.key === data.groupBy)?.label}</h2>
        </div>
        {data.groupBy === "day" && daily.length > 0 && (
          <ColumnChart
            label="Transactions par jour de création selon leur statut"
            points={daily}
            series={[
              { key: "succeeded", label: "Réussies", color: CHART_COLORS.green },
              { key: "failed", label: "Échouées", color: CHART_COLORS.red },
              { key: "pending", label: "En attente", color: CHART_COLORS.amber },
              { key: "other", label: "Annulées", color: CHART_COLORS.grey },
            ]}
          />
        )}
        {data.groups.length === 0 ? (
          <p className={shared.emptyState}>Aucune transaction sur la période.</p>
        ) : (
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>{data.groupBy === "day" ? "Jour (UTC)" : data.groupBy === "provider" ? "Prestataire" : "Opérateur"}</th>
                  <th>Devise</th>
                  <th className={styles.num}>Transactions</th>
                  <th className={styles.num}>Réussies</th>
                  <th className={styles.num}>Échouées</th>
                  <th className={styles.num}>En attente</th>
                  <th className={styles.num}>Montant réussi</th>
                  <th className={styles.num}>Réussite</th>
                </tr>
              </thead>
              <tbody>
                {data.groups.map((g) => (
                  <tr key={`${g.key}-${g.currency}`}>
                    <td>{data.groupBy === "day" ? new Date(g.key + "T00:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }) : groupLabel(g.key)}</td>
                    <td>{g.currency}</td>
                    <td className={styles.num}>{formatCount(g.count)}</td>
                    <td className={styles.num}>{formatCount(g.succeeded)}</td>
                    <td className={styles.num}>{formatCount(g.failed)}</td>
                    <td className={styles.num}>{formatCount(g.pending)}</td>
                    <td className={styles.num}>{formatMoney(g.succeededAmount, g.currency)}</td>
                    <td className={styles.num}>{formatRate(g.successRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.groupBy === "operator" && <Definition>Opérateur déclaré par le prestataire. « Non communiqué » : le prestataire ne l'a pas transmis ; il n'est jamais déduit du numéro.</Definition>}
      </section>

      <div className={styles.split}>
        <section className={shared.section}>
          <div className={shared.sectionHeader}>
            <h2 className={styles.h2}>Échecs par opérateur</h2>
          </div>
          {data.failuresByOperator.length === 0 ? (
            <p className={shared.emptyState}>Aucun échec sur la période.</p>
          ) : (
            <BarList
              emptyLabel="Aucun échec sur la période."
              items={data.failuresByOperator.map((f) => ({
                label: `${PROVIDER_LABEL[f.provider] ?? f.provider} · ${operatorLabel(f.operator)} · ${f.currency}`,
                value: f.count,
                valueLabel: `${formatCount(f.count)} · ${formatMoney(f.amount, f.currency)}`,
              }))}
            />
          )}
        </section>

        <PendingPayouts payouts={payouts} />
      </div>
    </>
  );
}

function PendingPayouts({ payouts }: { payouts: PaymentStats["pendingPayouts"] }) {
  const parts = [
    { label: "Moins d'1 h", value: payouts.under1Hour, color: CHART_COLORS.green },
    { label: "1 à 24 h", value: payouts.between1And24Hours, color: CHART_COLORS.amber },
    { label: "Plus de 24 h", value: payouts.over24Hours, color: CHART_COLORS.red },
  ];
  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <h2 className={styles.h2}>Versements en attente</h2>
        {payouts.count > 0 && (
          <Link href="/payments" className={shared.secondaryButton}>
            Voir les paiements
          </Link>
        )}
      </div>
      {payouts.count === 0 ? (
        <p className={shared.emptyState}>Aucun versement en attente créé sur la période.</p>
      ) : (
        <>
          <div className={styles.payoutHead}>
            <strong>{formatCount(payouts.count)}</strong>
            <span>
              en attente · le plus ancien depuis <b>{formatAge(payouts.oldestAgeSeconds)}</b>, en moyenne {formatAge(payouts.averageAgeSeconds)}
            </span>
          </div>
          <SegmentedBar label="Ancienneté des versements en attente" parts={parts} />
          <ul className={styles.legendList}>
            {parts.map((p) => (
              <li key={p.label}>
                <i style={{ background: p.color }} aria-hidden="true" />
                <span>{p.label}</span>
                <b>{formatCount(p.value)}</b>
              </li>
            ))}
          </ul>
          {payouts.over24Hours > 0 && (
            <p className={styles.warn}>
              <AlertTriangle size={15} aria-hidden="true" />
              {formatCount(payouts.over24Hours)} versement{payouts.over24Hours > 1 ? "s attendent" : " attend"} depuis plus de 24 h : vérifier auprès du prestataire.
            </p>
          )}
        </>
      )}
      <Definition>Retraits et versements conducteurs, parrainage ou administrateur créés sur la période et pas encore confirmés. Âge compté depuis la création, pas depuis la dernière vérification.</Definition>
    </section>
  );
}

/* ----------------------------------------------------------- signalements */

const REPORT_STATUS_COLORS: Record<string, string> = {
  pending: CHART_COLORS.red,
  under_review: CHART_COLORS.amber,
  resolved: CHART_COLORS.green,
  dismissed: CHART_COLORS.grey,
};

function ReportsPanel({ range }: { range: DateRange }) {
  const { data, error, isLoading, isFetching, refetch } = useGetReportStatsQuery(range);
  if (error && !data) return <StatsError error={error} onRetry={refetch} what="les statistiques de signalements" />;
  if (!data) return <TilesSkeleton />;

  const status = (key: string) => data.byStatus[key] ?? 0;
  const reasons = Object.entries(data.byReason).sort((a, b) => b[1] - a[1]);
  const statusParts = Object.keys(REPORT_STATUS_LABEL).map((key) => ({
    key,
    label: REPORT_STATUS_LABEL[key],
    value: status(key),
    color: REPORT_STATUS_COLORS[key],
  }));

  const exportCsv = () =>
    downloadCsv(
      [
        csvLine(["Période", periodLabel(data.period)]),
        csvLine(["Signalements reçus", data.total]),
        ...statusParts.map((p) => csvLine([`Statut actuel : ${p.label}`, p.value])),
        "",
        csvLine(["Motif", "Signalements", "Part (%)"]),
        ...reasons.map(([reason, n]) => csvLine([REPORT_REASON_LABEL[reason] ?? reason, n, share(n, data.total)?.toFixed(1)])),
      ],
      `zwanga_signalements_${range.from}_${range.to}.csv`,
    );

  return (
    <>
      <PanelBar label={periodLabel(data.period)} busy={isFetching && !isLoading} onExport={exportCsv} />
      {error && <StatsError error={error} onRetry={refetch} what="la période choisie" />}
      <TileGrid>
        <StatTile icon={<ShieldAlert size={16} aria-hidden="true" />} label="Signalements reçus" value={formatCount(data.total)} />
        <StatTile icon={<AlertTriangle size={16} aria-hidden="true" />} label="À traiter" value={formatCount(status("pending"))} hint={`${formatCount(status("under_review"))} en cours d'examen`} />
        <StatTile icon={<CheckCircle2 size={16} aria-hidden="true" />} label="Résolus" value={formatCount(status("resolved"))} hint={formatRate(share(status("resolved"), data.total))} />
        <StatTile icon={<XCircle size={16} aria-hidden="true" />} label="Classés sans suite" value={formatCount(status("dismissed"))} hint={formatRate(share(status("dismissed"), data.total))} />
      </TileGrid>

      <div className={styles.split}>
        <section className={shared.section}>
          <div className={shared.sectionHeader}>
            <h2 className={styles.h2}>Motifs</h2>
          </div>
          <BarList
            emptyLabel="Aucun signalement sur la période."
            items={data.total === 0 ? [] : reasons.map(([reason, n]) => ({
              label: REPORT_REASON_LABEL[reason] ?? reason,
              value: n,
              valueLabel: `${formatCount(n)} · ${formatRate(share(n, data.total))}`,
            }))}
          />
        </section>
        <section className={shared.section}>
          <div className={shared.sectionHeader}>
            <h2 className={styles.h2}>Avancement du traitement</h2>
            {status("pending") > 0 && (
              <Link href="/reports" className={shared.secondaryButton}>
                Traiter les signalements
              </Link>
            )}
          </div>
          {data.total === 0 ? (
            <p className={shared.emptyState}>Aucun signalement sur la période.</p>
          ) : (
            <>
              <SegmentedBar label="Statut actuel des signalements" parts={statusParts} />
              <ul className={styles.legendList}>
                {statusParts.map((p) => (
                  <li key={p.key}>
                    <i style={{ background: p.color }} aria-hidden="true" />
                    <span>{p.label}</span>
                    <b>{formatCount(p.value)}</b>
                    <small>{formatRate(share(p.value, data.total))}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Definition>Signalements reçus sur la période, avec leur statut actuel.</Definition>
        </section>
      </div>
    </>
  );
}

/* ----------------------------------------------------------------- commun */

function PanelBar({ label, busy, onExport, children }: { label: string; busy: boolean; onExport: () => void; children?: ReactNode }) {
  return (
    <div className={styles.panelBar}>
      <p className={styles.periodLabel} aria-live="polite">
        {label}
        {busy && <span className={styles.busy}> · mise à jour…</span>}
      </p>
      <div className={styles.panelActions}>
        {children}
        <button type="button" className={shared.secondaryButton} onClick={onExport}>
          <Download size={16} aria-hidden="true" />
          Exporter (CSV)
        </button>
      </div>
    </div>
  );
}

