"use client";

import {
  useGetStoreDashboardQuery,
  useGetStoreMetricCatalogQuery,
  useGetStoreMetricsQuery,
  type MetricDefinition,
  type StorePlatform,
} from "@/lib/features/stores/storesApi";
import { STORE_DOWNLOAD_REFRESH } from "@/lib/features/stores/storePresentation";
import { DEFAULT_METRIC, formatDateTime, formatDay, metricLabel, metricName, UNIT_LABEL } from "@/lib/features/stores/storeLabels";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./stores.module.css";
import { StoreTrend } from "./StoreTrend";
import { StoreDownloads } from "./StoreDownloads";
import { StoreVersionComparison } from "./StoreVersions";
import { Pagination } from "./StorePagination";
import { StoreCountries } from './StoreCountries';

type Filters = { from: string; to: string; platform?: StorePlatform; country?: string; version?: string };

function MetricSelect({ catalog, value, onChange, platform, allowAll }: {
  catalog: MetricDefinition[];
  value: string;
  onChange: (value: string) => void;
  platform?: StorePlatform;
  allowAll?: boolean;
}) {
  const groups = (["google", "apple"] as const)
    .filter((item) => !platform || item === platform)
    .map((item) => ({ platform: item, items: catalog.filter((metric) => metric.id.startsWith(item + ".")) }))
    .filter((group) => group.items.length);
  return (
    <label className={styles.field}>
      <span>Indicateur</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {allowAll ? <option value="">Tous les indicateurs</option> : null}
        {groups.map((group) => (
          <optgroup key={group.platform} label={group.platform === "google" ? "Google Play" : "App Store"}>
            {group.items.map((metric) => <option key={metric.id} value={metric.id}>{metricName(metric.id)}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

const percent = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value) ? "Indisponible" : `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

export function StoreIndicators({ filters, metric, setMetric, selectDay }: {
  filters: Filters;
  metric: string;
  setMetric: (value: string) => void;
  selectDay: (date: string) => void;
}) {
  const dashboard = useGetStoreDashboardQuery(filters, STORE_DOWNLOAD_REFRESH);
  const catalog = useGetStoreMetricCatalogQuery();
  const selected = metric || (filters.platform === "apple" ? DEFAULT_METRIC.apple : DEFAULT_METRIC.google);
  const definition = catalog.data?.find((item) => item.id === selected);
  const board = dashboard.currentData;

  return (
    <>
      <section className={styles.panel} aria-busy={dashboard.isFetching}>
        <div className={styles.panelHead}>
          <div>
            <h2>Évolution d’un indicateur</h2>
            <p className={styles.muted}>Du {formatDay(filters.from)} au {formatDay(filters.to)}. Un jour sans rapport n’est pas compté comme zéro.</p>
          </div>
          {catalog.data?.length ? <MetricSelect catalog={catalog.data} value={selected} onChange={setMetric} platform={filters.platform} /> : null}
        </div>
        {dashboard.error ? (
          <p role="alert" className={styles.alert}>
            {getApiErrorMessage(dashboard.error, "Indicateurs indisponibles pour le moment.")}
            <button type="button" className={styles.linkButton} onClick={() => void dashboard.refetch()}>Réessayer</button>
          </p>
        ) : !board ? (
          <Skeleton height={240} radius="var(--radius-md)" />
        ) : (
          <StoreTrend from={filters.from} to={filters.to} label={metricLabel(selected)} points={board.series.filter((point) => point.metric === selected)} />
        )}
        {definition ? (
          <p className={styles.muted}>
            <strong>{metricLabel(selected)}</strong> : {definition.description}
            {definition.aggregation === "last_day" ? " Valeur relevée chaque jour : ne pas additionner les jours." : ""}
            {UNIT_LABEL[definition.unit] ? ` Unité : ${UNIT_LABEL[definition.unit]}.` : ""} Source : {definition.source}.
          </p>
        ) : null}
      </section>

      <StoreDownloads filters={filters} selectDay={selectDay} />
      <StoreCountries key={JSON.stringify(filters)} filters={filters} />

      <StoreVersionComparison from={filters.from} to={filters.to} defaultPlatform={filters.platform} catalog={catalog.data ?? []} />

      {board ? (
        <section className={styles.panel}>
          <div>
            <h2>Inscriptions sur Zwanga, jour par jour</h2>
            <p className={styles.muted}>
              Comptes créés sur la période (jour UTC) et leur avancement aujourd’hui. Ces chiffres viennent de Zwanga :
              ils ne sont pas rapprochés un à un des téléchargements.
            </p>
          </div>
          <dl className={styles.facts}>
            <div><dt>KYC approuvés / soumis</dt><dd>{percent(board.conversion.kycApprovalPercent)}</dd></div>
            <div><dt>Ont fait un premier trajet</dt><dd>{percent(board.conversion.firstTripPercent)}</dd></div>
            <div><dt>Trajets terminés sur la période</dt><dd>{board.business.completedTrips.toLocaleString("fr-FR")}</dd></div>
            <div><dt>Comptes connectés sur la période</dt><dd>{board.business.accountsWithLatestLoginInPeriod.toLocaleString("fr-FR")}</dd></div>
          </dl>
          {board.cohorts.length ? (
            <div className={shared.tableWrapper}>
              <table className={shared.table}>
                <thead>
                  <tr>
                    <th>Jour</th>
                    <th>Inscrits</th>
                    <th>Conducteurs</th>
                    <th>Passagers</th>
                    <th>KYC envoyés</th>
                    <th>KYC approuvés</th>
                    <th>1er trajet terminé</th>
                  </tr>
                </thead>
                <tbody>
                  {[...board.cohorts].reverse().map((cohort) => (
                    <tr key={cohort.date}>
                      <td>{formatDay(cohort.date)}</td>
                      <td>{cohort.registrations}</td>
                      <td>{cohort.drivers}</td>
                      <td>{cohort.passengers}</td>
                      <td>{cohort.kycSubmitted}</td>
                      <td>{cohort.kycApproved}</td>
                      <td>{cohort.firstTripCompleted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.empty}>Aucune inscription sur la période.</p>
          )}
          <p className={styles.muted}>
            « Comptes connectés » compte les comptes dont la dernière connexion tombe dans la période : ce n’est pas un nombre
            d’utilisateurs actifs par jour.
          </p>
        </section>
      ) : null}
    </>
  );
}

function dimensionLabel(raw: string) {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const parts = Object.entries(value ?? {}).map(([key, item]) =>
      `${key === "country" ? "pays" : key === "version" || key === "versionCode" ? "version" : key} : ${String(item)}`);
    return parts.length ? parts.join(", ") : "Ensemble";
  } catch {
    return raw || "Ensemble";
  }
}
const formatValue = (value: string) => {
  const number = Number(value);
  return value !== "" && Number.isFinite(number) ? number.toLocaleString("fr-FR", { maximumFractionDigits: 4 }) : value;
};

export function StoreMetricHistory({ filters, metric, setMetric, page, setPage }: {
  filters: Filters;
  metric: string;
  setMetric: (value: string) => void;
  page: number;
  setPage: (page: number) => void;
}) {
  const catalog = useGetStoreMetricCatalogQuery();
  const metrics = useGetStoreMetricsQuery({ ...filters, page, limit: 100, metric: metric || undefined }, STORE_DOWNLOAD_REFRESH);
  const data = metrics.currentData;
  return (
    <section className={styles.panel} aria-busy={metrics.isFetching}>
      <div className={styles.panelHead}>
        <div>
          <h2>Historique détaillé</h2>
          <p className={styles.muted}>Chaque valeur importée depuis les stores, avec son découpage et sa date d’import.</p>
        </div>
        {catalog.data?.length ? <MetricSelect catalog={catalog.data} value={metric} onChange={setMetric} platform={filters.platform} allowAll /> : null}
      </div>
      {metrics.error ? (
        <p role="alert" className={styles.alert}>
          {getApiErrorMessage(metrics.error, "Historique indisponible pour le moment.")}
          <button type="button" className={styles.linkButton} onClick={() => void metrics.refetch()}>Réessayer</button>
        </p>
      ) : !data ? (
        <Skeleton height={300} radius="var(--radius-md)" />
      ) : !data.items.length ? (
        <p className={styles.empty}>Aucune valeur importée pour ces filtres.</p>
      ) : (
        <>
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Jour</th>
                  <th>Indicateur</th>
                  <th>Valeur</th>
                  <th>Découpage</th>
                  <th>Importé le</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDay(row.date)}</td>
                    <td>
                      {metricLabel(row.metric)}
                      <span className={styles.cellSub}>{row.definition?.source ?? row.dataset}</span>
                    </td>
                    <td>{formatValue(row.value)} {UNIT_LABEL[row.definition?.unit ?? ""] ?? ""}</td>
                    <td>{dimensionLabel(row.dimension)}</td>
                    <td>{formatDateTime(row.importedAt) || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination total={data.total} page={page} limit={100} onPage={setPage} />
        </>
      )}
    </section>
  );
}
