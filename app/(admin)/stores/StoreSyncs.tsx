"use client";

import { useRef } from "react";
import { DownloadCloud, FileBarChart, RotateCcw } from "lucide-react";

import {
  useGetStoreDiagnosticsQuery,
  useGetStoreJobsQuery,
  useRequestAppleAnalyticsMutation,
  useRetryStoreSyncMutation,
  type StorePlatform,
  type StoreStatus,
  type StoreTask,
} from "@/lib/features/stores/storesApi";
import { createRequestIntent, stateLabel } from "@/lib/features/mobileOperations/mobilePresentation";
import { jobTone, relativeTime, STORE_PLATFORM_LABEL, STORE_TASK_LABEL } from "@/lib/features/stores/storeMonitoring";
import { storeIssueMessage } from "@/lib/features/stores/storeWorkspace";
import { canImportSource, lastSuccessfulImport, sourceHealth } from "@/lib/features/stores/storeAvailability";
import { formatDateTime, formatDay, SYNC_TASK } from "@/lib/features/stores/storeLabels";
import { STORE_DOWNLOAD_REFRESH } from "@/lib/features/stores/storePresentation";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./stores.module.css";
import { StatusBadge } from "./StoreCharts";
import { Pagination } from "./StorePagination";

const TASKS: StoreTask[] = ["reviews", "catalog", "reports", "vitals", "connection"];
const RUNNING = ["pending", "queued", "running"];
/** Ce que « Tout importer » récupère : les données, sans le test de connexion. */
const DATA_TASKS: StoreTask[] = ["reviews", "catalog", "reports", "vitals"];

export function StoreSyncs({ status, permissions, platform, period, page, setPage, start, startAll, bulk, importing }: {
  status: StoreStatus;
  permissions: string[];
  platform?: StorePlatform;
  period: { from: string; to: string; valid: boolean };
  page: number;
  setPage: (page: number) => void;
  start: (platform: StorePlatform, task: StoreTask) => Promise<void>;
  startAll: (platform: StorePlatform, tasks: StoreTask[]) => Promise<void>;
  bulk: StorePlatform | null;
  importing: boolean;
}) {
  const can = (permission: string) => permissions.includes(permission);
  const jobs = useGetStoreJobsQuery({ page, limit: 25, platform }, { pollingInterval: 15000, skipPollingIfUnfocused: true });
  const diagnostics = useGetStoreDiagnosticsQuery(undefined, STORE_DOWNLOAD_REFRESH);
  const [retry, retrying] = useRetryStoreSyncMutation();
  const [requestApple, requesting] = useRequestAppleAnalyticsMutation();
  const intent = useRef(createRequestIntent());
  const appleNeeded = diagnostics.currentData?.platforms
    .find((item) => item.platform === "apple")
    ?.sources.some((source) => source.reasonCode === "APPLE_ANALYTICS_REQUEST_REQUIRED");
  const platforms = (["google", "apple"] as const).filter((item) => !platform || item === platform);
  const data = jobs.currentData;

  const relaunch = async (id: string) => {
    const key = `retry:${id}`;
    try {
      await retry({ id, requestId: intent.current.id(key) }).unwrap();
      intent.current.complete(key);
      notify("Import relancé.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Relance non confirmée. Actualisez la liste avant de recommencer."), "error");
    }
  };
  const askApple = async (accessType: 'ONGOING' | 'ONE_TIME_SNAPSHOT' = 'ONGOING') => {
    const confirmed = await confirmAction({
      title: "Demander les rapports à Apple ?",
      message: accessType === 'ONE_TIME_SNAPSHOT' ? 'Demander un instantané historique disponible chez Apple. Il sera importé lors des prochains imports. Les limites de conservation et de confidentialité Apple restent applicables ; un instantané déjà existant sera réutilisé.' : "Apple commencera à produire chaque jour les rapports de téléchargements et d’usage de l’app. Les premiers chiffres peuvent mettre plusieurs jours à arriver.",
      confirmLabel: "Demander les rapports",
    });
    if (!confirmed) return;
    try {
      await requestApple({ requestId: intent.current.id(`apple-analytics:${accessType}`), accessType }).unwrap();
      intent.current.complete(`apple-analytics:${accessType}`);
      notify("Demande envoyée à Apple. Les premiers rapports arriveront dans quelques jours.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Demande non confirmée. Consultez la liste des imports avant de recommencer."), "error");
    }
  };

  return (
    <>
      {can("store.sync.execute") ? (
        <section className={styles.panel}>
          <div>
            <h2>Importer maintenant</h2>
            <p className={styles.muted}>{status.executor === 'bullmq'
              ? 'Les imports sont confiés au worker BullMQ. Le planificateur API est désactivé.'
              : status.executor === 'api_cron'
                ? 'Le planificateur API est actif. Un worker BullMQ peut aussi traiter les imports.'
                : 'Configuration de l’exécuteur indisponible.'} L’historique précise le dernier exécuteur connu pour chaque import.</p>
            <p className={styles.muted}>
              {status.scheduled
                ? "Les imports automatiques tournent en continu. Lancez-en un pour avoir tout de suite les derniers chiffres"
                : "Les imports automatiques sont arrêtés sur le serveur : c’est ici que l’on fait venir les données des stores. « Tout importer » récupère avis, versions, statistiques et performances"}
              , du {formatDay(period.from)} au {formatDay(period.to)} (période choisie ci-dessus).
            </p>
          </div>
          <div className={styles.cards}>
            {platforms.map((provider) => {
              const config = status.platforms.find((item) => item.platform === provider);
              const configured = config?.configured === true;
              const sources = diagnostics.currentData?.platforms.find((item) => item.platform === provider)?.sources;
              const health = configured && sources ? sourceHealth(sources) : null;
              const last = sources ? lastSuccessfulImport(sources) : null;
              const catalogBlocked = provider === "google" && status.features?.googleTemporaryEdits === false;
              // Sans diagnostic, le serveur reste juge : il refuse ce qui ne peut pas être importé.
              const ready = DATA_TASKS.filter((task) => {
                if (task === "catalog" && catalogBlocked) return false;
                const source = sources?.find((item) => item.task === task);
                return !source || canImportSource(source);
              });
              return (
                <div key={provider} className={styles.card}>
                  <div className={styles.cardHead}>
                    <h3>{STORE_PLATFORM_LABEL[provider]}</h3>
                    <StatusBadge tone={!configured ? "warning" : health?.tone ?? "neutral"}>
                      {!configured ? "Réglages serveur incomplets" : health?.label ?? "Accès non vérifiés"}
                    </StatusBadge>
                  </div>
                  {!configured ? (
                    <p className={styles.muted}>Les accès serveur sont incomplets : vérifiez Réglages › Connexions aux stores.</p>
                  ) : sources ? (
                    <p className={styles.muted}>{last ? `Dernier import réussi ${relativeTime(last)} (${formatDateTime(last)}).` : "Aucun import n’a encore réussi pour ce store."}</p>
                  ) : null}
                  <button type="button" className={shared.primaryButton} disabled={importing || !period.valid || !configured || !ready.length}
                    title={!ready.length && configured ? "Aucune donnée importable pour le moment : consultez l’état des sources." : undefined}
                    onClick={() => void startAll(provider, ready)}>
                    <DownloadCloud size={16} aria-hidden="true" />
                    {bulk === provider ? "Demandes en cours…" : `Tout importer (${ready.length})`}
                  </button>
                  <p className={styles.muted}>Ou une seule catégorie :</p>
                  <div className={styles.taskButtons}>
                    {TASKS.map((task) => {
                      const blocked = task === "catalog" && catalogBlocked;
                      return (
                        <button key={task} type="button" className={styles.taskButton} disabled={importing || !period.valid || !configured || blocked}
                          title={blocked ? "La lecture des versions Google n’est pas autorisée sur ce serveur." : undefined}
                          onClick={() => void start(provider, task)}>
                          <strong>{SYNC_TASK[task].label}</strong>
                          <small>{blocked ? "Non autorisé sur ce serveur" : SYNC_TASK[task].hint}</small>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {can("store.integrations.manage") && (!platform || platform === "apple") ? (
        <section className={appleNeeded ? styles.warning : styles.info}>
          <FileBarChart size={18} aria-hidden="true" />
          <span style={{ flex: "1 1 320px" }}>
            <strong>Rapports Apple.</strong>{" "}
            {appleNeeded
              ? "Apple n’a pas encore été invité à produire les rapports de statistiques : sans cette demande, les téléchargements iOS restent vides."
              : "La production des rapports a déjà été demandée ou n’est pas nécessaire. Refaire la demande ne crée pas de doublon."}
          </span>
          <button type="button" className={appleNeeded ? shared.primaryButton : shared.secondaryButton} disabled={requesting.isLoading} onClick={() => void askApple()}>
            Demander les rapports Apple
          </button>
          <button type="button" className={shared.secondaryButton} disabled={requesting.isLoading} onClick={() => void askApple('ONE_TIME_SNAPSHOT')}>Demander l’historique Apple</button>
        </section>
      ) : null}

      <section className={styles.panel} aria-busy={jobs.isFetching}>
        <div className={styles.panelHead}>
          <div>
            <h2>Historique des imports</h2>
            <p className={styles.muted}>Actualisé toutes les 15 secondes tant que la page est ouverte.</p>
          </div>
        </div>
        {jobs.error ? (
          <p role="alert" className={styles.alert}>
            {getApiErrorMessage(jobs.error, "Historique indisponible pour le moment.")}
            <button type="button" className={styles.linkButton} onClick={() => void jobs.refetch()}>Réessayer</button>
          </p>
        ) : !data ? (
          <Skeleton height={260} radius="var(--radius-md)" />
        ) : !data.items.length ? (
          <p className={styles.empty}>Aucun import pour le moment.</p>
        ) : (
          <>
            <div className={shared.tableWrapper}>
              <table className={shared.table}>
                <thead>
                  <tr>
                    <th>Données</th>
                    <th>État</th>
                    <th>Résultat</th>
                    <th>Lancé</th>
                    <th>Détail</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((job) => {
                    const retryable = can("store.sync.execute") && !["reply", "analytics_request"].includes(job.task) && ["failed", "unavailable", "unknown"].includes(job.state);
                    return (
                      <tr key={job.id} title={`Référence : ${job.id}`}>
                        <td>
                          {SYNC_TASK[job.task]?.label ?? STORE_TASK_LABEL[job.task] ?? job.task}
                          <span className={styles.cellSub}>{STORE_PLATFORM_LABEL[job.platform]}</span>
                          {job.execution && <span className={styles.cellSub}>
                            {job.execution.executor === "bullmq" ? "Worker BullMQ" : "Planificateur API"}
                          </span>}
                        </td>
                        <td>
                          <StatusBadge tone={jobTone(job.state)} running={RUNNING.includes(job.state)}>{job.state === "failed" && job.errorCode === "STORE_PARTIAL_IMPORT" ? "Import incomplet" : stateLabel(job.state)}</StatusBadge>
                        </td>
                        <td>
                          {job.processed.toLocaleString("fr-FR")} élément{job.processed > 1 ? "s" : ""}
                          <span className={styles.cellSub}>{job.attempts} tentative{job.attempts > 1 ? "s" : ""}</span>
                        </td>
                        <td>
                          {relativeTime(job.createdAt)}
                          <span className={styles.cellSub}>{formatDateTime(job.createdAt)}</span>
                        </td>
                        <td>
                          {job.execution?.issues.length ? (
                            <details>
                              <summary>Voir les sources en échec ({job.execution.issues.length})</summary>
                              <ul>
                                {job.execution.issues.map(({ source, code }, index) => (
                                  <li key={index}>
                                    <strong>{source}</strong>
                                    <span className={styles.cellSub}>{storeIssueMessage(code)}</span>
                                    <code>{code}</code>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          ) : job.errorCode ? storeIssueMessage(job.errorCode) : <span className={styles.muted}>—</span>}
                        </td>
                        <td>
                          {retryable ? (
                            <button type="button" className={shared.secondaryButton} disabled={retrying.isLoading} onClick={() => void relaunch(job.id)}>
                              <RotateCcw size={14} aria-hidden="true" />
                              Relancer
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination total={data.total} page={page} limit={25} onPage={setPage} unit="import" />
          </>
        )}
        <p className={styles.muted}>
          Un état « incertain » n’est jamais relancé automatiquement : vérifiez d’abord sur la console Google Play ou App Store
          Connect que l’action n’a pas déjà eu lieu.
        </p>
      </section>
    </>
  );
}
