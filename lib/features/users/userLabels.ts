import type {
  BookingPaymentStatus,
  BookingStatus,
  KycDocument,
  KycStatus,
  TripRequestStatus,
  TripStatus,
  User,
  UserRole,
  UserStatus,
} from "@/lib/features/admin/types";

/* Libellés lisibles par un administrateur non technique : la fiche
   utilisateur n'affiche jamais une valeur brute de la base (« active »,
   « not_required »…) quand une traduction existe. */

export type Tone = "success" | "warning" | "danger" | "neutral";

export const USER_STATUS_LABEL: Record<UserStatus, string> = {
  active: "Compte actif",
  inactive: "Compte désactivé",
  suspended: "Compte suspendu",
  pending_kyc: "Identité en vérification",
};

export const USER_STATUS_TONE: Record<UserStatus, Tone> = {
  active: "success",
  inactive: "danger",
  suspended: "danger",
  pending_kyc: "warning",
};

export const USER_ROLE_LABEL: Record<UserRole, string> = {
  driver: "Conducteur",
  passenger: "Passager",
  admin: "Administrateur",
  super_admin: "Super administrateur",
  marketer: "Marketeur",
  marketing_manager: "Responsable marketing",
};

export const GENDER_LABEL: Record<string, string> = {
  male: "Homme",
  female: "Femme",
  man: "Homme",
  woman: "Femme",
  m: "Homme",
  f: "Femme",
  other: "Autre",
};

export const TRIP_STATUS_LABEL: Record<TripStatus, string> = {
  expired: "Expiré",
  upcoming: "À venir",
  ongoing: "En cours",
  completed: "Terminé",
  cancelled: "Annulé",
};

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "En attente",
  accepted: "Acceptée",
  rejected: "Refusée",
  cancelled: "Annulée",
  completed: "Terminée",
  expired: "Expirée",
  no_show: "Passager absent",
  boarding_uncertain: "Embarquement incertain",
};

export const BOOKING_PAYMENT_LABEL: Record<BookingPaymentStatus, string> = {
  not_required: "Sans paiement en ligne",
  pending: "Paiement en attente",
  initiated: "Paiement lancé",
  succeeded: "Payé",
  failed: "Paiement échoué",
  cancelled: "Paiement annulé",
};

export const TRIP_REQUEST_STATUS_LABEL: Record<TripRequestStatus, string> = {
  pending: "En attente d’offres",
  offers_received: "Offres reçues",
  driver_selected: "Conducteur choisi",
  cancelled: "Annulée",
  expired: "Expirée",
};

export const KYC_STATUS_LABEL: Record<KycStatus, string> = {
  pending: "À examiner",
  approved: "Validée",
  rejected: "Refusée",
};

const SUCCESS = new Set(["active", "accepted", "completed", "succeeded", "driver_selected", "approved", "ongoing"]);
const DANGER = new Set(["suspended", "inactive", "cancelled", "rejected", "failed", "expired"]);

/** Couleur d'un statut, quel que soit l'objet (trajet, réservation, paiement…). */
export const statusTone = (status?: string | null): Tone => {
  if (!status) return "neutral";
  if (SUCCESS.has(status)) return "success";
  if (DANGER.has(status)) return "danger";
  return "warning";
};

export const labelOf = (map: Record<string, string>, value?: string | null) =>
  value ? map[value] ?? value.replaceAll("_", " ") : "—";

export const fullName = (user?: { firstName?: string | null; lastName?: string | null } | null) =>
  `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim() || "Utilisateur sans nom";

export const initials = (user: { firstName?: string | null; lastName?: string | null }) =>
  `${user.firstName?.trim()[0] ?? ""}${user.lastName?.trim()[0] ?? ""}`.toUpperCase() || "?";

export const formatDate = (value?: string | null, withTime = true) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-CD", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(date);
};

const RELATIVE_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60],
  ["month", 30 * 24 * 60],
  ["week", 7 * 24 * 60],
  ["day", 24 * 60],
  ["hour", 60],
  ["minute", 1],
];

/** « il y a 3 jours » : plus parlant qu'une date pour juger d'une activité récente. */
export const formatRelative = (value?: string | null, now = Date.now()) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return null;
  const minutes = Math.round((time - now) / 60_000);
  if (Math.abs(minutes) < 1) return "à l’instant";
  const format = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(minutes) >= size) return format.format(Math.round(minutes / size), unit);
  }
  return format.format(minutes, "minute");
};

export const formatAmount = (amount?: number | null, currency = "CDF") => {
  const value = Number(amount ?? 0);
  const code = currency && /^[A-Z]{3}$/.test(currency) ? currency : "CDF";
  try {
    return new Intl.NumberFormat("fr-CD", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(Number.isFinite(value) ? value : 0);
  } catch {
    return `${Number.isFinite(value) ? value : 0} ${code}`;
  }
};

export type StepState = "done" | "todo" | "waiting" | "blocked";

export interface JourneyStep {
  readonly id: "phone" | "identity" | "vehicle";
  readonly title: string;
  readonly state: StepState;
  readonly detail: string;
  /** Présent quand un administrateur peut agir lui-même depuis la fiche. */
  readonly action?: string;
}

export interface AccountJourney {
  readonly steps: JourneyStep[];
  readonly profile: { tone: Tone; title: string; detail: string };
  /** Nombre de décisions qui attendent un administrateur. */
  readonly pendingActions: number;
}

type JourneyUser = Pick<
  User,
  "phone" | "isPhoneVerified" | "role" | "isDriver" | "hasApprovedKyc" | "hasActiveVehicle" | "isQualifiedDriver"
>;

const phoneStep = (user: JourneyUser): JourneyStep => {
  if (user.isPhoneVerified) {
    return { id: "phone", title: "Téléphone confirmé", state: "done", detail: "Le numéro a été confirmé." };
  }
  if (!user.phone) {
    return { id: "phone", title: "Aucun téléphone", state: "blocked", detail: "Aucun numéro n’est renseigné sur ce compte." };
  }
  return {
    id: "phone",
    title: "Téléphone à confirmer",
    state: "todo",
    detail: "Le numéro n’a pas encore été confirmé par code. Vous pouvez le confirmer après l’avoir vérifié avec la personne.",
    action: "Confirmer le numéro",
  };
};

const identityStep = (approved: boolean, latestKyc: Pick<KycDocument, "status"> | null): JourneyStep => {
  if (approved) {
    return { id: "identity", title: "Identité validée", state: "done", detail: "La pièce d’identité a été contrôlée et acceptée." };
  }
  if (latestKyc?.status === "pending") {
    return {
      id: "identity",
      title: "Identité à examiner",
      state: "todo",
      detail: "Un dossier d’identité attend votre décision.",
      action: "Examiner le dossier",
    };
  }
  if (latestKyc?.status === "rejected") {
    return {
      id: "identity",
      title: "Identité refusée",
      state: "blocked",
      detail: "Le dernier dossier a été refusé. La personne doit en envoyer un nouveau.",
      action: "Voir le dossier",
    };
  }
  return {
    id: "identity",
    title: "Identité non envoyée",
    state: "waiting",
    detail: "Aucun dossier d’identité reçu. Un contrôle au bureau reste possible.",
    action: "Contrôle au bureau",
  };
};

const vehicleStep = (user: JourneyUser): JourneyStep =>
  user.hasActiveVehicle
    ? { id: "vehicle", title: "Véhicule actif", state: "done", detail: "Un véhicule actif est enregistré." }
    : {
        id: "vehicle",
        title: "Aucun véhicule actif",
        state: "waiting",
        detail: "La personne doit ajouter un véhicule depuis l’application.",
      };

const profileOf = (user: JourneyUser, wantsToDrive: boolean, identityApproved: boolean): AccountJourney["profile"] => {
  if (user.isQualifiedDriver) {
    return {
      tone: "success",
      title: "Conducteur opérationnel",
      detail: "Peut publier des trajets : identité validée et véhicule actif.",
    };
  }
  if (!wantsToDrive) {
    return { tone: "neutral", title: "Passager", detail: "Ne s’est pas inscrit comme conducteur." };
  }
  const missing = [
    identityApproved ? null : "identité validée",
    user.hasActiveVehicle ? null : "véhicule actif",
  ].filter(Boolean);
  return {
    tone: "warning",
    title: "Conducteur pas encore opérationnel",
    detail: missing.length ? `Il manque : ${missing.join(" et ")}.` : "Le statut conducteur n’est pas encore activé.",
  };
};

/**
 * Résume le parcours du compte en étapes compréhensibles : ce qui est fait,
 * ce qui attend l'utilisateur, et ce qui attend une décision de l'équipe.
 */
export function accountJourney(user: JourneyUser, latestKyc: Pick<KycDocument, "status"> | null): AccountJourney {
  const identityApproved = Boolean(user.hasApprovedKyc) || latestKyc?.status === "approved";
  const wantsToDrive = user.isDriver || user.role === "driver" || Boolean(user.hasActiveVehicle);
  const steps = [phoneStep(user), identityStep(identityApproved, latestKyc)];
  if (wantsToDrive) steps.push(vehicleStep(user));
  return {
    steps,
    profile: profileOf(user, wantsToDrive, identityApproved),
    pendingActions: steps.filter((step) => step.state === "todo").length,
  };
}
