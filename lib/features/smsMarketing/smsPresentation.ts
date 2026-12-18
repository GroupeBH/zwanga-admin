import type { SmsAudience, SmsCampaign, SmsCampaignDraft, SmsCampaignStatus, SmsRecipient, SmsServiceStatus } from "./smsMarketingApi";

export type Tone = "good" | "warning" | "critical" | "neutral";

export const CAMPAIGN_STATUS: Record<SmsCampaignStatus, { label: string; tone: Tone; hint: string }> = {
  draft: { label: "Brouillon", tone: "neutral", hint: "Pas encore envoyée : vous pouvez la modifier." },
  scheduled: { label: "Planifiée", tone: "warning", hint: "Partira automatiquement à l’heure prévue." },
  sending: { label: "Envoi en cours", tone: "warning", hint: "Les SMS partent progressivement." },
  paused: { label: "En pause", tone: "critical", hint: "Le serveur a suspendu l’envoi : voir la raison." },
  completed: { label: "Terminée", tone: "good", hint: "Tous les SMS ont été traités." },
  cancelled: { label: "Annulée", tone: "neutral", hint: "Les SMS non encore partis ne seront pas envoyés." },
  failed: { label: "Échec", tone: "critical", hint: "L’envoi n’a pas pu se faire." },
};

export const RECIPIENT_STATUS: Record<SmsRecipient["status"], { label: string; tone: Tone }> = {
  queued: { label: "En attente", tone: "neutral" },
  sent: { label: "Envoyé", tone: "good" },
  delivered: { label: "Reçu", tone: "good" },
  failed: { label: "Échec", tone: "critical" },
  skipped: { label: "Non envoyé (désinscrit)", tone: "neutral" },
};

/** Raisons d'échec renvoyées par le serveur, en langage courant. */
const FAILURE_LABEL: Record<string, string> = {
  SMS_MANAGER_BUDGET: "Plafond quotidien des responsables marketing atteint",
  SMS_AUDIENCE_CHANGED: "L’audience a changé. Dupliquez la campagne pour vérifier les nouveaux effectifs.",
  PROVIDER_REJECTED: "Refusé par Mobishastra",
  PROVIDER_UNAVAILABLE: "Mobishastra injoignable",
  PROVIDER_NOT_CONFIRMED: "Envoi non confirmé par Mobishastra",
  INSUFFICIENT_CREDITS: "Crédit SMS épuisé",
  INVALID_NUMBER: "Numéro invalide",
  NUMBER_UNREACHABLE: "Numéro injoignable",
  OPERATOR_REJECTED: "Refusé par l’opérateur",
  DELIVERY_EXPIRED: "Non distribué à temps",
  OPTED_OUT: "Personne désinscrite",
  ACCOUNT_CLOSED: "Compte fermé entre-temps",
  SENDER_NOT_APPROVED: "Nom d’expéditeur non autorisé",
};
export function failureLabel(code: string | null | undefined) {
  if (!code) return "—";
  return FAILURE_LABEL[code] ?? `Erreur technique (${code})`;
}

export function hasPermission(status: SmsServiceStatus | undefined, permission: string) {
  return !!status?.permissions.includes(permission);
}

/** Une campagne modifiable : seul un brouillon l'est. */
export const isEditable = (campaign: Pick<SmsCampaign, "status">) => campaign.status === "draft";
/** Une campagne arrêtable : rien n'est rappelé, seuls les SMS pas encore partis sont annulés. */
export const isCancellable = (campaign: Pick<SmsCampaign, "status">) =>
  ["scheduled", "sending", "paused"].includes(campaign.status);
/** Le test exigé avant l'envoi doit porter sur la version actuelle du message et de l'audience. */
export const isTestCurrent = (campaign: Pick<SmsCampaign, "test" | "revision">) =>
  !!campaign.test && campaign.test.revision === campaign.revision;

/** JSONB peut réordonner les clés, sans modifier le brouillon. Aucun champ n'est ignoré. */
export function sameSmsDraft(a: SmsCampaignDraft, b: SmsCampaignDraft) {
  const key = (draft: SmsCampaignDraft) => JSON.stringify(draft, (_name, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((name) => [name, value[name]]))
      : value,
  );
  return key(a) === key(b);
}

export function defaultAudience(): SmsAudience {
  return {
    roles: [],
    phoneVerifiedOnly: true,
    activeWithinDays: null,
    inactiveForDays: null,
    signedUpFrom: null,
    signedUpTo: null,
    trips: "any",
    proSubscription: "any",
    kyc: "any",
    phones: null,
  };
}

const day = (value: string) => {
  const [year, month, date] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, date)),
  );
};

/** L'audience en une phrase : « Conducteurs · téléphone vérifié · sans connexion depuis 30 jours ». */
export function describeAudience(audience: SmsAudience) {
  if (audience.phones) return `Liste nominative de ${audience.phones.length.toLocaleString("fr-FR")} numéro${audience.phones.length > 1 ? "s" : ""}`;
  const parts: string[] = [];
  const roles = audience.roles;
  parts.push(roles.length === 1 ? (roles[0] === "driver" ? "Conducteurs" : "Passagers") : "Passagers et conducteurs");
  if (audience.controlPercent) parts.push(`groupe témoin de ${audience.controlPercent} %`);
  if (audience.phoneVerifiedOnly) parts.push("téléphone vérifié");
  if (audience.activeWithinDays) parts.push(`connectés depuis moins de ${audience.activeWithinDays} jours`);
  if (audience.inactiveForDays) parts.push(`sans connexion depuis ${audience.inactiveForDays} jours`);
  if (audience.signedUpFrom && audience.signedUpTo) parts.push(`inscrits du ${day(audience.signedUpFrom)} au ${day(audience.signedUpTo)}`);
  else if (audience.signedUpFrom) parts.push(`inscrits depuis le ${day(audience.signedUpFrom)}`);
  else if (audience.signedUpTo) parts.push(`inscrits avant le ${day(audience.signedUpTo)}`);
  if (audience.trips === "none") parts.push("aucun trajet");
  if (audience.trips === "atLeastOne") parts.push("au moins un trajet");
  if (audience.proSubscription === "active") parts.push("abonnés Pro");
  if (audience.proSubscription === "none") parts.push("sans abonnement Pro");
  if (audience.kyc === "approved") parts.push("identité vérifiée");
  if (audience.kyc === "pending") parts.push("identité à vérifier");
  return parts.join(" · ");
}

/**
 * Lit une liste collée (un numéro par ligne, ou séparés par virgules) et la
 * ramène au format +243XXXXXXXXX. Les numéros congolais s'écrivent souvent
 * 0812345678 ou 243812345678 : les deux sont acceptés.
 */
export function parsePhoneList(text: string) {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const entry = raw.trim();
    if (!entry) continue;
    const digits = entry.replace(/[\s().-]/g, "");
    let phone: string | null = null;
    if (/^\+243\d{9}$/.test(digits)) phone = digits;
    else if (/^00243\d{9}$/.test(digits)) phone = `+${digits.slice(2)}`;
    else if (/^243\d{9}$/.test(digits)) phone = `+${digits}`;
    else if (/^0\d{9}$/.test(digits)) phone = `+243${digits.slice(1)}`;
    else if (/^\+[1-9]\d{6,14}$/.test(digits)) phone = digits;
    if (phone) {
      if (!valid.includes(phone)) valid.push(phone);
    } else invalid.push(entry);
  }
  return { valid, invalid };
}

/* -------------------------------------------------------- heure de Kinshasa */

/** « 2026-11-27T09:30 » (heure de Kinshasa) → ISO avec le décalage +01:00. */
export function kinshasaToIso(local: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const iso = `${local}:00+01:00`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}
/** ISO → « 2026-11-27T09:30 » pour un champ datetime-local en heure de Kinshasa. */
export function isoToKinshasa(iso: string) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  return new Date(time + 3600000).toISOString().slice(0, 16);
}
export function formatKinshasa(iso: string | null | undefined) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "—";
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kinshasa" });
}

/** L'heure tombe-t-elle dans la plage d'envoi (« 08:00 »–« 20:00 », heure de Kinshasa) ? */
export function inSendingWindow(iso: string, window: { start: string; end: string }) {
  const local = isoToKinshasa(iso).slice(11, 16);
  return !!local && local >= window.start && local < window.end;
}

/** Part traitée d'une campagne, pour la barre de progression. */
export function progress(stats: SmsCampaign["stats"]) {
  if (!stats || !stats.recipients) return 0;
  const done = stats.sent + stats.failed + stats.skipped;
  return Math.min(100, Math.round((done / stats.recipients) * 100));
}

/** Coût affiché : « 1 240 SMS · 1 240 crédits ». */
export function costLabel(segments: number, credits: number) {
  const sms = `${segments.toLocaleString("fr-FR")} SMS`;
  return credits && credits !== segments ? `${sms} · ${credits.toLocaleString("fr-FR")} crédits` : sms;
}
