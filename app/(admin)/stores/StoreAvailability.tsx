"use client";
import {
  useGetStoreDiagnosticsQuery,
  type StorePlatform,
  type StoreStatus,
  type StoreTask,
} from "@/lib/features/stores/storesApi";
import {
  SOURCE_STATE_LABEL,
  sourceImportMessage,
  canImportSource,
} from "@/lib/features/stores/storeAvailability";
import { storeIssueMessage } from "@/lib/features/stores/storeWorkspace";
import {
  STORE_TASK_LABEL,
  STORE_PLATFORM_LABEL,
} from "@/lib/features/stores/storeMonitoring";
import { dateLabel } from "@/lib/features/mobileOperations/mobilePresentation";
import { STORE_DOWNLOAD_REFRESH } from "@/lib/features/stores/storePresentation";
import shared from "../styles/page.module.css";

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
  const platforms =
    result.currentData?.platforms.filter(
      (p) => !platform || p.platform === platform,
    ) ?? [];
  const hasIssue = platforms.some((p) =>
    p.sources.some(
      (s) =>
        (!task || s.task === task) &&
        (s.state !== "ready" ||
          !s.lastJob ||
          !["succeeded", "pending", "running"].includes(s.lastJob.state)),
    ),
  );
  const can = (permission: string) => status.permissions.includes(permission);
  return (
    <section
      className={shared.section}
      aria-label="Disponibilité des sources Store"
    >
      <details open={hasIssue}>
        <summary>
          Disponibilité des données · vérifier les sources et les imports
        </summary>
        <p className={shared.mutedText}>
          Chaque source a ses propres accès. Un test de connexion ne charge pas
          les statistiques. Consultez ici les prérequis et le dernier import
          pour comprendre un chiffre manquant.
        </p>
        {result.isFetching && !result.currentData && (
          <p role="status">Chargement du diagnostic…</p>
        )}
        {result.error && (
          <p role="alert" className={shared.errorText}>
            Impossible de charger le diagnostic des sources. Réessayez ou
            contactez un administrateur si l’erreur persiste.
            <button
              className={shared.secondaryButton}
              disabled={result.isFetching}
              onClick={() => result.refetch()}
            >
              Réessayer le diagnostic
            </button>
          </p>
        )}
        {platforms.map((p) => (
          <div key={p.platform}>
            <h3>
              {STORE_PLATFORM_LABEL[p.platform]} ·{" "}
              {p.appId ?? "Application non configurée"}
            </h3>
            <p className={shared.mutedText}>
              Dernier test des accès : {dateLabel(p.checkedAt)}.
            </p>
            <div className={shared.tableWrapper}>
              <table className={shared.table}>
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Accès</th>
                    <th>Dernier import</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {p.sources
                    .filter((s) => !task || s.task === task)
                    .map((s) => (
                      <tr key={s.task}>
                        <td>
                          {
                            {
                              reviews: "Avis et réponses",
                              reports: "Téléchargements et statistiques",
                              catalog:
                                p.platform === "google"
                                  ? "Versions et pistes"
                                  : "Versions et builds",
                              vitals: "Performances et plantages",
                            }[s.task]
                          }
                        </td>
                        <td>
                          <strong>{SOURCE_STATE_LABEL[s.state]}</strong>
                          {s.reasonCode && (
                            <p>{storeIssueMessage(s.reasonCode)}</p>
                          )}
                          {!!s.missingVariables.length && (
                            <small>
                              Configuration serveur :{" "}
                              {s.missingVariables.join(", ")}.
                            </small>
                          )}
                        </td>
                        <td>
                          {sourceImportMessage(s)}
                          {s.lastJob && (
                            <p className={shared.mutedText}>
                              {dateLabel(
                                s.lastJob.completedAt ?? s.lastJob.createdAt,
                              )}
                            </p>
                          )}
                        </td>
                        <td>
                          {can("store.sync.execute") && canImportSource(s) && (
                            <button
                              className={shared.secondaryButton}
                              disabled={importing || !validRange}
                              onClick={() => start(p.platform, s.task)}
                            >
                              Importer{" "}
                              {STORE_TASK_LABEL[s.task]?.toLowerCase() ??
                                s.task}
                            </button>
                          )}
                          {(s.state === "configuration_required" ||
                            s.state === "disabled" ||
                            s.state === "unchecked" ||
                            s.state === "unavailable") &&
                            (can("store.integrations.manage") ? (
                              <button
                                className={shared.secondaryButton}
                                onClick={() => openTab("configuration")}
                              >
                                Vérifier la configuration
                              </button>
                            ) : (
                              <p>
                                Demandez à un administrateur de vérifier cet
                                accès.
                              </p>
                            ))}
                          {s.reasonCode ===
                            "APPLE_ANALYTICS_REQUEST_REQUIRED" &&
                            can("store.integrations.manage") &&
                            can("store.sync.read") && (
                              <button
                                className={shared.secondaryButton}
                                onClick={() => openTab("syncs")}
                              >
                                Configurer les rapports Apple
                              </button>
                            )}
                          {s.lastJob && can("store.sync.read") && (
                            <button
                              className={shared.secondaryButton}
                              onClick={() => openTab("syncs")}
                            >
                              Voir le suivi
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <p className={shared.helpText}>
              {p.platform === "google"
                ? "Statistiques : rapports du bucket Google Play, distincts des avis et d’Android Vitals. Un rapport récent peut ne pas encore être publié."
                : "Apple Analytics : demande de génération préalable, puis attente des premiers rapports. Les seuils de confidentialité peuvent masquer certains chiffres."}
            </p>
          </div>
        ))}
        <button
          className={shared.secondaryButton}
          disabled={result.isFetching}
          onClick={() => result.refetch()}
        >
          Actualiser le diagnostic
        </button>
      </details>
    </section>
  );
}
