import type { StoreDiagnostics } from "./storesApi";
import { storeIssueMessage } from "./storeWorkspace";

export type StoreSource =
  StoreDiagnostics["platforms"][number]["sources"][number];
export function integrationAccessState(integration: {
  state: string;
  capabilities: Record<string, { available: boolean }> | null;
}) {
  return integration.state === "error" &&
    Object.values(integration.capabilities ?? {}).some((c) => c.available)
    ? "partial"
    : integration.state;
}
export const CAPABILITY_LABEL: Record<string, string> = {
  publisher_reviews_read: "Avis Google Play",
  statistics_read: "Rapports statistiques Google Play",
  android_vitals_read: "Android Vitals",
  application_read: "Fiche de l’application",
  reviews_read: "Avis Apple",
  versions_read: "Versions Apple",
  builds_read: "Builds et TestFlight",
  analytics_read: "Accès Apple Analytics",
  analytics_reports_requested: "Génération des rapports Apple demandée",
};
export const SOURCE_STATE_LABEL = {
  disabled: "Désactivée",
  configuration_required: "Configuration requise",
  unavailable: "Accès à vérifier",
  unchecked: "Accès non vérifié",
  ready: "Accès vérifié",
};
/**
 * Au-delà de 36 heures sans import réussi, les données ne reflètent plus les
 * stores : c'est le même seuil que l'alerte « données anciennes » du serveur.
 */
export const STALE_AFTER_HOURS = 36;
/** Le worker passe toutes les 30 secondes : une attente plus longue est anormale. */
export const STUCK_AFTER_MINUTES = 15;
const since = (value: string | null | undefined, now: number) => {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? now - time : null;
};
/** Durée lisible, arrondie à l'heure ou au jour : « 3 heures », « 21 jours ». */
export function durationLabel(ms: number) {
  const hours = Math.max(1, Math.round(ms / 3600000));
  if (hours < 48) return `${hours} heure${hours > 1 ? "s" : ""}`;
  const days = Math.round(hours / 24);
  return `${days} jours`;
}
/** Dernier import réussi trop ancien : les chiffres affichés sont périmés. */
export function sourceStaleFor(source: StoreSource, now = Date.now()) {
  const job = source.lastJob;
  if (job?.state !== "succeeded") return null;
  const age = since(job.completedAt ?? job.createdAt, now);
  return age !== null && age > STALE_AFTER_HOURS * 3600000 ? age : null;
}
/** Import demandé mais jamais pris en charge : le serveur ne le traite pas. */
export function sourceStuckFor(source: StoreSource, now = Date.now()) {
  const job = source.lastJob;
  if (job?.state !== "pending") return null;
  const age = since(job.createdAt, now);
  return age !== null && age > STUCK_AFTER_MINUTES * 60000 ? age : null;
}
/** Dernier import réussi, toutes sources confondues. */
export function lastSuccessfulImport(sources: StoreSource[]) {
  return sources
    .map((source) => (source.lastJob?.state === "succeeded" ? source.lastJob.completedAt ?? source.lastJob.createdAt : null))
    .filter((value): value is string => !!value && Number.isFinite(Date.parse(value)))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}
export function sourceImportMessage(source: StoreSource, now = Date.now()) {
  const job = source.lastJob;
  if (!job) return "Aucun import lancé pour cette application.";
  const stuck = sourceStuckFor(source, now);
  if (stuck !== null)
    return `Import demandé il y a ${durationLabel(stuck)} mais jamais traité par le serveur. Signalez-le à l’équipe technique.`;
  const stale = sourceStaleFor(source, now);
  if (stale !== null)
    return `Dernier import réussi il y a ${durationLabel(stale)} : ces données ne sont plus à jour. Lancez un nouvel import.`;
  if (job.state === "pending")
    return "Import en attente de traitement par le serveur.";
  if (job.state === "running") return "Import en cours.";
  if (
    job.state !== "succeeded" &&
    job.errorCode &&
    job.errorCode === source.reasonCode
  )
    return "Le dernier import n’a pas abouti. Consultez le diagnostic d’accès.";
  if (job.state !== "succeeded")
    return storeIssueMessage(job.errorCode) === "—"
      ? "Le dernier import n’a pas abouti. Consultez l’onglet Imports."
      : storeIssueMessage(job.errorCode);
  return job.processed === 0
    ? "Import terminé sans donnée retournée par le store."
    : "Import terminé. Les chiffres disponibles dépendent de la période et des filtres.";
}
export function sourceHealth(sources: StoreSource[]) {
  if (!sources.length || sources.every((s) => s.state === "unchecked"))
    return { label: "Accès non vérifiés", tone: "neutral" as const };
  const ready = sources.filter((s) => s.state === "ready").length;
  if (ready === sources.length)
    return { label: "Accès vérifiés", tone: "good" as const };
  return {
    label: ready ? "Accès partiels" : "Accès à vérifier",
    tone: "warning" as const,
  };
}
/** Une source demande l'attention si son accès, son dernier import ou sa fraîcheur pose problème. */
export function sourceNeedsAction(source: StoreSource, now = Date.now()) {
  return (
    source.state !== "ready" ||
    !source.lastJob ||
    !["succeeded", "pending", "running"].includes(source.lastJob.state) ||
    sourceStaleFor(source, now) !== null ||
    sourceStuckFor(source, now) !== null
  );
}
/** Étiquette courte d'une source : l'accès d'abord, puis la fraîcheur des données. */
export function sourceBadge(source: StoreSource, now = Date.now()): { label: string; tone: "good" | "warning" | "neutral" } {
  if (sourceStuckFor(source, now) !== null) return { label: "Import bloqué", tone: "warning" };
  if (source.lastJob?.state === "pending") return { label: "En attente", tone: "neutral" };
  if (source.lastJob?.state === "running") return { label: "En cours", tone: "neutral" };
  if (source.lastJob?.state === "failed" && source.lastJob.errorCode === "STORE_PARTIAL_IMPORT")
    return { label: "Import incomplet", tone: "warning" };
  if (source.state !== "ready")
    return {
      label: SOURCE_STATE_LABEL[source.state] ?? source.state,
      tone: source.state === "unchecked" || source.state === "disabled" ? "neutral" : "warning",
    };
  if (sourceStaleFor(source, now) !== null) return { label: "Pas à jour", tone: "warning" };
  if (!source.lastJob) return { label: "Jamais importé", tone: "warning" };
  if (source.lastJob.state === "unavailable") return { label: "Pas encore de données", tone: "warning" };
  if (sourceNeedsAction(source, now)) return { label: "Dernier import en échec", tone: "warning" };
  if (source.lastJob.processed === 0) return { label: "Aucun nouvel élément", tone: "neutral" };
  return { label: "À jour", tone: "good" };
}
export function canImportSource(source: StoreSource) {
  return (
    !["disabled", "configuration_required"].includes(source.state) &&
    !["pending", "running"].includes(source.lastJob?.state ?? "") &&
    source.reasonCode !== "APPLE_ANALYTICS_REQUEST_REQUIRED"
  );
}
