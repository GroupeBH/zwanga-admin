"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Armchair,
  CalendarCheck,
  CalendarClock,
  Car,
  Download,
  Flag,
  Hourglass,
  Info,
  Pause,
  Play,
  PlayCircle,
  RefreshCw,
  Send,
  Ticket,
  Timer,
} from "lucide-react";

import { BarList, CHART_COLORS, DonutChart, TrendChart } from "@/app/components/charts/Charts";
import { StatTile, TileGrid, TilesSkeleton } from "@/app/components/stats/StatsKit";
import { countTrend } from "@/lib/features/analytics/analyticsModel";
import {
  dateFr,
  numberFr,
  percent,
  recent,
  type Period,
  type TripBucket,
  type TripInterval,
  type TripStats,
} from "@/lib/features/marketing/marketing";
import {
  useMarketingTripsExportMutation,
  useMarketingTripsQuery,
  useMarketingZonesQuery,
} from "@/lib/features/marketing/marketingApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { downloadBlob } from "@/lib/utils/downloadBlob";

import { Dates } from "./Dates";
import { QueryState } from "./Shared";
import s from "./marketing.module.css";
import t from "./live.module.css";

/* Trajets en direct pour le responsable marketing : des comptages agrégés
   seulement, rafraîchis toutes les 30 secondes quand l'onglet est visible. */

const REFRESH_MS = 30000;

const INTERVALS: { key: TripInterval; label: string; maxDays?: number }[] = [
  { key: "hour", label: "Par heure", maxDays: 7 },
  { key: "day", label: "Par jour" },
  { key: "week", label: "Par semaine" },
  { key: "month", label: "Par mois" },
];

const STATUS_PARTS = [
  { key: "upcoming", label: "À venir", color: CHART_COLORS.blue },
  { key: "ongoing", label: "En cours", color: CHART_COLORS.orange },
  { key: "completed", label: "Terminés", color: CHART_COLORS.green },
  { key: "cancelled", label: "Annulés", color: CHART_COLORS.red },
  { key: "expired", label: "Expirés", color: CHART_COLORS.grey },
] as const;

function bucketLabel(bucket: TripBucket, interval: TripInterval, days: number) {
  if (interval === "hour") {
    const hour = `${Number(bucket.from.slice(11, 13))} h`;
    return days > 1 ? `${dateFr(bucket.from.slice(0, 10))} ${hour}` : hour;
  }
  if (interval === "month")
    return new Date(bucket.from).toLocaleDateString("fr-FR", {
      timeZone: "Africa/Kinshasa",
      month: "short",
      year: "numeric",
    });
  return interval === "week" ? `Sem. du ${dateFr(bucket.from)}` : dateFr(bucket.from);
}

function ago(iso: string | undefined, now: number) {
  if (!iso) return "jamais";
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 10) return "à l’instant";
  if (seconds < 60) return `il y a ${seconds} s`;
  return `il y a ${Math.round(seconds / 60)} min`;
}

function LiveTile({
  icon,
  label,
  value,
  hint,
  accent,
}: {
  icon: ReactNode;
  label: string;
  value: number | undefined;
  hint: string;
  accent?: boolean;
}) {
  return (
    <div className={`${t.liveTile} ${accent ? t.liveTileAccent : ""}`}>
      <span className={t.liveLabel}>
        {icon}
        {label}
      </span>
      <strong className={t.liveValue}>{value === undefined ? "–" : numberFr(value)}</strong>
      <span className={t.liveHint}>{hint}</span>
    </div>
  );
}

export function TripsLive() {
  const [period, setPeriod] = useState<Period>(() => recent(1));
  const [slice, setSlice] = useState<TripInterval | "">("");
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [exportError, setExportError] = useState("");

  const today = recent(1);
  const days = Math.round((Date.parse(period.to) - Date.parse(period.from)) / 86400000) + 1;
  const chosen = INTERVALS.find((i) => i.key === slice && (!i.maxDays || days <= i.maxDays));
  const filters = { ...period, ...(chosen ? { interval: chosen.key } : {}) };
  const includesToday = period.to === today.to;
  const polling = {
    pollingInterval: paused ? 0 : REFRESH_MS,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
  };

  // L'instantané vient toujours de la journée en cours ; quand la période est
  // « Aujourd'hui », les deux lectures partagent la même requête.
  const live = useMarketingTripsQuery(today, polling);
  const stats = useMarketingTripsQuery(filters, includesToday ? polling : { refetchOnMountOrArgChange: 60 });
  const zones = useMarketingZonesQuery(period, { refetchOnMountOrArgChange: 60 });
  const [exportFile, exporting] = useMarketingTripsExportMutation();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshot = live.currentData ?? live.data;
  const data: TripStats | undefined = stats.currentData ?? stats.data;
  const fetching = live.isFetching || stats.isFetching;

  const refresh = () => {
    void live.refetch();
    void stats.refetch();
    void zones.refetch();
  };

  async function download(format: "pdf" | "xls") {
    setExportError("");
    try {
      const blob = await exportFile({ ...filters, format }).unwrap();
      downloadBlob(blob, `zwanga-trajets-${period.from}-${period.to}.${format}`);
    } catch (error) {
      setExportError(getApiErrorMessage(error, "Échec du téléchargement du rapport."));
    }
  }

  const zoneItems = (zones.data?.items ?? [])
    .filter((zone) => !zone.suppressed && (zone.trips ?? 0) + (zone.requests ?? 0) > 0)
    .sort((a, b) => (b.trips ?? 0) - (a.trips ?? 0) || (b.requests ?? 0) - (a.requests ?? 0))
    .slice(0, 8)
    .map((zone) => ({
      label: zone.name,
      value: zone.trips ?? 0,
      valueLabel: `${numberFr(zone.trips)} trajet${(zone.trips ?? 0) > 1 ? "s" : ""}`,
      sub: `${numberFr(zone.completed)} terminés · ${numberFr(zone.requests)} demandes`,
    }));
  const hiddenZones = (zones.data?.items ?? []).filter((zone) => zone.suppressed).length;

  return (
    <div className={s.page}>
      <header className={s.row}>
        <div className={s.titleBlock}>
          <Link href="/marketing" className={t.back}>
            <ArrowLeft size={14} aria-hidden />
            Pilotage marketing
          </Link>
          <h1>Trajets en direct</h1>
          <p className={s.muted}>
            Comptages agrégés, sans nom ni téléphone. Actualisés toutes les 30 secondes tant que
            l’onglet reste ouvert.
          </p>
        </div>
        <div className={t.liveControls}>
          <span className={`${t.liveStatus} ${paused ? t.livePaused : ""}`} role="status">
            <span className={t.pulse} aria-hidden />
            {fetching ? "Actualisation…" : paused ? "En pause" : `Mis à jour ${ago(snapshot?.asOf, now)}`}
          </span>
          <button
            type="button"
            className={s.button}
            onClick={() => setPaused((value) => !value)}
            aria-pressed={paused}
          >
            {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
            {paused ? "Reprendre" : "Pause"}
          </button>
          <button
            type="button"
            className={s.button}
            onClick={refresh}
            disabled={fetching}
            aria-label="Actualiser maintenant"
          >
            <RefreshCw size={15} aria-hidden className={fetching ? t.spin : undefined} />
          </button>
        </div>
      </header>

      <section className={t.liveBoard} aria-labelledby="live-now-title">
        <h2 id="live-now-title">Maintenant</h2>
        {live.error && !snapshot ? (
          <QueryState query={live} />
        ) : (
          <div className={t.liveGrid}>
            <LiveTile
              accent
              icon={<Car size={16} aria-hidden />}
              label="Trajets en cours"
              value={snapshot?.live.ongoing}
              hint="Conducteurs actuellement en route"
            />
            <LiveTile
              icon={<Timer size={16} aria-hidden />}
              label="Départs sous 2 h"
              value={snapshot?.live.departingSoon}
              hint="Trajets prévus dans les deux heures"
            />
            <LiveTile
              icon={<CalendarClock size={16} aria-hidden />}
              label="Trajets à venir"
              value={snapshot?.live.upcoming}
              hint="Départ prévu, pas encore commencé"
            />
            <LiveTile
              icon={<Armchair size={16} aria-hidden />}
              label="Places libres"
              value={snapshot?.live.availableSeats}
              hint="Sur les trajets à venir"
            />
            <LiveTile
              icon={<Hourglass size={16} aria-hidden />}
              label="Demandes ouvertes"
              value={snapshot?.live.openRequests}
              hint="Passagers qui attendent un conducteur"
            />
          </div>
        )}
      </section>

      <section className={s.block} aria-labelledby="live-period-title" aria-busy={stats.isFetching}>
        <div className={s.row}>
          <div>
            <h2 id="live-period-title">Activité sur la période</h2>
            {data ? (
              <small>
                Comparée au {dateFr(data.window.previousFrom, true)}
                {data.window.previousFrom !== data.window.previousTo
                  ? ` – ${dateFr(data.window.previousTo, true)}`
                  : ""}
                {includesToday ? ", arrêtée à la même heure" : ""} · Kinshasa
              </small>
            ) : null}
          </div>
          <Dates value={period} change={setPeriod} presets={[1, 7, 30, 90]} />
        </div>

        {stats.isLoading ? (
          <TilesSkeleton count={5} />
        ) : !data ? (
          <QueryState query={stats} />
        ) : (
          <>
            <TileGrid>
              <StatTile
                label="Trajets publiés"
                value={numberFr(data.current.published)}
                trend={countTrend(data.current.published, data.previous.published)}
                icon={<Send size={16} aria-hidden />}
              />
              <StatTile
                label="Trajets démarrés"
                value={numberFr(data.current.started)}
                trend={countTrend(data.current.started, data.previous.started)}
                icon={<PlayCircle size={16} aria-hidden />}
              />
              <StatTile
                label="Trajets terminés"
                value={numberFr(data.current.completed)}
                trend={countTrend(data.current.completed, data.previous.completed)}
                icon={<Flag size={16} aria-hidden />}
              />
              <StatTile
                label="Demandes de passagers"
                value={numberFr(data.current.requests)}
                trend={countTrend(data.current.requests, data.previous.requests)}
                icon={<Hourglass size={16} aria-hidden />}
              />
              <StatTile
                label="Réservations"
                value={numberFr(data.current.bookings)}
                trend={countTrend(data.current.bookings, data.previous.bookings)}
                hint={`${numberFr(data.current.bookedSeats)} places confirmées`}
                icon={<Ticket size={16} aria-hidden />}
              />
            </TileGrid>

            <article className={t.panel}>
              <div className={s.row}>
                <h3>Évolution</h3>
                <select
                  aria-label="Découpage du graphique"
                  value={chosen?.key ?? ""}
                  onChange={(event) => setSlice(event.target.value as TripInterval | "")}
                >
                  <option value="">Découpage automatique</option>
                  {INTERVALS.filter((i) => !i.maxDays || days <= i.maxDays).map((i) => (
                    <option key={i.key} value={i.key}>
                      {i.label}
                    </option>
                  ))}
                </select>
              </div>
              <TrendChart
                ariaLabel="Trajets publiés, terminés et demandes sur la période"
                series={[
                  { label: "Publiés", color: CHART_COLORS.orange },
                  { label: "Terminés", color: CHART_COLORS.green },
                  { label: "Demandes", color: CHART_COLORS.blue },
                ]}
                points={data.series.map((bucket) => ({
                  label: bucketLabel(bucket, data.interval, days),
                  values: [bucket.published, bucket.completed, bucket.requests],
                }))}
              />
            </article>

            <div className={t.split}>
              <article className={t.panel}>
                <h3>Statut actuel des trajets publiés</h3>
                {data.current.published ? (
                  <>
                    <DonutChart
                      ariaLabel="Répartition des trajets publiés par statut"
                      centerLabel="publiés"
                      slices={STATUS_PARTS.map((part) => ({
                        label: part.label,
                        value: data.current.statuses[part.key],
                        color: part.color,
                      }))}
                    />
                    <dl className={t.rates}>
                      <div>
                        <dt>
                          <CalendarCheck size={14} aria-hidden />
                          Menés à terme
                        </dt>
                        <dd>{percent(data.current.completionPercent)}</dd>
                      </div>
                      <div>
                        <dt>Annulés</dt>
                        <dd>{percent(data.current.cancellationPercent)}</dd>
                      </div>
                    </dl>
                  </>
                ) : (
                  <p className={s.muted}>Aucun trajet publié sur la période.</p>
                )}
              </article>

              <article className={t.panel}>
                <h3>Zones de départ les plus actives</h3>
                {zones.isLoading ? (
                  <p className={s.muted}>Chargement des zones…</p>
                ) : (
                  <BarList items={zoneItems} emptyLabel="Aucune zone avec assez d’activité sur la période." />
                )}
                {hiddenZones > 0 ? (
                  <p className={t.footnote}>
                    <Info size={13} aria-hidden />
                    {hiddenZones} zone{hiddenZones > 1 ? "s" : ""} masquée{hiddenZones > 1 ? "s" : ""} :
                    moins de cinq comptes actifs.
                  </p>
                ) : null}
              </article>
            </div>

            <div className={s.row}>
              <details className={t.definitions}>
                <summary>Comment lire ces chiffres</summary>
                <ul>
                  {Object.entries(data.definitions).map(([key, text]) => (
                    <li key={key}>{text}</li>
                  ))}
                </ul>
              </details>
              <div className={s.actions}>
                {(["xls", "pdf"] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    className={s.button}
                    onClick={() => void download(format)}
                    disabled={exporting.isLoading}
                  >
                    <Download size={15} aria-hidden />
                    {format === "xls" ? "Excel" : "PDF"}
                  </button>
                ))}
              </div>
            </div>
            {exportError ? (
              <p role="alert" className={s.notice}>
                {exportError}
              </p>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
