"use client";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { isAdminRole, isMarketingManager } from "@/lib/features/auth/adminRoles";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Activity, Download, Layers, LayoutDashboard, MessageSquare, Settings, Smartphone, TrendingUp } from "lucide-react";

import { createRequestIntent } from "@/lib/features/mobileOperations/mobilePresentation";
import {
  useGetStoreDiagnosticsQuery,
  useGetStoreStatusQuery,
  useSyncStoreMutation,
  type StorePlatform,
  type StoreTask,
} from "@/lib/features/stores/storesApi";
import { lastSuccessfulImport } from "@/lib/features/stores/storeAvailability";
import { relativeTime, STORE_PLATFORM_LABEL } from "@/lib/features/stores/storeMonitoring";
import { SYNC_TASK } from "@/lib/features/stores/storeLabels";
import { STORE_DOWNLOAD_REFRESH } from "@/lib/features/stores/storePresentation";
import { readStoreWorkspace, storeWorkspaceQuery, validStoreRange } from "@/lib/features/stores/storeWorkspace";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/utils/apiErrors";
import { notify } from "@/app/components/ui/Feedback";
import { SkeletonCards } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./stores.module.css";
import { StoreAvailability } from "./StoreAvailability";
import { StoreMonitoring } from "./StoreMonitoring";
import { StoreIndicators, StoreMetricHistory } from "./StoreIndicators";
import { StoreReviewList } from "./StoreReviews";
import { StoreRecordList } from "./StoreVersions";
import { StoreSyncs } from "./StoreSyncs";
import { StoreAccess, StoreAlerts, StoreAudit, StoreConfiguration } from "./StoreSettings";
import { StoreExport } from "./StoreExport";
import { StoreGrowth } from "./StoreGrowth";

const TABS: Record<string, { label: string; permission: string; hint: string }> = {
  growth: { label: "Croissance", permission: "store.analytics.read", hint: "Téléchargements, impressions, conversion et avis de chaque store, comparés à la période précédente." },
  monitoring: { label: "Synthèse technique", permission: "store.analytics.read", hint: "État des connexions et des imports, alertes et journal quotidien des données reçues." },
  overview: { label: "Indicateurs", permission: "store.analytics.read", hint: "Un indicateur à la fois, jour par jour, et la comparaison de deux versions." },
  metrics: { label: "Historique détaillé", permission: "store.analytics.read", hint: "Toutes les valeurs importées, ligne par ligne." },
  reviews: { label: "Avis", permission: "store.reviews.read", hint: "Lire les avis et y répondre après validation." },
  versions: { label: "Versions publiées", permission: "store.versions.read", hint: "Ce qui est en ligne ou en test sur chaque store." },
  builds: { label: "Builds de test (iOS)", permission: "store.versions.read", hint: "Builds envoyés à Apple et groupes TestFlight." },
  vitals: { label: "Plantages et lenteurs", permission: "store.vitals.read", hint: "Problèmes de stabilité signalés par les stores." },
  syncs: { label: "Imports", permission: "store.sync.read", hint: "Récupérer les dernières données des stores et suivre les imports." },
  alerts: { label: "Alertes", permission: "store.alerts.read", hint: "Problèmes en cours et règles qui préviennent l’équipe." },
  configuration: { label: "Connexions aux stores", permission: "store.integrations.manage", hint: "Accès de Zwanga à Google Play et App Store Connect." },
  access: { label: "Accès de l’équipe", permission: "store.access.manage", hint: "Qui peut voir ou faire quoi dans cet espace." },
  audit: { label: "Journal des actions", permission: "store.audit.read", hint: "Toutes les modifications faites dans cet espace." },
};
/** Le marketing d'abord (croissance, avis), puis le détail et la technique. */
const SECTIONS = [
  { name: "Croissance", icon: TrendingUp, tabs: ["growth"] },
  { name: "Avis clients", icon: MessageSquare, tabs: ["reviews"] },
  { name: "Données détaillées", icon: LayoutDashboard, tabs: ["overview", "metrics"] },
  { name: "Versions et stabilité", icon: Layers, tabs: ["versions", "builds", "vitals"] },
  { name: "Supervision technique", icon: Activity, tabs: ["monitoring", "syncs", "alerts"] },
  { name: "Réglages", icon: Settings, tabs: ["configuration", "access", "audit"] },
] as const;
/** Le responsable marketing ne voit que l'utile : la croissance et les avis. */
const MANAGER_TABS = ["growth", "reviews"];
/** Chaque onglet n'affiche que les filtres qu'il utilise réellement. */
const FILTERS: Record<string, { period?: string; platform?: boolean; details?: boolean }> = {
  growth: { period: "Période" },
  monitoring: { period: "Période", platform: true, details: true },
  overview: { period: "Période", platform: true, details: true },
  metrics: { period: "Période", platform: true, details: true },
  reviews: { period: "Avis publiés", platform: true, details: true },
  versions: { platform: true },
  vitals: { platform: true },
  syncs: { period: "Période à importer", platform: true },
};
const AVAILABILITY_TASK: Record<string, StoreTask | undefined> = {
  reviews: "reviews",
  versions: "catalog",
  builds: "catalog",
  vitals: "vitals",
};
const PRESETS = [7, 30, 90];
const day = (offset = 0) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);

export default function StoresPage() {
  const {data:profile}=useGetCurrentUserProfileQuery();
  const status = useGetStoreStatusQuery(undefined, { refetchOnMountOrArgChange: true });
  const intent = useRef(createRequestIntent());
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState("growth");
  const [platform, setPlatform] = useState<StorePlatform | "">("");
  const [from, setFrom] = useState(day(29));
  const [to, setTo] = useState(day());
  const [page, setPage] = useState(1);
  const [country, setCountry] = useState("");
  const [version, setVersion] = useState("");
  const [rating, setRating] = useState("");
  const [search, setSearch] = useState("");
  const [response, setResponse] = useState("");
  const [reviewStatus, setReviewStatus] = useState("");
  const [metric, setMetric] = useState("");
  const [exporting, setExporting] = useState(false);
  const [sync, syncState] = useSyncStoreMutation();
  const [bulk, setBulk] = useState<StorePlatform | null>(null);
  const diagnostics = useGetStoreDiagnosticsQuery(undefined, { ...STORE_DOWNLOAD_REFRESH, skip: !status.data?.enabled });

  const permissions = status.data?.permissions ?? [];
  const enabled = !!status.data?.enabled;
  const can = (permission: string) => permissions.includes(permission);
  const manager = isMarketingManager(profile?.user.role);
  const available = Object.keys(TABS).filter((id) => can(TABS[id].permission) && (!manager || MANAGER_TABS.includes(id)));
  const current = available.includes(tab) ? tab : available[0];
  const rangeValid = validStoreRange(from, to);
  const filters = FILTERS[current ?? ""] ?? {};
  const importing = syncState.isLoading || bulk !== null;
  const lastImport = lastSuccessfulImport(diagnostics.currentData?.platforms.flatMap((item) => item.sources) ?? []);

  useEffect(() => {
    const restore = () => {
      const value = readStoreWorkspace(window.location.search, day(29), day());
      setTab(value.tab); setPlatform(value.platform); setFrom(value.from); setTo(value.to); setPage(value.page);
      setCountry(value.country); setVersion(value.version); setRating(value.rating); setSearch(value.search);
      setResponse(value.response); setReviewStatus(value.reviewStatus); setMetric(value.metric); setHydrated(true);
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const state = { tab, platform, from, to, page, country, version, rating, search, response, reviewStatus, metric };
  useEffect(() => {
    if (!hydrated) return;
    const query = storeWorkspaceQuery(state);
    if (window.location.search !== `?${query}`) window.history.replaceState(null, "", `/stores?${query}`);
  }, [hydrated, tab, platform, from, to, page, country, version, rating, search, response, reviewStatus, metric]);

  const openTab = (value: string) => {
    setTab(value);
    setPage(1);
    const query = storeWorkspaceQuery({ ...state, tab: value, page: 1 });
    if (window.location.search !== `?${query}`) window.history.pushState(null, "", `/stores?${query}`);
  };
  /** Tout changement de filtre ramène à la première page. */
  const filter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };
  const setPeriod = (start: string, end: string) => {
    setFrom(start);
    setTo(end);
    setPage(1);
  };
  const resetFilters = () => {
    setPlatform(""); setPeriod(day(29), day()); setCountry(""); setVersion(""); setSearch("");
    setRating(""); setResponse(""); setReviewStatus(""); setMetric("");
  };
  const filtered = !!platform || from !== day(29) || to !== day() || !!country || !!version;

  const start = async (provider: StorePlatform, task: StoreTask) => {
    if (!rangeValid) {
      notify("Choisissez d’abord une période valide (93 jours au plus, sans date future).", "error");
      return;
    }
    const key = JSON.stringify({ provider, task, from, to });
    try {
      await sync({ platform: provider, task, from, to, requestId: intent.current.id(key) }).unwrap();
      intent.current.complete(key);
      notify("Import demandé. Son avancement s’affiche dans l’onglet Imports.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Import non confirmé. Consultez l’onglet Imports avant de recommencer."), "error");
    }
  };
  /** Lance les imports d'un store l'un après l'autre, avec un seul message de résultat. */
  const startAll = async (provider: StorePlatform, tasks: StoreTask[]) => {
    if (!rangeValid) {
      notify("Choisissez d’abord une période valide (93 jours au plus, sans date future).", "error");
      return;
    }
    setBulk(provider);
    let done = 0;
    const refused: string[] = [];
    try {
      for (const [index, task] of tasks.entries()) {
        const key = JSON.stringify({ provider, task, from, to });
        try {
          await sync({ platform: provider, task, from, to, requestId: intent.current.id(key) }).unwrap();
          intent.current.complete(key);
          done += 1;
        } catch (error) {
          if (getApiErrorStatus(error) === 429) {
            // Le serveur accepte 5 demandes par minute : inutile d'insister.
            const rest = tasks.slice(index).map((item) => SYNC_TASK[item]?.label ?? item).join(", ");
            refused.push(`${rest} : trop de demandes d’affilée, réessayez dans une minute`);
            break;
          }
          refused.push(`${SYNC_TASK[task]?.label ?? task} : ${getApiErrorMessage(error, "demande non confirmée")}`);
        }
      }
    } finally {
      setBulk(null);
    }
    const name = STORE_PLATFORM_LABEL[provider];
    const plural = done > 1 ? "s" : "";
    if (!refused.length) notify(`${done} imports demandés pour ${name}. Leur avancement s’affiche dans l’historique ci-dessous.`, "success");
    else if (done) notify(`${done} import${plural} demandé${plural} pour ${name}. Non lancé : ${refused.join(" · ")}`, "info");
    else notify(`Aucun import lancé pour ${name}. ${refused.join(" · ")}`, "error");
  };

  if (status.isLoading)
    return (
      <div className={shared.page} aria-busy="true">
        <span className="sr-only" role="status">Chargement des autorisations…</span>
        <SkeletonCards count={4} />
        <SkeletonCards count={2} height={260} />
      </div>
    );
  if (status.error)
    return (
      <div className={shared.page}>
        <h1>Stores & Distribution</h1>
        <div role="alert" className={styles.alert}>
          {getApiErrorMessage(status.error, "Espace Stores indisponible ou non autorisé pour ce compte.")}
          <button type="button" onClick={() => void status.refetch()} className={shared.secondaryButton}>Réessayer</button>
        </div>
      </div>
    );

  const section = SECTIONS.find((item) => (item.tabs as readonly string[]).includes(current ?? ""));
  const sectionTabs = section ? section.tabs.filter((id) => available.includes(id)) : [];

  return (
    <div className={shared.page}>
      <header className={styles.header}>
        <div>
          <h1>Stores & Distribution</h1>
          <p className={shared.mutedText}>
            Téléchargements, impressions, avis et versions de Zwanga sur Google Play et l’App Store. Les chiffres viennent
            des stores eux-mêmes ; rien n’est publié sur les stores depuis cet écran.
          </p>
        </div>
        <div className={styles.headerActions}>
          {enabled && can("store.reports.export") ? (
            <button type="button" className={shared.secondaryButton} onClick={() => setExporting(true)}>
              <Download size={16} aria-hidden="true" />
              Exporter un rapport
            </button>
          ) : null}
          {isAdminRole(profile?.user.role) && <Link href="/app-updates" className={shared.secondaryButton}>Annoncer une mise à jour</Link>}
          {permissions.some((p) => p.startsWith("mobile.")) ? (
            <Link href="/mobile-operations" className={shared.secondaryButton}>
              <Smartphone size={16} aria-hidden="true" />
              Supervision mobile
            </Link>
          ) : null}
        </div>
      </header>

      {!enabled ? (
        <section className={styles.warning} role="status">
          <div>
            <strong>Module Stores désactivé sur le serveur</strong>
            <p className={styles.muted}>
              L’équipe technique doit activer STORE_MANAGEMENT_ENABLED et configurer les accès aux stores sur le backend.
              Aucune clé n’est saisie dans le navigateur.
            </p>
          </div>
        </section>
      ) : !current ? (
        <p role="status" className={styles.info}>Votre compte n’a accès à aucune rubrique Stores. Demandez les autorisations à un administrateur.</p>
      ) : (
        <>
          {!status.data?.scheduled && can("store.sync.read") ? (
            <div className={styles.warning} role="status">
              <span style={{ flex: "1 1 320px" }}>
                <strong>Les données des stores n’arrivent pas toutes seules.</strong> Les imports automatiques sont arrêtés sur le
                serveur : rien ne change tant qu’un membre de l’équipe ne lance pas un import.{" "}
                {lastImport ? `Dernier import réussi ${relativeTime(lastImport)}.` : diagnostics.currentData ? "Aucun import n’a encore réussi." : ""}
                <small className={styles.cellSub}>
                  Pour les rendre automatiques, l’équipe technique doit activer STORE_SYNC_ENABLED sur le serveur, une fois les
                  connexions vérifiées.
                </small>
              </span>
              {can("store.sync.read") && current !== "syncs" ? (
                <button type="button" className={shared.secondaryButton} onClick={() => openTab("syncs")}>
                  {can("store.sync.execute") ? "Importer maintenant" : "Voir les imports"}
                </button>
              ) : null}
            </div>
          ) : null}

          <nav className={styles.sections} aria-label="Rubriques Stores">
            {SECTIONS.map((item) => {
              const first = item.tabs.find((id) => available.includes(id));
              if (!first) return null;
              const Icon = item.icon;
              return (
                <button key={item.name} type="button" aria-current={item === section ? "page" : undefined} onClick={() => openTab(first)}>
                  <Icon size={16} aria-hidden="true" />
                  {item.name}
                </button>
              );
            })}
          </nav>

          {sectionTabs.length > 1 ? (
            <nav className={styles.chips} aria-label={`Sections ${section?.name ?? ""}`}>
              {sectionTabs.map((id) => (
                <button key={id} type="button" className={styles.chip} aria-current={id === current ? "page" : undefined} onClick={() => openTab(id)}>
                  {TABS[id].label}
                </button>
              ))}
            </nav>
          ) : null}
          <p className={styles.muted}>{TABS[current].hint}</p>

          {filters.period || filters.platform ? (
            <div className={styles.filters} role="group" aria-label="Filtres">
              {filters.platform ? (
                <div className={styles.filterGroup}>
                  <span>Store</span>
                  <div className={styles.chips}>
                    {([["", "Tous"], ["google", "Google Play"], ["apple", "App Store"]] as const).map(([value, label]) => (
                      <button key={value} type="button" className={styles.chip} aria-pressed={platform === value} onClick={() => filter(setPlatform)(value)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {filters.period ? (
                <>
                  <div className={styles.filterGroup}>
                    <span>{filters.period}</span>
                    <div className={styles.chips}>
                      {PRESETS.map((days) => (
                        <button key={days} type="button" className={styles.chip} aria-pressed={from === day(days - 1) && to === day()} onClick={() => setPeriod(day(days - 1), day())}>
                          {days} derniers jours
                        </button>
                      ))}
                    </div>
                  </div>
                  <label>
                    <span>Du</span>
                    <input type="date" value={from} max={to} onChange={(event) => filter(setFrom)(event.target.value)} />
                  </label>
                  <label>
                    <span>Au</span>
                    <input type="date" value={to} min={from} max={day()} onChange={(event) => filter(setTo)(event.target.value)} />
                  </label>
                </>
              ) : null}
              {filters.details ? (
                <details className={styles.more} open={!!country || !!version}>
                  <summary>Filtrer par pays ou par version{country || version ? ` (${[country, version && `v${version}`].filter(Boolean).join(", ")})` : ""}</summary>
                  <div className={styles.moreFields}>
                    <label>
                      <span>Pays</span>
                      <input value={country} maxLength={32} placeholder="Ex. CD, FR" onChange={(event) => filter(setCountry)(event.target.value.toUpperCase())} />
                    </label>
                    <label>
                      <span>Version de l’app</span>
                      <input value={version} maxLength={100} placeholder="Ex. 1.5.0" onChange={(event) => filter(setVersion)(event.target.value)} />
                    </label>
                    <p className={styles.muted}>Chaque store ne fournit pas toujours ce découpage : un chiffre absent n’est pas un zéro.</p>
                  </div>
                </details>
              ) : null}
              {filtered ? (
                <button type="button" className={styles.linkButton} onClick={resetFilters}>Réinitialiser les filtres</button>
              ) : null}
            </div>
          ) : null}
          {filters.period && !rangeValid ? (
            <p role="alert" className={styles.alert}>Choisissez deux dates dans le bon ordre, sur 93 jours au plus et sans date future.</p>
          ) : null}

          {hydrated && status.data && (current in AVAILABILITY_TASK || ["monitoring", "overview", "metrics"].includes(current)) ? (
            <StoreAvailability
              status={status.data}
              platform={current === "builds" ? "apple" : platform || undefined}
              task={AVAILABILITY_TASK[current]}
              openTab={openTab}
              start={(provider, task) => void start(provider, task)}
              importing={importing}
              validRange={rangeValid}
            />
          ) : null}

          {hydrated && status.data ? (
            <TabContent
              tab={current}
              status={status.data}
              permissions={permissions}
              rangeValid={rangeValid}
              filters={{ from, to, platform: platform || undefined, country: country || undefined, version: version || undefined }}
              page={page}
              setPage={setPage}
              openTab={openTab}
              selectDay={(value) => setPeriod(value, value)}
              metric={metric}
              setMetric={filter(setMetric)}
              reviewFilters={{ rating, search, response, reviewStatus }}
              setReviewFilter={{ rating: filter(setRating), search: filter(setSearch), response: filter(setResponse), reviewStatus: filter(setReviewStatus) }}
              start={start}
              startAll={startAll}
              bulk={bulk}
              importing={importing}
            />
          ) : null}
        </>
      )}

      {exporting ? (
        <StoreExport
          permissions={permissions}
          period={{ from, to, valid: rangeValid }}
          platform={platform || undefined}
          onClose={() => setExporting(false)}
        />
      ) : null}
    </div>
  );
}

type Filters = { from: string; to: string; platform?: StorePlatform; country?: string; version?: string };

function TabContent(props: {
  tab: string;
  status: NonNullable<ReturnType<typeof useGetStoreStatusQuery>["data"]>;
  permissions: string[];
  rangeValid: boolean;
  filters: Filters;
  page: number;
  setPage: (page: number) => void;
  openTab: (tab: string) => void;
  selectDay: (date: string) => void;
  metric: string;
  setMetric: (metric: string) => void;
  reviewFilters: { rating: string; search: string; response: string; reviewStatus: string };
  setReviewFilter: Record<"rating" | "search" | "response" | "reviewStatus", (value: string) => void>;
  start: (platform: StorePlatform, task: StoreTask) => Promise<void>;
  startAll: (platform: StorePlatform, tasks: StoreTask[]) => Promise<void>;
  bulk: StorePlatform | null;
  importing: boolean;
}) {
  const { tab, status, permissions, rangeValid, filters, page, setPage, openTab } = props;
  const periodTabs = ["growth", "monitoring", "overview", "metrics", "reviews"];
  if (periodTabs.includes(tab) && !rangeValid) return null;
  switch (tab) {
    case "growth":
      return <StoreGrowth period={{ from: filters.from, to: filters.to }} permissions={permissions} openReviews={() => openTab("reviews")} />;
    case "monitoring":
      return <StoreMonitoring filters={filters} status={status} openTab={openTab} />;
    case "overview":
      return <StoreIndicators filters={filters} metric={props.metric} setMetric={props.setMetric} selectDay={props.selectDay} />;
    case "metrics":
      return <StoreMetricHistory filters={filters} metric={props.metric} setMetric={props.setMetric} page={page} setPage={setPage} />;
    case "reviews":
      return (
        <StoreReviewList
          filters={filters}
          values={props.reviewFilters}
          set={props.setReviewFilter}
          page={page}
          setPage={setPage}
          permissions={permissions}
          repliesEnabled={status.features?.reviewReplies !== false}
        />
      );
    case "versions":
    case "builds":
    case "vitals":
      return (
        <StoreRecordList
          kind={tab === "versions" ? "release" : tab === "builds" ? "build" : "performance"}
          platform={tab === "builds" ? "apple" : filters.platform}
          page={page}
          setPage={setPage}
          editable={permissions.includes("store.integrations.manage")}
          canManageTeam={permissions.includes("store.access.manage")}
        />
      );
    case "syncs":
      return (
        <StoreSyncs
          status={status}
          permissions={permissions}
          platform={filters.platform}
          period={{ from: filters.from, to: filters.to, valid: rangeValid }}
          page={page}
          setPage={setPage}
          start={props.start}
          startAll={props.startAll}
          bulk={props.bulk}
          importing={props.importing}
        />
      );
    case "alerts":
      return <StoreAlerts permissions={permissions} />;
    case "configuration":
      return <StoreConfiguration status={status} permissions={permissions} />;
    case "access":
      return <StoreAccess permissions={permissions} />;
    case "audit":
      return <StoreAudit permissions={permissions} />;
    default:
      return null;
  }
}
