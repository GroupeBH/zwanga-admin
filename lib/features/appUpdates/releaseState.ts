import type { AppRelease } from "./appUpdatesApi";

export type AppPlatform = AppRelease["platform"];

export const APP_PLATFORM: Record<AppPlatform, { label: string; store: string; url: string; buildHint: string }> = {
  android: {
    label: "Android",
    store: "Google Play",
    url: "https://play.google.com/store/apps/details?id=com.zwanga",
    buildHint: "Le « code de version » affiché dans la Play Console, par ex. 42.",
  },
  ios: {
    label: "iOS",
    store: "App Store",
    url: "https://apps.apple.com/app/id6756211830",
    buildHint: "Le numéro de build affiché dans App Store Connect, par ex. 12.",
  },
};

/** Même règle que le serveur : 1 à 3 nombres séparés par des points, complétés à 3. */
export function normalizeVersion(value: string): string | null {
  const raw = value.trim();
  if (!/^\d{1,10}(\.\d{1,10}){0,2}$/.test(raw)) return null;
  const parts = raw.split(".").map(Number);
  if (parts.some((part) => !Number.isSafeInteger(part) || part > 2147483647)) return null;
  while (parts.length < 3) parts.push(0);
  return parts.join(".");
}

export function compareVersions(a: string, b: string) {
  const left = (normalizeVersion(a) ?? a).split(".").map(Number);
  const right = (normalizeVersion(b) ?? b).split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** « 42.0.0 » est stocké pour un build saisi « 42 » : on affiche la forme courte. */
export const displayBuild = (build: string) => build.replace(/(\.0)+$/, "") || build;
export const releaseName = (release: Pick<AppRelease, "platform" | "version" | "build">) =>
  `${APP_PLATFORM[release.platform].label} ${release.version} (build ${displayBuild(release.build)})`;

export type ReleaseCheck =
  | { kind: "empty" }
  | { kind: "invalid"; field: "version" | "build" }
  | { kind: "duplicate"; release: AppRelease }
  | { kind: "older"; release: AppRelease }
  | { kind: "ok" };

/**
 * Reprend les refus du serveur avant l'envoi : une version déjà annoncée n'est
 * jamais recréée, et une version plus ancienne que la dernière annoncée est refusée.
 */
export function checkNewRelease(input: { platform: AppPlatform; version: string; build: string }, releases: AppRelease[]): ReleaseCheck {
  if (!input.version.trim() || !input.build.trim()) return { kind: "empty" };
  const version = normalizeVersion(input.version), build = normalizeVersion(input.build);
  if (!version) return { kind: "invalid", field: "version" };
  if (!build) return { kind: "invalid", field: "build" };
  const same = releases.filter((release) => release.platform === input.platform);
  const duplicate = same.find((release) => normalizeVersion(release.version) === version && normalizeVersion(release.build) === build);
  if (duplicate) return { kind: "duplicate", release: duplicate };
  const newer = same.find((release) =>
    compareVersions(release.version, version) > 0 ||
    (compareVersions(release.version, version) === 0 && compareVersions(release.build, build) >= 0) ||
    (input.platform === "android" && release.comparison === "native_build" && compareVersions(release.build, build) >= 0));
  return newer ? { kind: "older", release: newer } : { kind: "ok" };
}

const later = (a: AppRelease, b: AppRelease) =>
  /^\d{1,18}$/.test(a.id) && /^\d{1,18}$/.test(b.id)
    ? BigInt(a.id) > BigInt(b.id)
    : Date.parse(a.publishedAt) > Date.parse(b.publishedAt);

/** Annoncer une version désactive la précédente : « inactive » ne veut pas toujours dire « retirée ». */
export function releaseStatus(release: AppRelease, releases: AppRelease[]) {
  if (release.available) return { label: "Annonce active", tone: "success" as const, replacedBy: null };
  const replacedBy = releases.find((other) => other.platform === release.platform && other.id !== release.id && later(other, release)) ?? null;
  return replacedBy
    ? { label: `Remplacée par la ${replacedBy.version}`, tone: "neutral" as const, replacedBy }
    : { label: "Retirée", tone: "warning" as const, replacedBy: null };
}

/** Le serveur ne livre un rappel que 7 jours, tant qu'il n'est pas arrêté et que sa version reste annoncée. */
export function campaignState(
  campaign: { active: boolean; createdAt?: string; releaseId?: string },
  releases: AppRelease[],
  now = Date.now(),
) {
  if (!campaign.active) return { label: "Arrêté", tone: "neutral" as const, running: false };
  const created = campaign.createdAt ? Date.parse(campaign.createdAt) : NaN;
  if (Number.isFinite(created) && now - created > 7 * 86400000) return { label: "Terminé (7 jours écoulés)", tone: "neutral" as const, running: false };
  const release = releases.find((item) => item.id === campaign.releaseId);
  if (release && !release.available) return { label: "Terminé (version remplacée)", tone: "neutral" as const, running: false };
  return { label: "En cours d’envoi", tone: "success" as const, running: true };
}

export const activeRelease =(platform: AppPlatform, releases: AppRelease[]) =>
  releases.find((release) => release.platform === platform && release.available) ?? null;
