"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, StickyNote } from "lucide-react";

import {
  useGetStoreDashboardQuery,
  useGetStoreRecordsQuery,
  useGetStoreResourceQuery,
  useStoreActionMutation,
  type MetricDefinition,
  type StorePlatform,
  type StoreRecord,
} from "@/lib/features/stores/storesApi";
import {
  describeBuild,
  describeRelease,
  describeVital,
  formatDateTime,
  formatDay,
  INCIDENT_CATEGORY_LABEL,
  metricLabel,
  type RecordView,
} from "@/lib/features/stores/storeLabels";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./stores.module.css";
import { StatusBadge } from "./StoreCharts";
import { Pagination } from "./StorePagination";
import { useAdminDirectory } from "./useAdminDirectory";
import { StorePerformanceDetails, StoreTerritories } from './StorePerformanceDetails';

type Kind = "release" | "build" | "performance";
const DESCRIBE: Record<Kind, (record: StoreRecord) => RecordView> = {
  release: describeRelease,
  build: describeBuild,
  performance: describeVital,
};
const EMPTY: Record<Kind, string> = {
  release: "Aucune version importée. Lancez un import « Versions » depuis l’onglet Imports.",
  build: "Aucun build importé. Les builds de test ne concernent que l’App Store.",
  performance: "Aucune mesure importée. Lancez un import « Performances » depuis l’onglet Imports.",
};

function Facts({ facts }: { facts: RecordView["facts"] }) {
  if (!facts.length) return null;
  return (
    <dl className={styles.facts}>
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StoreRecordList({ kind, platform, page, setPage, editable, canManageTeam }: {
  kind: Kind;
  platform?: StorePlatform;
  page: number;
  setPage: (page: number) => void;
  editable: boolean;
  canManageTeam: boolean;
}) {
  const [category, setCategory] = useState('');
  const [feedbackBuild, setFeedbackBuild] = useState('');
  const selectedCategory = kind === 'performance' && category &&
    (category !== 'beta_crash' || platform !== 'google') && (category !== 'error_issue' || platform !== 'apple') ? category : undefined;
  const records = useGetStoreRecordsQuery({ kind, platform, page, limit: 25, category: selectedCategory,
    version: selectedCategory === 'beta_crash' ? feedbackBuild.trim() || undefined : undefined });
  const team = useAdminDirectory(canManageTeam);
  const data = records.currentData;
  return (
    <section className={styles.panel} aria-busy={records.isFetching}>
      {kind === 'performance' ? <label className={styles.field}><span>Type de signal</span>
        <select value={selectedCategory ?? ''} onChange={e => { setCategory(e.target.value); setPage(1); }}>
          <option value="">Toutes les performances</option>
          {platform !== 'google' ? <option value="beta_crash">Retours de crash TestFlight</option> : null}
          {platform !== 'apple' ? <option value="error_issue">Erreurs Android</option> : null}
        </select></label> : null}
      {selectedCategory === 'beta_crash' ? <label className={styles.field}><span>Build TestFlight</span>
        <input value={feedbackBuild} maxLength={100} placeholder="Tous les builds, ou par exemple 182" onChange={e => { setFeedbackBuild(e.target.value); setPage(1); }} />
      </label> : null}
      {records.error ? (
        <p role="alert" className={styles.alert}>
          {getApiErrorMessage(records.error, "Données indisponibles pour le moment.")}
          <button type="button" className={styles.linkButton} onClick={() => void records.refetch()}>Réessayer</button>
        </p>
      ) : !data ? (
        <Skeleton height={260} radius="var(--radius-md)" />
      ) : !data.items.length ? (
        <p className={styles.empty}>{EMPTY[kind]}</p>
      ) : (
        <>
          <div className={styles.cards}>
            {data.items.map((record) => {
              const view = DESCRIBE[kind](record);
              return (
                <article key={record.id} className={styles.card}>
                  <div className={styles.cardHead}>
                    <div>
                      <h3>{view.title}</h3>
                      {view.subtitle ? <small>{view.subtitle}</small> : null}
                    </div>
                    <StatusBadge tone={view.status.tone}>{view.status.label}</StatusBadge>
                  </div>
                  <Facts facts={view.facts} />
                  {record.externalId === 'apple.power_performance' ? <StorePerformanceDetails data={record.content.productData} /> : null}
                  {kind === 'release' && record.platform === 'apple' ? <StoreTerritories data={record.content.territoryAvailability} /> : null}
                  {view.items?.length ? (
                    <ul className={styles.subItems}>
                      {view.items.map((item, index) => (
                        <li key={item.title + index}>
                          <div className={styles.cardHead}>
                            <strong>{item.title}</strong>
                            <StatusBadge tone={item.status.tone}>{item.status.label}</StatusBadge>
                          </div>
                          <Facts facts={item.facts} />
                          {item.notes ? <p className={styles.notes}>{item.notes}</p> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {view.notes ? <p className={styles.notes}>{view.notes}</p> : null}
                  {view.link ? (
                    <a className={shared.textLink} href={view.link.href} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={14} aria-hidden="true" /> {view.link.label}
                    </a>
                  ) : null}
                  <p className={styles.muted}>
                    Relevé le {formatDateTime(record.syncedAt) || "—"}
                    {record.isCurrent ? "" : " · ancien relevé, remplacé depuis"}
                  </p>
                  {kind !== "performance" ? <IncidentPanel recordId={record.id} editable={editable} team={team} /> : null}
                  <details className={styles.technical}>
                    <summary>Détails techniques</summary>
                    <pre>{JSON.stringify(record.content, null, 2)}</pre>
                  </details>
                </article>
              );
            })}
          </div>
          <Pagination total={data.total} page={page} limit={25} onPage={setPage} unit="élément" />
        </>
      )}
      <p className={styles.muted}>
        {kind === "performance"
          ? "Les taux journaliers Android et les plantages iOS sont aussi consultables dans Données détaillées › Indicateurs. L’absence de signalement ne garantit pas l’absence d’erreur."
          : "Ces états sont ceux donnés par Google et Apple lors du dernier import : ce ne sont pas des décisions prises par Zwanga."}
      </p>
    </section>
  );
}

type Incident = {
  id: string;
  category: string;
  note: string;
  ownerId?: string | null;
  taskReference?: string | null;
  resolvedAt?: string | null;
  createdAt?: string;
};

function IncidentPanel({ recordId, editable, team }: {
  recordId: string;
  editable: boolean;
  team: ReturnType<typeof useAdminDirectory>;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState("other");
  const [note, setNote] = useState("");
  const [owner, setOwner] = useState("");
  const [task, setTask] = useState("");
  const query = useGetStoreResourceQuery({ resource: `versions/${recordId}/incidents`, page }, { skip: !open });
  const [action, state] = useStoreActionMutation();
  const items = (Array.isArray(query.data) ? query.data : query.data?.items ?? []) as unknown as Incident[];
  const total = Array.isArray(query.data) ? query.data.length : query.data?.total ?? 0;
  const openCount = items.filter((item) => !item.resolvedAt).length;

  const run = async (path: string, body: unknown, success: string) => {
    try {
      await action({ path, body }).unwrap();
      notify(success, "success");
      return true;
    } catch (error) {
      notify(getApiErrorMessage(error, "Modification du suivi refusée."), "error");
      return false;
    }
  };
  const add = async () => {
    const ok = await run(
      `versions/${recordId}/incidents`,
      { category, note: note.trim(), ...(owner ? { ownerId: owner } : {}), ...(task.trim() ? { taskReference: task.trim() } : {}) },
      "Note ajoutée au suivi.",
    );
    if (ok) {
      setNote("");
      setTask("");
    }
  };

  return (
    <details className={styles.technical} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <StickyNote size={13} aria-hidden="true" /> Suivi interne{open && total ? ` (${openCount} ouvert${openCount > 1 ? "s" : ""} sur ${total})` : ""}
      </summary>
      <div className={styles.workflow}>
        <p className={styles.muted}>Notes de l’équipe sur cette version : motif de refus, bug à corriger, suivi d’une soumission. Elles ne sont pas envoyées au store.</p>
        {query.isFetching && !query.data ? <p role="status" className={styles.muted}>Chargement…</p> : null}
        {query.error ? <p role="alert" className={styles.alert}>{getApiErrorMessage(query.error, "Suivi indisponible.")}</p> : null}
        {items.map((item) => (
          <div key={item.id} className={styles.reply}>
            <span>
              {INCIDENT_CATEGORY_LABEL[item.category] ?? item.category} · {formatDay(item.createdAt) || "—"} ·{" "}
              {item.resolvedAt ? `résolu le ${formatDay(item.resolvedAt)}` : "ouvert"}
            </span>
            <p>{item.note}</p>
            <span>
              Responsable : {item.ownerId ? team.name(item.ownerId) : "personne"}
              {item.taskReference ? ` · Référence : ${item.taskReference}` : ""}
            </span>
            {editable && !item.resolvedAt ? (
              <button type="button" className={styles.linkButton} disabled={state.isLoading} onClick={() => void run(`incidents/${item.id}/resolve`, undefined, "Note marquée comme résolue.")}>
                <CheckCircle2 size={13} aria-hidden="true" /> Marquer comme résolu
              </button>
            ) : null}
          </div>
        ))}
        {open && !query.isFetching && !items.length && !query.error ? <p className={styles.muted}>Aucune note pour cette version.</p> : null}
        {total > 25 ? <Pagination total={total} page={page} limit={25} onPage={setPage} unit="note" /> : null}
        {editable ? (
          <div className={styles.formGrid}>
            <label className={styles.field}>
              <span>Sujet</span>
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                {Object.entries(INCIDENT_CATEGORY_LABEL).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>
            {team.available ? (
              <label className={styles.field}>
                <span>Responsable</span>
                <select value={owner} onChange={(event) => setOwner(event.target.value)}>
                  <option value="">Personne</option>
                  {team.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                </select>
              </label>
            ) : null}
            <label className={styles.field}>
              <span>Lien ou n° de ticket</span>
              <input value={task} maxLength={500} placeholder="Facultatif" onChange={(event) => setTask(event.target.value)} />
            </label>
            <label className={styles.field} style={{ gridColumn: "1 / -1" }}>
              <span>Note</span>
              <textarea value={note} maxLength={5000} rows={3} placeholder="Ex. : Apple demande une démo du compte conducteur." onChange={(event) => setNote(event.target.value)} />
            </label>
            <button type="button" className={shared.primaryButton} disabled={state.isLoading || !note.trim()} onClick={() => void add()}>
              Ajouter la note
            </button>
          </div>
        ) : null}
      </div>
    </details>
  );
}

const SNAPSHOT = /Rate$|installed_base|active_installed_devices/;

export function StoreVersionComparison({ from, to, defaultPlatform, catalog }: {
  from: string;
  to: string;
  defaultPlatform?: StorePlatform;
  catalog: MetricDefinition[];
}) {
  const [platform, setPlatform] = useState<StorePlatform>(defaultPlatform ?? "google");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [selected, setSelected] = useState<{ a: string; b: string; platform: StorePlatform } | null>(null);
  const first = useGetStoreDashboardQuery({ from, to, platform: selected?.platform, version: selected?.a }, { skip: !selected });
  const second = useGetStoreDashboardQuery({ from, to, platform: selected?.platform, version: selected?.b }, { skip: !selected });
  const loading = first.isFetching || second.isFetching;
  const keys = [...new Set([...(first.data?.series ?? []), ...(second.data?.series ?? [])].map((row) => row.metric))];
  const summarize = (rows: { metric: string; date: string; value: string }[] | undefined, metric: string) => {
    const values = rows?.filter((row) => row.metric === metric) ?? [];
    if (!values.length) return "Indisponible";
    const aggregation = catalog.find((item) => item.id === metric)?.aggregation;
    // Un taux ou un parc installé ne s'additionne pas d'un jour à l'autre.
    if (aggregation ? aggregation !== "sum" : SNAPSHOT.test(metric)) {
      const last = values.at(-1)!;
      return `${Number(last.value).toLocaleString("fr-FR", { maximumFractionDigits: 4 })} (au ${formatDay(last.date)})`;
    }
    return `${values.reduce((sum, row) => sum + Number(row.value), 0).toLocaleString("fr-FR")} au total`;
  };

  return (
    <section className={styles.panel}>
      <div>
        <h2>Comparer deux versions</h2>
        <p className={styles.muted}>
          Les mêmes indicateurs, sur la même période, pour deux versions de l’app. Utile pour vérifier qu’une nouvelle version
          ne plante pas plus que la précédente.
        </p>
      </div>
      <form
        className={styles.formGrid}
        onSubmit={(event) => {
          event.preventDefault();
          if (a.trim() && b.trim()) setSelected({ a: a.trim(), b: b.trim(), platform });
        }}
      >
        <div className={styles.filterGroup}>
          <span>Store</span>
          <div className={styles.chips}>
            {(["google", "apple"] as const).map((value) => (
              <button key={value} type="button" className={styles.chip} aria-pressed={platform === value} onClick={() => setPlatform(value)}>
                {value === "google" ? "Google Play" : "App Store"}
              </button>
            ))}
          </div>
        </div>
        <label className={styles.field}>
          <span>Première version</span>
          <input value={a} maxLength={100} placeholder={platform === "google" ? "Ex. 41" : "Ex. 1.4.0"} onChange={(event) => setA(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Seconde version</span>
          <input value={b} maxLength={100} placeholder={platform === "google" ? "Ex. 42" : "Ex. 1.5.0"} onChange={(event) => setB(event.target.value)} />
        </label>
        <button type="submit" className={shared.secondaryButton} disabled={!a.trim() || !b.trim() || loading}>
          {loading ? "Comparaison…" : "Comparer"}
        </button>
      </form>
      <p className={styles.muted}>
        {platform === "google"
          ? "Pour Google Play, saisissez le numéro de build (« versionCode »)."
          : "Pour l’App Store, saisissez le numéro de version tel qu’il apparaît dans les rapports Apple."}
      </p>
      {first.error || second.error ? (
        <p role="alert" className={styles.alert}>{getApiErrorMessage(first.error || second.error, "Comparaison indisponible.")}</p>
      ) : null}
      {selected && !loading && !first.error && !second.error ? (
        keys.length ? (
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Indicateur</th>
                  <th>Version {selected.a}</th>
                  <th>Version {selected.b}</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key}>
                    <td>{metricLabel(key)}</td>
                    <td>{summarize(first.data?.series, key)}</td>
                    <td>{summarize(second.data?.series, key)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.empty}>Le store ne fournit pas de chiffres par version pour ces numéros et cette période.</p>
        )
      ) : null}
    </section>
  );
}
