"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";

import {
  useGetStoreDiagnosticsQuery,
  type StorePlatform,
  type StoreStatus,
  type StoreTask,
} from "@/lib/features/stores/storesApi";
import { canImportSource, sourceBadge, sourceImportMessage, sourceNeedsAction } from "@/lib/features/stores/storeAvailability";
import { storeIssueMessage } from "@/lib/features/stores/storeWorkspace";
import { STORE_PLATFORM_LABEL } from "@/lib/features/stores/storeMonitoring";
import { formatDateTime } from "@/lib/features/stores/storeLabels";
import { STORE_DOWNLOAD_REFRESH } from "@/lib/features/stores/storePresentation";

import shared from "../styles/page.module.css";
import styles from "./stores.module.css";
import { StatusBadge } from "./StoreCharts";

const SOURCE_NAME: Record<string, (platform: StorePlatform) => string> = {
  reviews: () => "Avis et réponses",
  reports: () => "Téléchargements et statistiques",
  catalog: (platform) => (platform === "google" ? "Versions et pistes de test" : "Versions et builds"),
  vitals: () => "Plantages et performances",
};
/**
 * Un bandeau discret : « tout va bien » replié, ou le nombre de sources à
 * vérifier avec, au clic, la cause et l'action possible pour chacune.
 */
export function StoreAvailability({
  status,
  platform,
  task,
  openTab,
  start,
  importing,
  validRange,
}: {
  status: StoreStatus;
  platform?: StorePlatform;
  task?: StoreTask;
  openTab: (tab: string) => void;
  start: (platform: StorePlatform, task: StoreTask) => void;
  importing: boolean;
  validRange: boolean;
}) {
  const result = useGetStoreDiagnosticsQuery(undefined, STORE_DOWNLOAD_REFRESH);
  const can = (permission: string) => status.permissions.includes(permission);
  const rows = (result.currentData?.platforms ?? [])
    .filter((item) => !platform || item.platform === platform)
    .flatMap((item) => item.sources.filter((source) => !task || source.task === task).map((source) => ({ platform: item.platform, source })));
  const issues = rows.filter(({ source }) => sourceNeedsAction(source));
  const processing = rows.some(({ source }) => ["pending", "running"].includes(source.lastJob?.state ?? ""));
  const empty = rows.some(({ source }) => source.lastJob?.state === "succeeded" && source.lastJob.processed === 0);

  if (result.error)
    return (
      <p role="status" className={styles.warning}>
        L’état des sources de données n’a pas pu être vérifié : certains chiffres peuvent manquer.
        <button type="button" className={styles.linkButton} disabled={result.isFetching} onClick={() => void result.refetch()}>Réessayer</button>
      </p>
    );
  if (!rows.length) return null;

  return (
    <details className={`${styles.sources} ${issues.length ? "" : styles.sourcesOk}`} aria-label="Disponibilité des données">
      <summary>
        {issues.length ? (
          <>
            <AlertTriangle size={16} aria-hidden="true" className={styles.ko} />
            {issues.length} source{issues.length > 1 ? "s" : ""} de données à vérifier
            <small>Certains chiffres peuvent manquer ou ne plus être à jour. Voir le détail</small>
          </>
        ) : (
          <>
            <CheckCircle2 size={16} aria-hidden="true" className={styles.ok} />
            {processing ? "Import en cours" : empty ? "Imports terminés" : "Données disponibles"}
            <small>{processing ? "Le résultat sera visible après traitement." : empty ? "Au moins une source n’a renvoyé aucun nouvel élément." : "Toutes les sources sont à jour."} Voir le détail</small>
          </>
        )}
      </summary>
      <ul className={styles.sourceList}>
        {rows.map(({ platform: provider, source }) => {
          const reason = source.reasonCode ? storeIssueMessage(source.reasonCode) : "";
          const badge = sourceBadge(source);
          const configurable = ["configuration_required", "disabled", "unchecked", "unavailable"].includes(source.state);
          return (
            <li key={provider + source.task}>
              <div>
                <strong>{SOURCE_NAME[source.task]?.(provider) ?? source.task}</strong>
                <span className={styles.cellSub}>{STORE_PLATFORM_LABEL[provider]}</span>
              </div>
              <div>
                <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                <p>{reason || sourceImportMessage(source)}</p>
                {reason && source.lastJob?.errorCode && source.lastJob.errorCode !== source.reasonCode && (
                  <p>{sourceImportMessage(source)}</p>
                )}
                {source.lastJob ? (
                  <p className={styles.muted}>Dernier import : {formatDateTime(source.lastJob.completedAt ?? source.lastJob.createdAt) || "—"}</p>
                ) : null}
                {source.missingVariables.length && can("store.integrations.manage") ? (
                  <p className={styles.muted}>Réglages serveur manquants : {source.missingVariables.join(", ")}.</p>
                ) : null}
              </div>
              <div className={styles.sourceActions}>
                {can("store.sync.execute") && canImportSource(source) ? (
                  <button type="button" className={shared.secondaryButton} disabled={importing || !validRange} onClick={() => start(provider, source.task)}>
                    Importer maintenant
                  </button>
                ) : null}
                {source.reasonCode === "APPLE_ANALYTICS_REQUEST_REQUIRED" && can("store.sync.read") && can("store.integrations.manage") ? (
                  <button type="button" className={shared.secondaryButton} onClick={() => openTab("syncs")}>Demander les rapports Apple</button>
                ) : configurable && can("store.integrations.manage") ? (
                  <button type="button" className={shared.secondaryButton} onClick={() => openTab("configuration")}>Vérifier la connexion</button>
                ) : configurable ? (
                  <span className={styles.muted}>À signaler à un administrateur.</span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <p className={styles.muted}>
        Chaque source a ses propres accès : les avis peuvent arriver alors que les statistiques manquent. Les stores publient
        leurs chiffres avec un à trois jours de retard, et Apple masque les petits volumes pour protéger la vie privée.
      </p>
    </details>
  );
}
