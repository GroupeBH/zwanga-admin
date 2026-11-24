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
export function sourceImportMessage(source: StoreSource) {
  const job = source.lastJob;
  if (!job) return "Aucun import lancé pour cette application.";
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
      ? "Le dernier import n’a pas abouti. Consultez Synchronisations."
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
export function canImportSource(source: StoreSource) {
  return (
    !["disabled", "configuration_required"].includes(source.state) &&
    !["pending", "running"].includes(source.lastJob?.state ?? "") &&
    source.reasonCode !== "APPLE_ANALYTICS_REQUEST_REQUIRED"
  );
}
