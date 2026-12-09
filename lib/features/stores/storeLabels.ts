/* Libellés lisibles pour les écrans Stores : les données importées gardent les
   codes officiels Google et Apple, l'interface les traduit sans les modifier. */

import { applePerformancePoints } from './storePerformance';
export type LabelTone = "good" | "warning" | "critical" | "neutral";
export interface Fact {
  label: string;
  value: string;
}
export interface RecordView {
  title: string;
  subtitle?: string;
  status: { label: string; tone: LabelTone };
  facts: Fact[];
  notes?: string;
  link?: { href: string; label: string };
  items?: RecordView[];
}

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const humanize = (value: string) =>
  value ? (value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()).replace(/[_-]+/g, " ") : "";
const facts = (...entries: (Fact | false | null | undefined)[]) =>
  entries.filter((entry): entry is Fact => !!entry && !!entry.value);

export function formatDay(value: unknown) {
  const raw = text(value);
  if (!raw || !Number.isFinite(Date.parse(raw))) return "";
  return new Date(raw).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}
export function formatDateTime(value: unknown) {
  const raw = text(value);
  if (!raw || !Number.isFinite(Date.parse(raw))) return "";
  return new Date(raw).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

/* --------------------------------------------------------------- indicateurs */

export const METRIC_LABEL: Record<string, string> = {
  "google.device_installs": "Installations (appareils)",
  "google.user_installs": "Installations (utilisateurs)",
  "google.device_uninstalls": "Désinstallations",
  "google.store_visitors": "Visiteurs de la fiche",
  "google.store_acquisitions": "Installations depuis la fiche",
  "google.installed_base": "Appareils où l’app est installée",
  "google.active_installed_devices": "Appareils actifs avec l’app",
  "google.crashes": "Plantages",
  "google.anrs": "Blocages de l’app (ANR)",
  "google.crashRate": "Taux de plantage",
  "google.userPerceivedCrashRate": "Taux de plantage ressenti",
  "google.anrRate": "Taux de blocage",
  "google.userPerceivedAnrRate": "Taux de blocage ressenti",
  "google.slowStartRate": "Démarrages lents",
  "google.slowRenderingRate20Fps": "Affichage lent (20 images/s)",
  "google.slowRenderingRate30Fps": "Affichage lent (30 images/s)",
  "google.excessiveWakeupRate": "Réveils excessifs",
  "google.stuckBgWakelockRate": "Verrous prolongés en arrière-plan",
  "apple.first_time_downloads": "Premiers téléchargements",
  "apple.redownloads": "Retéléchargements",
  "apple.updates": "Mises à jour installées",
  "apple.engagement_events": "Interactions avec la fiche",
  "apple.crashes": "Plantages",
  "apple.impressions": "Affichages de la fiche",
  "apple.product_page_views": "Vues de la page produit",
  "apple.installations": "Installations",
  "apple.deletions": "Suppressions",
  "apple.sessions": "Sessions",
  "apple.session_seconds": "Durée totale des sessions",
  "apple.sales_units": "Unités vendues",
  "apple.sales_return_units": "Unités remboursées",
};
export const UNIT_LABEL: Record<string, string> = {
  devices: "appareils",
  count: "",
  seconds: "secondes",
  provider_percentage: "taux fourni par Google",
  commercial_units: "unités",
};
export function metricName(id: string) {
  return METRIC_LABEL[id] ?? (humanize(id.split(".").slice(1).join(".")) || id);
}
/** « Google Play · Installations (appareils) » : jamais d'identifiant technique seul. */
export function metricLabel(id: string) {
  const platform = id.startsWith("google.") ? "Google Play" : id.startsWith("apple.") ? "App Store" : "";
  const name = metricName(id) || id;
  return platform ? `${platform} · ${name}` : name;
}
/** Valeurs par défaut de la courbe quand aucun indicateur n'est choisi. */
export const DEFAULT_METRIC = { google: "google.device_installs", apple: "apple.first_time_downloads" } as const;

/* ---------------------------------------------------------- versions et builds */

const GOOGLE_TRACK_LABEL: Record<string, string> = {
  production: "Production",
  beta: "Test ouvert",
  alpha: "Test fermé",
  internal: "Test interne",
};
const GOOGLE_RELEASE_STATUS: Record<string, [string, LabelTone]> = {
  completed: ["Publiée", "good"],
  inProgress: ["Déploiement progressif", "warning"],
  draft: ["Brouillon", "neutral"],
  halted: ["Déploiement interrompu", "critical"],
};
const APPLE_STATE: Record<string, [string, LabelTone]> = {
  READY_FOR_SALE: ["Disponible sur l’App Store", "good"],
  READY_FOR_DISTRIBUTION: ["Disponible sur l’App Store", "good"],
  ACCEPTED: ["Acceptée par Apple", "good"],
  PENDING_DEVELOPER_RELEASE: ["Validée, à publier par l’équipe", "warning"],
  PENDING_APPLE_RELEASE: ["Validée, publication Apple en attente", "neutral"],
  PROCESSING_FOR_APP_STORE: ["En cours de mise en ligne", "neutral"],
  PROCESSING_FOR_DISTRIBUTION: ["En cours de mise en ligne", "neutral"],
  IN_REVIEW: ["En cours d’examen par Apple", "neutral"],
  WAITING_FOR_REVIEW: ["En attente d’examen par Apple", "neutral"],
  WAITING_FOR_EXPORT_COMPLIANCE: ["Déclaration d’export à compléter", "warning"],
  PREPARE_FOR_SUBMISSION: ["En préparation", "neutral"],
  READY_FOR_REVIEW: ["Prête à être soumise", "neutral"],
  REJECTED: ["Refusée par Apple", "critical"],
  METADATA_REJECTED: ["Fiche refusée par Apple", "critical"],
  INVALID_BINARY: ["Build refusé par Apple", "critical"],
  DEVELOPER_REJECTED: ["Retirée de l’examen par l’équipe", "warning"],
  DEVELOPER_REMOVED_FROM_SALE: ["Retirée de la vente par l’équipe", "warning"],
  REMOVED_FROM_SALE: ["Retirée de la vente", "critical"],
  REPLACED_WITH_NEW_VERSION: ["Remplacée par une version plus récente", "neutral"],
};
const APPLE_RELEASE_TYPE: Record<string, string> = {
  MANUAL: "Publiée à la main après validation",
  AFTER_APPROVAL: "Publiée automatiquement après validation",
  SCHEDULED: "Publication programmée",
};
const PHASED_STATE: Record<string, string> = {
  ACTIVE: "Déploiement progressif en cours",
  PAUSED: "Déploiement progressif en pause",
  COMPLETE: "Déploiement progressif terminé",
  INACTIVE: "Déploiement progressif non démarré",
};
const BUILD_STATE: Record<string, [string, LabelTone]> = {
  VALID: ["Prêt", "good"],
  PROCESSING: ["En traitement chez Apple", "neutral"],
  FAILED: ["Échec du traitement", "critical"],
  INVALID: ["Refusé par Apple", "critical"],
};

function releaseNote(notes: unknown) {
  const list = Array.isArray(notes) ? notes.filter(isObject) : [];
  const french = list.find((note) => text(note.language).toLowerCase().startsWith("fr"));
  return text((french ?? list[0])?.text);
}

type RecordLike = { platform: string; externalId: string; content: Record<string, unknown> };

export function describeRelease(record: RecordLike): RecordView {
  const c = record.content ?? {};
  if (record.platform === "google") {
    const track = text(c.track) || record.externalId;
    const items = (Array.isArray(c.releases) ? c.releases.filter(isObject) : []).map((release): RecordView => {
      const [label, tone] = GOOGLE_RELEASE_STATUS[text(release.status)] ?? [humanize(text(release.status)) || "État inconnu", "neutral"];
      const codes = (Array.isArray(release.versionCodes) ? release.versionCodes : []).map(text).filter(Boolean);
      const fraction = typeof release.userFraction === "number" && Number.isFinite(release.userFraction) ? release.userFraction : null;
      return {
        title: text(release.name) || (codes.length ? `Build ${codes.join(", ")}` : "Version sans nom"),
        status: { label, tone },
        facts: facts(
          { label: "Numéro de build", value: codes.join(", ") },
          fraction !== null && { label: "Diffusée à", value: `${(fraction * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % des utilisateurs` },
        ),
        notes: releaseNote(release.releaseNotes),
      };
    });
    return {
      title: GOOGLE_TRACK_LABEL[track] ? `Piste ${GOOGLE_TRACK_LABEL[track]}` : `Piste « ${track} »`,
      subtitle: track === "production" ? "Ce que voient tous les utilisateurs Android" : "Diffusion limitée aux testeurs",
      status: items[0]?.status ?? { label: "Aucune version sur cette piste", tone: "neutral" },
      facts: [],
      items,
    };
  }
  const [label, tone] = APPLE_STATE[text(c.appStoreState)] ?? [humanize(text(c.appStoreState)) || "État inconnu", "neutral"];
  return {
    title: text(c.versionString) ? `Version ${text(c.versionString)}` : "Version sans numéro",
    subtitle: "App Store",
    status: { label, tone },
    facts: facts(
      { label: "Build", value: text(c.buildVersion) },
      { label: "Publication", value: APPLE_RELEASE_TYPE[text(c.releaseType)] ?? "" },
      { label: "Au plus tôt le", value: formatDay(c.earliestReleaseDate) },
      { label: "Déploiement", value: PHASED_STATE[text(c.phasedReleaseState)] ?? "" },
      { label: "Créée le", value: formatDay(c.createdDate) },
    ),
  };
}

export function describeBuild(record: RecordLike): RecordView {
  const c = record.content ?? {};
  if (c.category === "beta_group") {
    return {
      title: `Groupe TestFlight « ${text(c.name) || "sans nom"} »`,
      subtitle: c.isInternalGroup ? "Testeurs internes de l’équipe" : "Testeurs externes",
      status: c.publicLinkEnabled ? { label: "Lien public actif", tone: "warning" } : { label: "Sur invitation", tone: "neutral" },
      facts: facts(
        { label: "Accès", value: c.hasAccessToAllBuilds ? "Tous les builds" : "Builds choisis" },
        { label: "Créé le", value: formatDay(c.createdDate) },
      ),
    };
  }
  const [label, tone]: [string, LabelTone] = c.expired === true
    ? ["Expiré", "warning"]
    : BUILD_STATE[text(c.processingState)] ?? [humanize(text(c.processingState)) || "État inconnu", "neutral"];
  return {
    title: text(c.version) ? `Build ${text(c.version)}` : "Build sans numéro",
    subtitle: "TestFlight / App Store Connect",
    status: { label, tone },
    facts: facts(
      { label: "Envoyé le", value: formatDay(c.uploadedDate) },
      { label: "Expire le", value: c.expired === true ? "" : formatDay(c.expirationDate) },
      { label: "iOS minimum", value: text(c.minOsVersion) },
    ),
  };
}

const VITAL_SET_LABEL: Record<string, string> = {
  crashRateMetricSet: "Taux de plantage",
  anrRateMetricSet: "Taux de blocage (ANR)",
  errorCountMetricSet: "Nombre d’erreurs",
  excessiveWakeupRateMetricSet: "Réveils excessifs du téléphone",
  stuckBackgroundWakelockRateMetricSet: "Activité bloquée en arrière-plan",
  slowStartRateMetricSet: "Démarrages lents",
  slowRenderingRateMetricSet: "Affichage lent",
};
const ISSUE_TYPE: Record<string, string> = {
  CRASH: "Plantage",
  ANR: "Blocage de l’app (ANR)",
  NON_FATAL: "Erreur non bloquante",
};
const versionOf = (value: unknown) =>
  isObject(value) ? text(value.versionName) || text(value.versionCode) : text(value);

export function describeVital(record: RecordLike): RecordView {
  const c = record.content ?? {};
  const available = c.state === "available";
  if (c.category === 'beta_crash') return {
    title: 'Retour de crash TestFlight', subtitle: 'Signalement transmis par un testeur, pas un comptage de tous les plantages',
    status: { label: 'À examiner', tone: 'warning' },
    facts: facts({ label: 'Date', value: formatDateTime(c.createdDate) },
      { label: 'Build', value: text(c.version) || text(c.buildId) },
      { label: 'Appareil', value: text(c.deviceModel) }, { label: 'Version du système', value: text(c.osVersion) },
      { label: 'Architecture', value: text(c.architecture) },
      { label: 'Temps depuis le lancement (ms)', value: text(c.appUptimeInMilliseconds) }),
    notes: 'Identité et commentaire libre du testeur exclus. Consulter App Store Connect pour le journal de crash détaillé.',
  };
  if (c.category === 'beta_crash_summary') return {
    title: 'Retours de crash TestFlight', status: { label: 'Import effectué', tone: 'good' },
    facts: facts({ label: 'Signalements sur la période', value: text(c.count) },
      { label: 'Du', value: formatDay(c.from) }, { label: 'Au', value: formatDay(c.to) }),
    notes: 'Zéro signalement ne signifie pas zéro plantage. Les statistiques App Store et les retours TestFlight sont distincts.',
  };
  if (c.errorCode) return {
    title: record.externalId, status: { label: 'Source indisponible', tone: 'warning' },
    facts: facts({ label: 'Code de diagnostic', value: text(c.errorCode) }),
    notes: 'Les autres sources ont été conservées. Vérifier les droits et la disponibilité des rapports avant de relancer.',
  };
  if (c.category === 'capability') return {
    title: ({ 'apple.territories.capability': 'Disponibilité par territoire', 'apple.crash_analytics.capability': 'Statistiques de plantage Apple', 'google.error_issues.capability': 'Groupes d’erreurs Google', 'apple.sales.capability': 'Rapports de ventes Apple' } as Record<string, string>)[record.externalId] ?? record.externalId,
    status: { label: 'Collecte effectuée', tone: 'good' }, facts: [],
    notes: 'Consultez les relevés et leurs dates : une collecte réussie ne signifie pas que chaque journée contient des données.',
  };
  if (c.category === "error_issue") {
    const first = versionOf(c.firstAppVersion), last = versionOf(c.lastAppVersion);
    const uri = text(c.issueUri);
    return {
      title: ISSUE_TYPE[text(c.type)] ?? (humanize(text(c.type)) || "Problème signalé"),
      subtitle: text(c.cause) || text(c.location) || "Cause non précisée par Google",
      status: { label: `${text(c.errorReportCount) || "?"} rapport(s)`, tone: "warning" },
      facts: facts(
        { label: "Dernier rapport", value: formatDateTime(c.lastErrorReportTime) },
        { label: "Emplacement", value: text(c.cause) ? text(c.location) : "" },
        { label: "Versions touchées", value: first && last && first !== last ? `${first} à ${last}` : first || last },
      ),
      link: uri.startsWith("https://") ? { href: uri, label: "Ouvrir dans la Play Console" } : undefined,
    };
  }
  if (record.platform === "apple") {
    return {
      title: "Performances iOS",
      subtitle: "Mesures Apple par version récente (énergie, lancement, mémoire)",
      status: available ? { label: "Données disponibles", tone: "good" } : { label: "Pas encore de données", tone: "neutral" },
      facts: facts({ label: "Versions mesurées", value: String(new Set(applePerformancePoints(c.productData).map(p => p.version)).size) }),
    };
  }
  return {
    title: VITAL_SET_LABEL[record.externalId.replace(/_by_version$/, '')] ?? (humanize(record.externalId.replace(/MetricSet$/, "")) || "Mesure Android Vitals"),
    subtitle: record.externalId.endsWith('_by_version') ? 'Android Vitals — détail par build' : "Android Vitals (Google Play)",
    status: available ? { label: "Données disponibles", tone: "good" } : { label: "Pas encore de données", tone: "neutral" },
    facts: facts({ label: "Mesuré jusqu’au", value: formatDay(c.latestEndDate) }),
  };
}

/* ------------------------------------------------------------------- avis */

export function stars(rating: unknown) {
  const value = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return "★".repeat(value) + "☆".repeat(5 - value);
}
export const REVIEW_STEPS = [
  { id: "draft", label: "Rédiger" },
  { id: "pending_approval", label: "Faire valider" },
  { id: "approved", label: "Publier" },
  { id: "responded", label: "En ligne" },
] as const;
/** Étape courante du parcours de réponse (0 à 3), « clôturé » hors parcours. */
export function reviewStep(status: string) {
  if (status === "responded") return 3;
  if (status === "approved") return 2;
  if (status === "pending_approval") return 1;
  return 0;
}
export const REVIEW_LIMIT = { google: 350, apple: 5970 } as const;

/* ------------------------------------------------------ suivi des versions */

export const INCIDENT_CATEGORY_LABEL: Record<string, string> = {
  authentication: "Connexion au compte",
  apple_signin: "Connexion avec Apple",
  privacy: "Confidentialité",
  location: "Localisation",
  permissions: "Autorisations du téléphone",
  bug: "Bug",
  listing: "Fiche du store",
  compliance: "Conformité aux règles du store",
  other: "Autre",
};

/* ------------------------------------------------------------------ alertes */

export const ALERT_SEVERITY_LABEL: Record<string, string> = {
  info: "Information",
  warning: "À surveiller",
  critical: "Critique",
};
export const ALERT_TYPES: Record<string, { label: string; threshold?: string; metric?: boolean; percent?: boolean; max?: number; mobile?: boolean }> = {
  sync_failed: { label: "Un import de données échoue" },
  data_unavailable: { label: "Des données deviennent indisponibles" },
  negative_review: { label: "Un avis négatif arrive", threshold: "Note maximale considérée comme négative (1 à 5)", max: 5 },
  unanswered_reviews: { label: "Des avis restent sans réponse", threshold: "Nombre d’avis sans réponse" },
  metric_above: { label: "Un indicateur dépasse un seuil", threshold: "Seuil", metric: true },
  metric_drop_percent: { label: "Un indicateur chute d’un jour à l’autre", threshold: "Baisse en %", metric: true, percent: true, max: 100 },
  version_changed: { label: "Une version change d’état sur le store" },
  mobile_push_failure_percent: { label: "Trop de notifications push échouent", threshold: "Échecs en %", percent: true, max: 100, mobile: true },
  mobile_registration_drop_percent: { label: "Les installations enregistrées chutent", threshold: "Baisse en %", percent: true, max: 100, mobile: true },
  mobile_required_policy_conflict: { label: "Deux règles de mise à jour obligatoire se contredisent", threshold: "Nombre de conflits tolérés", mobile: true },
};
/** Les mêmes contrôles que le serveur, pour signaler le problème avant l'envoi. */
export function alertRuleProblem(rule: { name: string; type: string; platform: string; metric: string; threshold: string }) {
  const type = ALERT_TYPES[rule.type];
  if (!rule.name.trim()) return "Donnez un nom à la règle.";
  if (!type) return "Choisissez quand prévenir.";
  if (type.metric && !rule.metric) return "Choisissez l’indicateur à surveiller.";
  const value = rule.threshold.trim() === "" ? null : Number(rule.threshold.replace(",", "."));
  if (type.threshold && (value === null || !Number.isFinite(value) || value < 0)) return `Indiquez : ${type.threshold.toLowerCase()}.`;
  if (rule.type === "negative_review" && (!Number.isInteger(value) || value! < 1 || value! > 5)) return "La note doit être un nombre entier de 1 à 5.";
  if (type.max && value !== null && value > type.max) return `La valeur ne peut pas dépasser ${type.max}.`;
  if (rule.type === "mobile_registration_drop_percent" && rule.platform) return "Cette alerte porte sur toutes les plateformes.";
  return null;
}

/* ------------------------------------------------------------- permissions */

export const STORE_PROFILE: Record<string, { label: string; description: string }> = {
  reader: { label: "Lecture seule", description: "Consulte tous les écrans, ne modifie rien." },
  technical: { label: "Technique", description: "Lecture, réglages des connexions, imports et règles d’alerte." },
  product: { label: "Produit", description: "Statistiques, versions, performances et alertes." },
  marketing: { label: "Marketing", description: "Statistiques et avis, rédaction de réponses." },
  support: { label: "Support client", description: "Lit les avis et prépare des réponses." },
  validator: { label: "Validation", description: "Approuve et publie les réponses aux avis." },
  custom: { label: "Sur mesure", description: "Permissions choisies une à une." },
};
export const PERMISSION_LABEL: Record<string, string> = {
  "store.analytics.read": "Voir les statistiques",
  "store.reviews.read": "Lire les avis",
  "store.reviews.draft": "Rédiger des réponses aux avis",
  "store.reviews.reply": "Publier les réponses aux avis",
  "store.reviews.approve": "Approuver les réponses aux avis",
  "store.versions.read": "Voir les versions et builds",
  "store.vitals.read": "Voir les performances",
  "store.integrations.manage": "Gérer les connexions aux stores",
  "store.sync.execute": "Lancer des imports",
  "store.sync.read": "Voir l’historique des imports",
  "store.reports.export": "Exporter des rapports",
  "store.audit.read": "Voir le journal des actions",
  "store.alerts.read": "Voir les alertes",
  "store.alerts.manage": "Gérer les règles d’alerte",
  "store.access.manage": "Gérer les accès des membres",
  "mobile.analytics.read": "Voir les statistiques mobiles",
  "mobile.installations.read": "Voir les installations",
  "mobile.policies.manage": "Gérer les mises à jour obligatoires",
  "mobile.campaigns.read": "Voir les campagnes",
  "mobile.campaigns.create": "Créer des campagnes",
  "mobile.campaigns.approve": "Approuver des campagnes",
  "mobile.campaigns.launch": "Lancer des campagnes",
  "mobile.audit.read": "Voir l’historique mobile",
};

/* ---------------------------------------------------------------- journal */

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  "access.grant": "Accès modifiés",
  "alert.acknowledge": "Alerte prise en compte",
  "alert.rule": "Règle d’alerte enregistrée",
  "integration.configure": "Connexion à un store réglée",
  "release.incident": "Note ajoutée sur une version",
  "release.incident_resolved": "Note de version résolue",
  "review.approve": "Réponse à un avis approuvée",
  "review.draft": "Brouillon de réponse enregistré",
  "review.publish_requested": "Publication d’une réponse demandée",
  "review.reconciled": "Réponse retrouvée sur le store",
  "review.state": "Avis assigné ou clôturé",
  "review.submit": "Réponse soumise à validation",
};
export const auditLabel = (action: string) => AUDIT_ACTION_LABEL[action] ?? (humanize(action.replace(/\./g, " ")) || action);

/* ---------------------------------------------------------------- imports */

export const SYNC_TASK: Record<string, { label: string; hint: string }> = {
  connection: { label: "Tester la connexion", hint: "Vérifie les accès, sans importer de données." },
  reviews: { label: "Avis", hint: "Récupère les avis récents et leurs réponses." },
  catalog: { label: "Versions", hint: "Récupère les versions publiées et en test." },
  reports: { label: "Statistiques", hint: "Téléchargements, installations, désinstallations." },
  vitals: { label: "Performances", hint: "Plantages, blocages et lenteurs." },
};
export const CADENCE_LABEL: Record<string, string> = {
  reviews: "Avis",
  catalog: "Versions",
  reports: "Statistiques",
  vitals: "Performances",
};
export function cadenceLabel(minutes: number) {
  if (!Number.isFinite(minutes) || minutes <= 0) return "—";
  if (minutes % 1440 === 0) return minutes === 1440 ? "une fois par jour" : `tous les ${minutes / 1440} jours`;
  if (minutes % 60 === 0) return minutes === 60 ? "toutes les heures" : `toutes les ${minutes / 60} heures`;
  return `toutes les ${minutes} minutes`;
}
