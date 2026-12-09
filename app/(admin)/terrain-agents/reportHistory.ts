/** Historique des rapports journaliers : l'agent ne voit que la dernière version, Zwanga les garde toutes. */
import type { FieldReportVersion as ReportVersion } from "@/lib/features/partners/fieldAgentsApi";

export type VersionField = "contactsCount" | "zone" | "summary" | "obstacles";

export const VERSION_FIELDS: VersionField[] = ["contactsCount", "zone", "summary", "obstacles"];

export const FIELD_LABEL: Record<VersionField, string> = {
  contactsCount: "Contacts",
  zone: "Zone",
  summary: "Résumé",
  obstacles: "Difficultés",
};

const normalized = (version: ReportVersion, field: VersionField) => {
  const value = version[field];
  return typeof value === "string" ? value.trim() : value ?? "";
};

/** Champs qui diffèrent de la version précédente ; aucun pour la première version. */
export const changedFields = (version: ReportVersion, previous?: ReportVersion): VersionField[] =>
  previous ? VERSION_FIELDS.filter((field) => normalized(version, field) !== normalized(previous, field)) : [];

/** Valeur affichée d'un champ, avec un tiret pour un champ vide. */
export const fieldValue = (version: ReportVersion, field: VersionField) =>
  field === "contactsCount" ? contactsLabel(version.contactsCount) : (version[field] ?? "").trim() || "—";

export const contactsLabel = (count: number) => `${count} contact${count > 1 ? "s" : ""}`;

/** Anciennes réponses du serveur sans compteur : une seule version. */
export const versionCount = (report: { revisionCount?: number }) => Math.max(1, report.revisionCount ?? 1);

export const modificationLabel = (versions: number) => (versions > 1 ? `Modifié ${versions - 1} fois` : null);

const kinshasa = { timeZone: "Africa/Kinshasa" } as const;

/** « mer. 9 déc. 2026 » : la date du rapport est un jour calendaire, sans heure. */
export const reportDay = (reportDate: string) =>
  new Intl.DateTimeFormat("fr-FR", { ...kinshasa, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${reportDate}T12:00:00Z`));

/** « 9 déc. 2026 à 20:40 », heure de Kinshasa. */
export const stamp = (iso: string) => {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("fr-FR", { ...kinshasa, day: "numeric", month: "short", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat("fr-FR", { ...kinshasa, hour: "2-digit", minute: "2-digit" }).format(date);
  return `${day} à ${time}`;
};
