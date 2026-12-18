import {
  Activity,
  AlertTriangle,
  BadgeDollarSign,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  Car,
  CarFront,
  ClipboardList,
  FileBarChart,
  Coins,
  Crown,
  Download,
  Gift,
  HandCoins,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  Map as MapIcon,
  Megaphone,
  MessageSquareText,
  Route,
  Settings,
  Share2,
  ShieldCheck,
  Star,
  Smartphone,
  Store,
  Tags,
  Truck,
  UserPlus,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

export type BadgeKey =
  | "kyc"
  | "tripRequests"
  | "bookings"
  | "reports"
  | "subscriptions";

export interface NavItem {
  readonly label: string;
  readonly href: string;
  readonly icon: LucideIcon;
  readonly badgeKey?: BadgeKey;
  /** Mots supplementaires reconnus par la palette de commandes. */
  readonly keywords?: string;
  /** Raccourci vers une vue d'une autre page: cherchable (Ctrl K) mais
      absent du menu lateral, pour garder un menu court. */
  readonly paletteOnly?: boolean;
}

export interface NavGroup {
  readonly label: string;
  readonly items: readonly NavItem[];
}

/* Regroupement par espaces de travail, comme dans le cahier des charges
   (section 26) plutot qu'une longue liste a plat. */
export const navGroups: readonly NavGroup[] = [
  {
    label: "Vue d’ensemble",
    items: [
      { label: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard, keywords: "accueil statistiques kpi" },
      { label: "Carte des trajets", href: "/trips#carte", icon: MapPin, keywords: "temps réel live carte", paletteOnly: true },
      { label: "Analyses", href: "/analytics", icon: BarChart3, keywords: "bi rapports croissance rétention" },
    ],
  },
  {
    label: "Utilisateurs et ressources",
    items: [
      { label: "Utilisateurs", href: "/users", icon: Users, keywords: "passagers comptes" },
      { label: "Conducteurs", href: "/users?role=driver", icon: Car, keywords: "chauffeurs véhicules", paletteOnly: true },
      { label: "Véhicules", href: "/vehicles", icon: CarFront, keywords: "propriétaires plaques voitures motos tricycles" },
      { label: "Validation KYC", href: "/kyc", icon: ShieldCheck, badgeKey: "kyc", keywords: "identité documents" },
      { label: "Contrôle des flottes", href: "/fleet-registry", icon: Truck, keywords: "flottes partenaires registre véhicules plaques vérification propriétaires" },
    ],
  },
  {
    label: "Exploitation",
    items: [
      { label: "Trajets", href: "/trips", icon: Route, keywords: "covoiturage courses" },
      { label: "Demandes de trajet", href: "/trip-requests", icon: ClipboardList, badgeKey: "tripRequests" },
      { label: "Réservations", href: "/bookings", icon: Calendar, badgeKey: "bookings" },
      { label: "Signalements", href: "/reports", icon: AlertTriangle, badgeKey: "reports", keywords: "sécurité incidents sos" },
      { label: "Zones", href: "/zones", icon: MapIcon, keywords: "géographie communes quartiers kinshasa" },
    ],
  },
  {
    label: "Finances",
    items: [
      { label: "Paiements", href: "/payments", icon: BadgeDollarSign, keywords: "transactions mobile money retraits" },
      { label: "Jetons", href: "/tokens", icon: Coins, keywords: "wallet portefeuille" },
      { label: "Abonnements", href: "/subscriptions", icon: Crown, badgeKey: "subscriptions", keywords: "conducteur financement" },
      { label: "États financiers", href: "/etats-financiers", icon: Landmark, keywords: "compte de résultat bilan situation trésorerie flux comptabilité comptable rapport mensuel trimestriel annuel excel pdf" },
    ],
  },
  {
    /* Intitulé de rubrique : chaque service a sa propre entrée. */
    label: "Zwanga Services",
    items: [
      { label: "Équipements", href: "/zwanga-services/equipements", icon: Smartphone, keywords: "téléphone casque traceur gps matériel livraison crédit matériel financement" },
      { label: "Véhicules à crédit", href: "/zwanga-services/vehicules", icon: CarFront, keywords: "voiture moto tricycle financement véhicule" },
      { label: "Gestion du crédit", href: "/zwanga-services/credits", icon: HandCoins, keywords: "échéancier échéances impayés retard recouvrement débiteurs relance rééchelonnement remboursement zwanga pro" },
      { label: "Démarches et documents", href: "/pro-services", icon: Briefcase, keywords: "devis démarches documents dossiers zwanga services" },
      { label: "Documents et tarifs", href: "/pro-services/tariffs", icon: Tags, keywords: "prix individuels documents permis assurance coûts estimation catalogue" },
      { label: "Catalogue et tarifs", href: "/zwanga-pro/catalogue", icon: Tags, keywords: "produits prix stock offres catalogue" },
    ],
  },
  {
    label: "Croissance commerciale",
    items: [
      { label: "Promotions", href: "/promotions", icon: Gift, keywords: "codes fidélité marketing" },
      { label: "Parrainage", href: "/referrals", icon: Share2, keywords: "filleuls récompenses" },
      { label: "SMS marketing", href: "/sms-marketing", icon: MessageSquareText, keywords: "campagne sms message promotion relance envoi masse mobishastra désinscription" },
      { label: "Espaces partenaires", href: "/espaces-partenaires", icon: Building2, keywords: "organisations demandes activation affiliations flottes" },
      { label: "Agents de terrain", href: "/terrain-agents", icon: Megaphone, keywords: "recrutement crm" },
      { label: "Demandes des agents", href: "/demandes-agents", icon: ClipboardList, keywords: "filleul réclamation rattachement carte correction" },
      { label: "Candidatures agents", href: "/candidatures", icon: UserPlus },
      { label: "Entreprises", href: "/companies", icon: Building2, keywords: "partenaires flottes b2b" },
    ],
  },
  {
    label: "Relation client",
    items: [
      { label: "Support", href: "/support", icon: LifeBuoy, keywords: "tickets réclamations faq" },
      { label: "Évaluations", href: "/evaluations", icon: Star, keywords: "notes avis qualité" },
    ],
  },
  {
    label: "Applications mobiles",
    items: [
      { label: "Mises à jour", href: "/app-updates", icon: Download, keywords: "versions notification push annonces diffusion android ios" },
    ],
  },
  {
    label: "Système",
    items: [
      { label: "Paramètres", href: "/settings", icon: Settings, keywords: "configuration" },
      { label: "Profil admin", href: "/profile", icon: UserRound, keywords: "mot de passe compte", paletteOnly: true },
    ],
  },
];

export const marketerGroups: readonly NavGroup[] = [
  {
    label: "Statistiques",
    items: [{ label: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Compte",
    items: [
      { label: "Paramètres", href: "/settings", icon: Settings },
      { label: "Profil", href: "/profile", icon: UserRound },
    ],
  },
];

const marketingHome: NavItem = {
  label: "Pilotage marketing", href: "/marketing", icon: BarChart3,
  keywords: "audiences croissance rétention terrain zones promotions budget campagnes journal",
};
const marketingTrips: NavItem = {
  label: "Trajets en direct", href: "/marketing/trajets", icon: Activity,
  keywords: "temps réel trajets en cours départs demandes réservations statistiques",
};
const marketingReports: NavItem = {
  label: "Rapports", href: "/marketing/rapports", icon: FileBarChart,
  keywords: "reporting export excel pdf stores téléchargements avis acquisition",
};

export function workspaceGroups(role?: string): readonly NavGroup[] {
  if (role === "marketer") return marketerGroups;
  if (role === "marketing_manager") return [
    { label: "Marketing", items: [
      marketingHome,
      marketingTrips,
      marketingReports,
      { label: "Agents de terrain", href: "/terrain-agents", icon: Megaphone, keywords: "équipes objectifs zones rapports classement recrutement" },
      { label: "SMS marketing", href: "/sms-marketing", icon: MessageSquareText, keywords: "campagnes relances" },
    ] },
    marketerGroups[1],
  ];
  if (role === "super_admin") return navGroups.map(group =>
    group.label === "Croissance commerciale" ? { ...group, items: [marketingHome, marketingTrips, marketingReports, ...group.items] } : group,
  );
  return role === "admin" ? navGroups : [];
}

/** UI visibility follows the permissions returned by NestJS, never a local role guess. */
export function withStoreNavigation(groups: readonly NavGroup[], permissions: readonly string[]) {
  const items: NavItem[] = [];
  if (permissions.some((p) => p.startsWith('store.')))
    items.push({ label: 'Stores & Distribution', href: '/stores', icon: Store, keywords: 'google play apple avis analytics intégrations synchronisations' });
  if (permissions.some((p) => p.startsWith('mobile.')) || permissions.includes('store.versions.read'))
    items.push({ label: 'Supervision mobile', href: '/mobile-operations', icon: Smartphone, keywords: 'installations campagnes versions politiques android ios' });
  if (!items.length) return groups;
  if (groups.some(group => group.label === 'Applications mobiles'))
    return groups.map(group => group.label === 'Applications mobiles' ? { ...group, items: [...group.items, ...items] } : group);
  return [...groups.slice(0, -1), { label: 'Applications mobiles', items }, ...groups.slice(-1)];
}

/** A common location label for every admin screen, including nested dossiers. */
export function adminLocation(pathname: string | null, role = "super_admin") {
  const groups = withStoreNavigation(workspaceGroups(role), ['store.analytics.read', 'mobile.installations.read']);
  const candidates = groups.flatMap(group => group.items.filter(item => !item.paletteOnly).map(item => ({
    href: item.href.split('?')[0], label: item.label, group: group.label,
  }))).sort((a, b) => b.href.length - a.href.length);
  return candidates.find(item => pathname === item.href || pathname?.startsWith(item.href + '/'))
    ?? { href: '/dashboard', label: pathname === '/search' ? 'Recherche globale' : 'Administration', group: 'Zwanga' };
}

export function matchesAdminPage(query: string, item: NavItem, group: string) {
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const text = normalize(`${item.label} ${group} ${item.keywords ?? ''}`);
  return normalize(query).trim().split(/\s+/).filter(Boolean).every(word => text.includes(word));
}

/* Un lien actif doit etre unique: "/users?role=driver" ne doit pas allumer
   aussi "Utilisateurs". */
export const isNavItemActive = (
  item: NavItem,
  pathname: string | null,
  search: string
) => {
  const [rawPath, rawQuery = ""] = item.href.split("#")[0].split("?");
  if (!pathname) return false;
  if (rawPath === "/dashboard") return pathname === "/dashboard";
  // « Pilotage marketing » ne s'allume pas sur ses pages sœurs (trajets, rapports).
  if (rawPath === "/marketing") return pathname === "/marketing";
  if (rawPath === "/pro-services" && (pathname === '/pro-services/tariffs' || pathname.startsWith('/pro-services/tariffs/'))) return false;
  const samePath = pathname === rawPath || pathname.startsWith(`${rawPath}/`);
  if (!samePath) return false;
  if (rawPath === "/users") {
    const wantsDriver = rawQuery.includes("role=driver");
    const isDriver = new URLSearchParams(search).get("role") === "driver";
    // « Conducteurs » n'est plus dans le menu: « Utilisateurs » couvre les deux vues.
    return wantsDriver ? isDriver : true;
  }
  return true;
};
