export const segments = {
  all: "Tous les comptes",
  new_passengers_without_trip: "Passagers inscrits depuis au moins 7 jours sans trajet",
  verified_drivers_without_publication: "Conducteurs vérifiés sans publication",
  inactive_drivers: "Conducteurs inactifs depuis 30 jours",
  one_booking: "Passagers avec une seule réservation",
  pro_expiring: "Abonnement Pro expirant sous 7 jours",
  referred_without_trip: "Filleuls sans trajet terminé",
} as const;

export type Segment = keyof typeof segments;
export type Population = "driver" | "passenger";
export type Target = { segment?: Segment; zoneId?: string };
export type Audience = Target & { role?: Population };
export type Period = { from: string; to: string };
export type Filters = Period & { interval: "day" | "week" | "month"; role?: Population };
export type Bucket = { from: string; registrations: number; passengers: number; drivers: number };
export interface Indicators extends Omit<Bucket, "from"> {
  verified: number;
  verifiedFirstTrips: number;
  verifiedConversionPercent: number | null;
  firstTrips: number;
  referred: number;
  referredFirstTrips: number;
  activeRiders: number;
  publishedTrips: number;
  completedTrips: number;
  requests: number;
  proAtEnd: number;
  firstPro: number;
  repeatPro: number;
  retention: { day: number; eligible: number; retained: number; percent: number | null }[];
}
export type Overview = {
  window: Period & { previousFrom: string; previousTo: string; days: number };
  current: Indicators;
  previous: Indicators;
  series: Bucket[];
};
export type TripInterval = "hour" | "day" | "week" | "month";
export type TripLive = {
  ongoing: number;
  departingSoon: number;
  upcoming: number;
  availableSeats: number;
  openRequests: number;
};
export type TripTotals = {
  published: number;
  started: number;
  completed: number;
  requests: number;
  bookings: number;
  bookedSeats: number;
  statuses: { upcoming: number; ongoing: number; completed: number; cancelled: number; expired: number };
  completionPercent: number | null;
  cancellationPercent: number | null;
};
export type TripBucket = {
  from: string;
  published: number;
  started: number;
  completed: number;
  requests: number;
  bookings: number;
};
/** Comptages agrégés de `/admin/marketing/trips` : aucune donnée personnelle. */
export type TripStats = {
  asOf: string;
  window: Overview["window"];
  interval: TripInterval;
  live: TripLive;
  current: TripTotals;
  previous: TripTotals;
  series: TripBucket[];
  definitions: Record<string, string>;
};
export type Zone = {
  id: string;
  name: string;
  point: { coordinates: [number, number] };
  suppressed: boolean;
  trips: number | null;
  completed: number | null;
  requests: number | null;
  expired: number | null;
};
export type Agent = {
  agentId: string;
  firstName: string;
  team: string;
  referred: number;
  drivers: number;
  converted: number;
};
export type Budget = { dailyCredits: number; remaining: number; used: number; day: string; revision: number };
export type Decision = "approved" | "rejected";
export type Offer = {
  code: string;
  title: string;
  maxUses: number;
  discountPercent: number;
  startsAt: string;
  endsAt: string;
};
export type Promotion = Offer & {
  id: string;
  createdBy: string;
  revision: number;
  state: Decision | "pending" | "withdrawn";
  reason: string | null;
};
export type Audit = {
  id: string;
  createdAt: string;
  actorId: string | null;
  action: string;
  targetId: string | null;
};
export type Impact = {
  assigned: number;
  controls: number;
  conversions: number;
  controlConversions: number;
  conversionPercent: number | null;
  controlPercent: number | null;
  differencePoints: number | null;
  mature: boolean;
};

export function recent(days: number, now = Date.now()): Period {
  const end = now + 3600000;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(end - (days - 1) * 86400000), to: iso(end) };
}
export function validPeriod(p: Period, today = recent(1).to) {
  for (const date of [p.from, p.to]) {
    const time = Date.parse(date);
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) return false;
  }
  const gap = Date.parse(p.to) - Date.parse(p.from);
  return p.from >= "2000-01-01" && p.to <= today && gap >= 0 && gap < 366 * 86400000;
}
export function numberFr(value: number | null | undefined) {
  return value == null ? "—" : value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}
export const percent = (n: number | null) => (n === null ? "—" : `${numberFr(n)} %`);
export const dateFr = (iso: string, year = false) =>
  new Date(iso).toLocaleDateString("fr-FR", {
    timeZone: "Africa/Kinshasa",
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
  });
export const momentFr = (value: string) =>
  new Date(value).toLocaleString("fr-FR", {
    timeZone: "Africa/Kinshasa",
    dateStyle: "short",
    timeStyle: "short",
  });
/** Libellés du journal marketing, partagés par le journal et le profil du responsable. */
export const AUDIT_EVENTS: Readonly<Record<string, string>> = {
  "report.export": "Rapport exporté",
  "promotion.proposed": "Promotion proposée",
  "promotion.withdrawn": "Proposition retirée",
  "promotion.approved": "Promotion approuvée",
  "promotion.rejected": "Promotion refusée",
  "budget.change": "Plafond SMS modifié",
  "field.target": "Objectif terrain fixé",
  "field.zones": "Zones d’un agent modifiées",
  "mobile.campaign.save": "Brouillon push enregistré",
  "mobile.campaign.approve": "Push approuvé",
  "mobile.campaign.launch": "Push lancé",
  "mobile.campaign.cancel": "Push annulé",
  "sms.launch": "Campagne SMS lancée",
  "sms.create": "Brouillon SMS créé",
  "sms.update": "Brouillon SMS modifié",
  "sms.test_started": "Test SMS lancé",
  "sms.test_sent": "Test SMS envoyé",
  "sms.cancel": "Campagne SMS annulée",
  "sms.resume": "Campagne SMS reprise",
  "sms.manager_budget_exhausted": "Plafond SMS atteint",
  "sms.scheduled_paused": "Envoi programmé suspendu",
  "sms.scheduled_started": "Envoi programmé lancé",
};
export const auditLabel = (action: string) => AUDIT_EVENTS[action] ?? action;
/** Les actions d'une personne dans une page du journal, les plus récentes d'abord. */
export const actionsBy = (items: readonly Audit[], actorId: string, max = 5) =>
  items.filter((item) => item.actorId === actorId).slice(0, max);

export function campaignLink(channel: "sms" | "push", audience: Audience) {
  const params = new URLSearchParams(channel === "sms" ? "campagne=nouvelle" : "tab=campaigns&nouvelle=1");
  if (audience.role) params.set("population", audience.role);
  if (audience.segment) params.set("segment", audience.segment);
  if (audience.zoneId) params.set("zoneId", audience.zoneId);
  return `/${channel === "sms" ? "sms-marketing" : "mobile-operations"}?${params}`;
}
// Seuls des critères d'audience sont transférés. Une URL ne peut ni créer ni envoyer de campagne.
export function readTarget(query: string): Audience | null {
  const params = new URLSearchParams(query);
  if (["population", "segment", "zoneId"].some((key) => params.getAll(key).length > 1)) return null;
  const role = params.get("population"),
    segment = params.get("segment"),
    zoneId = params.get("zoneId");
  if (role !== null && role !== "driver" && role !== "passenger") return null;
  if (segment !== null && !Object.hasOwn(segments, segment)) return null;
  if (zoneId !== null && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(zoneId)) return null;
  return {
    ...(role ? { role } : {}),
    ...(segment ? { segment: segment as Segment } : {}),
    ...(zoneId ? { zoneId } : {}),
  };
}

// Les critères transférés ne concernent que le brouillon ouvert depuis le tableau de bord.
export function clearCampaignTarget() {
  const url = new URL(window.location.href);
  for (const key of ["nouvelle", "population", "segment", "zoneId"]) url.searchParams.delete(key);
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url.href);
}
