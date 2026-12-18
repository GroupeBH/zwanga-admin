"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, Info, MessageSquare, Minus, RefreshCw, Star } from "lucide-react";

import {
  useGetStoreGrowthQuery,
  useGetStoreRecordsQuery,
  type StoreGrowthPlatform,
  type StorePlatform,
} from "@/lib/features/stores/storesApi";
import {
  changeTrend,
  coverageLabel,
  formatGrowthCount,
  formatPercent,
  formatRating,
  GROWTH_LAYOUT,
  growthMetric,
  growthTrend,
  headlineValue,
  pointsTrend,
  ratingBreakdown,
  type GrowthTrend,
} from "@/lib/features/stores/storeGrowth";
import { relativeTime } from "@/lib/features/stores/storeMonitoring";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { SkeletonCards } from "@/app/components/ui/Skeleton";

import { GapLineChart, PLATFORM_COLOR, PLATFORM_LABEL, shortDate } from "./StoreCharts";
import g from "./growth.module.css";

const regions = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["fr"], { type: "region" }) : null;
const countryName = (code: string | null) => {
  if (!code) return "Pays non communiqué";
  try {
    return (/^[A-Z]{2}$/.test(code) && regions?.of(code)) || code;
  } catch {
    return code;
  }
};
const longDay = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

function Trend({ trend, goodWhen = "up" }: { trend: GrowthTrend; goodWhen?: "up" | "down" }) {
  if (!trend) return null;
  const good = trend.direction === "flat" ? null : (trend.direction === "up") === (goodWhen === "up");
  const Arrow = trend.direction === "flat" ? Minus : trend.direction === "up" ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`${g.trend} ${good === null ? g.trendFlat : good ? g.trendGood : g.trendBad}`} title="Comparé à la période précédente">
      <Arrow size={13} aria-hidden />
      {trend.label}
    </span>
  );
}

function Stars({ value }: { value: number | null }) {
  const rounded = Math.round(value ?? 0);
  return (
    <span className={g.stars} aria-hidden>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={14} className={n <= rounded ? g.starOn : g.starOff} />
      ))}
    </span>
  );
}

/**
 * Vue croissance des stores : ce dont l'équipe marketing a besoin, store par
 * store (Google et Apple ne mesurent pas la même chose et ne s'additionnent pas).
 */
export function StoreGrowth({
  period,
  permissions,
  openReviews,
  compact = false,
}: {
  period: { from: string; to: string };
  permissions: readonly string[];
  /** Ouvre la liste des avis (onglet Avis de la page Stores). */
  openReviews?: () => void;
  /** Version courte pour la page Rapports : sans pays ni derniers avis. */
  compact?: boolean;
}) {
  const growth = useGetStoreGrowthQuery(period, {
    pollingInterval: 120_000,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
    refetchOnMountOrArgChange: 60,
  });
  const data = growth.currentData ?? growth.data;
  const stale = !growth.currentData && !!growth.data;

  if (!data) {
    if (growth.error)
      return (
        <p role="alert" className={g.alert}>
          {getApiErrorMessage(growth.error, "Chiffres des stores indisponibles.")}{" "}
          <button type="button" className={g.linkButton} onClick={() => void growth.refetch()}>
            Réessayer
          </button>
        </p>
      );
    return (
      <div aria-busy="true">
        <span className="sr-only" role="status">
          Chargement des chiffres des stores…
        </span>
        <SkeletonCards count={2} height={compact ? 260 : 420} />
      </div>
    );
  }

  return (
    <div className={`${g.root} ${stale ? g.stale : ""}`} aria-busy={growth.isFetching}>
      {!compact ? (
        <header className={g.head}>
          <div>
            <h2>Croissance sur les stores</h2>
            <p className={g.muted}>
              Du {longDay(data.from)} au {longDay(data.to)}, comparé au {longDay(data.previousFrom)} – {longDay(data.previousTo)}.
              Google Play et l’App Store sont présentés séparément : leurs mesures ne s’additionnent pas.
            </p>
          </div>
          <div className={g.headMeta}>
            <span className={g.updated}>Calculé {relativeTime(data.generatedAt)}</span>
            <button type="button" className={g.iconButton} onClick={() => void growth.refetch()} disabled={growth.isFetching}>
              <RefreshCw size={14} aria-hidden className={growth.isFetching ? g.spin : undefined} />
              Actualiser
            </button>
          </div>
        </header>
      ) : null}

      {growth.error ? (
        <p role="alert" className={g.alert}>
          {getApiErrorMessage(growth.error, "Actualisation impossible.")} Les chiffres affichés sont ceux du dernier chargement réussi.
        </p>
      ) : null}

      <div className={g.platforms}>
        {data.platforms.map((platform) => (
          <PlatformCard
            key={platform.platform}
            data={platform}
            compact={compact}
            openReviews={permissions.includes("store.reviews.read") ? openReviews : undefined}
          />
        ))}
      </div>

      <div className={g.zwanga}>
        <div>
          <span className={g.label}>Inscriptions Zwanga sur la période</span>
          <strong>{formatGrowthCount(data.registrations.current)}</strong>
          <Trend trend={changeTrend(data.registrations.current, data.registrations.previous)} />
        </div>
        <p className={g.muted}>
          Comptes passagers et conducteurs créés dans Zwanga. Ils ne sont pas attribués à un store : aucun taux
          téléchargement → inscription n’est calculé.
        </p>
      </div>

      {!compact && permissions.includes("store.reviews.read") ? <LatestReviews period={period} openReviews={openReviews} /> : null}

      <details className={g.notes}>
        <summary>
          <Info size={14} aria-hidden />
          Comment lire ces chiffres
        </summary>
        <ul>
          {data.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
          {data.platforms
            .flatMap((p) => p.rates)
            .map((rate) => (
              <li key={rate.id}>
                <strong>{rate.label} :</strong> {rate.description}
              </li>
            ))}
        </ul>
      </details>
    </div>
  );
}

function PlatformCard({ data, compact, openReviews }: { data: StoreGrowthPlatform; compact: boolean; openReviews?: () => void }) {
  const layout = GROWTH_LAYOUT[data.platform];
  const headline = growthMetric(data, layout.headline);
  const hero = headlineValue(headline);
  const trendMetric = growthMetric(data, layout.trend);
  const loss = growthMetric(data, layout.loss);
  const rate = data.rates[0];
  const funnel = layout.funnel.map((id) => growthMetric(data, id)).filter((m) => m !== undefined);
  const second = data.platform === "google" ? trendMetric : growthMetric(data, "apple.redownloads");
  const reviews = data.reviews;
  const empty = data.metrics.every((m) => m.current === null && m.latest === null);

  return (
    <article className={g.card} style={{ ["--platform" as string]: PLATFORM_COLOR[data.platform as StorePlatform] }}>
      <header className={g.cardHead}>
        <span className={g.platformName}>
          <i aria-hidden />
          {PLATFORM_LABEL[data.platform]}
        </span>
        <small>{data.dataThrough ? `Données jusqu’au ${longDay(data.dataThrough)}` : "Aucune donnée importée"}</small>
      </header>

      {!data.configured ? <p className={g.notice}>Ce store n’est pas encore connecté à Zwanga.</p> : null}
      {data.configured && empty ? (
        <p className={g.notice}>Aucun chiffre importé pour l’instant. Les stores publient leurs rapports avec un à trois jours de retard.</p>
      ) : null}

      <div className={g.hero}>
        <span className={g.label} title={headline?.description}>
          {headline?.label}
        </span>
        <strong className={g.heroValue}>{formatGrowthCount(hero.value)}</strong>
        <span className={g.heroFoot}>
          {hero.date ? `au ${longDay(hero.date)}` : "sur la période"}
          <Trend trend={growthTrend(headline)} />
          {coverageLabel(headline) ? <em>{coverageLabel(headline)}</em> : null}
        </span>
      </div>

      <section aria-label="Parcours d’acquisition" className={g.funnel}>
        <h3>Parcours d’acquisition</h3>
        <ol>
          {funnel.map((metric, index) => (
            <li key={metric.metric}>
              {index > 0 ? <ArrowRight size={14} aria-hidden className={g.funnelArrow} /> : null}
              <span className={g.label} title={metric.description}>
                {metric.label}
              </span>
              <strong>{formatGrowthCount(metric.current)}</strong>
              <Trend trend={growthTrend(metric)} />
            </li>
          ))}
        </ol>
        {rate ? (
          <p className={g.rate} title={rate.description}>
            {rate.label} <strong>{formatPercent(rate.current)}</strong>
            <Trend trend={pointsTrend(rate.current, rate.previous)} />
          </p>
        ) : null}
      </section>

      <dl className={g.moves}>
        {[second, loss].map((metric) =>
          metric ? (
            <div key={metric.metric}>
              <dt title={metric.description}>{metric.label}</dt>
              <dd>
                <strong>{formatGrowthCount(metric.current)}</strong>
                <Trend trend={growthTrend(metric)} goodWhen={metric === loss ? "down" : "up"} />
              </dd>
            </div>
          ) : null,
        )}
      </dl>

      {!compact && trendMetric ? (
        <div className={g.chart}>
          <span className={g.label}>{trendMetric.label} par jour</span>
          <GapLineChart
            points={trendMetric.daily}
            color={PLATFORM_COLOR[data.platform as StorePlatform]}
            label={`${trendMetric.label} par jour sur ${PLATFORM_LABEL[data.platform]}`}
            height={150}
            width={520}
          />
        </div>
      ) : null}

      <section aria-label="Avis" className={g.reviews}>
        <div className={g.ratingSummary}>
          <strong>{formatRating(reviews.average)}</strong>
          <div>
            <Stars value={reviews.average} />
            <span className={g.muted}>
              {formatGrowthCount(reviews.count)} avis sur la période
              {reviews.overall.count ? ` · ${formatRating(reviews.overall.average)} sur ${formatGrowthCount(reviews.overall.count)} avis importés` : ""}
            </span>
          </div>
        </div>
        {reviews.count ? (
          <ul className={g.ratingBars}>
            {ratingBreakdown(reviews.ratings).map((row) => (
              <li key={row.star}>
                <span>{row.star} ★</span>
                <span className={g.bar} aria-hidden>
                  <span style={{ width: `${row.percent}%` }} />
                </span>
                <span>{formatGrowthCount(row.count)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={g.muted}>Aucun avis publié ou modifié sur la période.</p>
        )}
        {reviews.unanswered ? (
          openReviews ? (
            <button type="button" className={g.unanswered} onClick={openReviews}>
              <MessageSquare size={14} aria-hidden />
              {formatGrowthCount(reviews.unanswered)} avis sans réponse
              <ArrowRight size={14} aria-hidden />
            </button>
          ) : (
            <p className={g.unansweredText}>{formatGrowthCount(reviews.unanswered)} avis sans réponse</p>
          )
        ) : null}
      </section>

      {!compact && data.countries.length ? (
        <section aria-label="Pays" className={g.countries}>
          <h3>Pays principaux · {trendMetric?.label.toLowerCase()}</h3>
          <ol>
            {data.countries.map((row) => {
              const top = data.countries[0]?.value || 1;
              return (
                <li key={row.country ?? "unknown"}>
                  <span>{countryName(row.country)}</span>
                  <span className={g.bar} aria-hidden>
                    <span style={{ width: `${(row.value / top) * 100}%` }} />
                  </span>
                  <strong>{formatGrowthCount(row.value)}</strong>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {data.lastImport.reports ? (
        <p className={g.footnote}>Dernier import des statistiques {relativeTime(data.lastImport.reports)}.</p>
      ) : null}
    </article>
  );
}

function LatestReviews({ period, openReviews }: { period: { from: string; to: string }; openReviews?: () => void }) {
  const records = useGetStoreRecordsQuery({ kind: "review", page: 1, limit: 4, from: period.from, to: period.to });
  const items = records.currentData?.items ?? [];
  if (!items.length) return null;
  return (
    <section className={g.latest} aria-label="Derniers avis">
      <div className={g.latestHead}>
        <h3>Derniers avis</h3>
        {openReviews ? (
          <button type="button" className={g.linkButton} onClick={openReviews}>
            Tous les avis
            <ArrowRight size={14} aria-hidden />
          </button>
        ) : null}
      </div>
      <ul>
        {items.map((item) => {
          const c = item.content as { rating?: number | string; text?: string; modifiedAt?: string; response?: string | null };
          const rating = Number(c.rating) || 0;
          return (
            <li key={item.id} style={{ ["--platform" as string]: PLATFORM_COLOR[item.platform] }}>
              <div className={g.latestMeta}>
                <Stars value={rating} />
                <span className="sr-only">{rating} sur 5</span>
                <span>{PLATFORM_LABEL[item.platform]}</span>
                {c.modifiedAt ? <span>{shortDate(c.modifiedAt.slice(0, 10))}</span> : null}
                {!c.response ? <span className={g.pending}>Sans réponse</span> : null}
              </div>
              <p>{c.text?.trim() || <em className={g.muted}>Note sans commentaire.</em>}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
