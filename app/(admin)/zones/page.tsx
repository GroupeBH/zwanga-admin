"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { MapPin } from "lucide-react";
import {
  useGetZonesStatusQuery,
  useGetZonesQuery,
  useGetZoneEventsQuery,
  useGetZoneAssignmentsQuery,
  useSaveZoneMutation,
  useUpdateZoneSettingsMutation,
  type ZoneStatus,
  type Zone,
} from "@/lib/features/zones/zonesApi";
import { parseZoneGeoJson, zonePreview } from "@/lib/features/zones/geometry";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { isSuperAdminRole } from "@/lib/features/auth/adminRoles";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction } from "@/app/components/ui/Feedback";
import shared from "../styles/page.module.css";
import local from "./zones.module.css";

function Pager({
  page,
  total,
  setPage,
}: {
  page: number;
  total: number;
  setPage: (value: number) => void;
}) {
  return (
    <div className={shared.pagination}>
      <span>
        {total} résultat(s) · Page {page}
      </span>
      <button
        className={shared.secondaryButton}
        disabled={page <= 1}
        onClick={() => setPage(page - 1)}
      >
        Précédent
      </button>
      <button
        className={shared.secondaryButton}
        disabled={page * 20 >= total}
        onClick={() => setPage(page + 1)}
      >
        Suivant
      </button>
    </div>
  );
}

function ZoneWorkspace() {
  const [tab, setTab] = useState<"zones" | "assignments" | "events">("zones");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Zone | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState(0);
  const [active, setActive] = useState(true);
  const [geoJson, setGeoJson] = useState("");
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const { data: profile } = useGetCurrentUserProfileQuery();
  const canWrite = isSuperAdminRole(profile?.user?.role);
  const zones = useGetZonesQuery(page, { skip: tab !== "zones" });
  const assignments = useGetZoneAssignmentsQuery(page, {
    skip: tab !== "assignments",
    pollingInterval: 30000,
  });
  const events = useGetZoneEventsQuery(page, {
    skip: tab !== "events",
    pollingInterval: 15000,
  });
  const [saveZone, { isLoading: saving }] = useSaveZoneMutation();
  const query =
    tab === "zones" ? zones : tab === "assignments" ? assignments : events;
  const data = query.currentData;
  const preview = useMemo(() => {
    if (formOpen) {
      try {
        return zonePreview([parseZoneGeoJson(geoJson)]);
      } catch {
        return null;
      }
    }
    return zonePreview((zones.currentData?.items ?? []).map((z) => z.geometry));
  }, [formOpen, geoJson, zones.currentData]);

  function openForm(zone: Zone | null) {
    setEditing(zone);
    setName(zone?.name ?? "");
    setDescription(zone?.description ?? "");
    setPriority(zone?.priority ?? 0);
    setActive(zone?.active ?? true);
    setGeoJson(zone ? JSON.stringify(zone.geometry, null, 2) : "");
    setFailure("");
    setMessage("");
    setFormOpen(true);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setFailure("");
    setMessage("");
    try {
      const geometry = parseZoneGeoJson(geoJson);
      if (
        !(await confirmAction({
          title: "Enregistrer la zone",
          message:
            "Ces limites seront utilisées pour les attributions et les alertes. Les trajets resteront autorisés hors couverture.",
          confirmLabel: "Enregistrer",
        }))
      )
        return;
      await saveZone({
        id: editing?.id,
        version: editing?.version,
        body: {
          name,
          description,
          priority,
          active,
          geometry: { ...geometry },
        },
      }).unwrap();
      setFormOpen(false);
      setMessage(
        "Zone enregistrée. L’attribution des trajets sera actualisée en arrière-plan.",
      );
    } catch (error) {
      setFailure(
        error instanceof Error
          ? error.message
          : getApiErrorMessage(error, "Impossible d’enregistrer la zone."),
      );
    }
  }
  async function importFile(file?: File) {
    if (!file) return;
    setFailure("");
    try {
      if (file.size > 250000)
        throw Error("Fichier trop volumineux (250 Ko maximum).");
      const text = await file.text();
      const geometry = parseZoneGeoJson(text);
      setGeoJson(JSON.stringify(geometry, null, 2));
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Import impossible.");
    }
  }
  return (
    <>
      <p className={shared.notice}>
        Mode observation : aucune demande ni aucun trajet bloqué hors
        couverture. Les alertes sont visibles ici, sans notification automatique
        au conducteur.
      </p>
      <div className={shared.toolbar}>
        {(["zones", "assignments", "events"] as const).map((value) => (
          <button
            key={value}
            className={
              tab === value ? shared.primaryButton : shared.secondaryButton
            }
            onClick={() => {
              setTab(value);
              setPage(1);
              setFormOpen(false);
              setFailure("");
            }}
          >
            {value === "zones"
              ? "Zones"
              : value === "assignments"
                ? "Attributions"
                : "Alertes hors zone"}
          </button>
        ))}
        <button
          className={shared.secondaryButton}
          disabled={query.isFetching}
          onClick={() => query.refetch()}
        >
          Actualiser
        </button>
        {tab === "zones" && canWrite && (
          <button
            className={shared.primaryButton}
            onClick={() => openForm(null)}
          >
            Nouvelle zone
          </button>
        )}
      </div>
      {message && (
        <p role="status" className={shared.successText}>
          {message}
        </p>
      )}
      {failure && (
        <p role="alert" className={shared.errorText}>
          {failure}
        </p>
      )}
      {formOpen && canWrite && (
        <section className={shared.section}>
          <h2>{editing ? "Modifier la zone" : "Nouvelle zone"}</h2>
          <form className={shared.form} onSubmit={submit}>
            <div className={shared.fieldGrid}>
              <label className={shared.filterField}>
                Nom
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className={shared.filterField}>
                Priorité en cas de chevauchement
                <input
                  type="number"
                  required
                  min={-1000}
                  max={1000}
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                />
              </label>
            </div>
            <label className={shared.filterField}>
              Description
              <input
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />{" "}
              Zone active
            </label>
            <label className={shared.filterField}>
              Importer un GeoJSON
              <input
                type="file"
                accept=".json,.geojson,application/json,application/geo+json"
                onChange={(e) => void importFile(e.target.files?.[0])}
              />
            </label>
            <label className={shared.filterField}>
              Contours GeoJSON
              <textarea
                rows={9}
                required
                maxLength={250000}
                value={geoJson}
                onChange={(e) => setGeoJson(e.target.value)}
              />
            </label>
            <p className={shared.mutedText}>
              Polygon ou MultiPolygon en longitude/latitude. Les intersections
              sont validées par le serveur. Désactiver conserve la zone et son
              historique.
            </p>
            <div className={shared.toolbar}>
              <button
                className={shared.primaryButton}
                disabled={saving}
                type="submit"
              >
                {saving ? "Enregistrement…" : "Enregistrer"}
              </button>
              <button
                className={shared.secondaryButton}
                disabled={saving}
                type="button"
                onClick={() => setFormOpen(false)}
              >
                Annuler
              </button>
            </div>
          </form>
        </section>
      )}
      {tab === "zones" && preview && (
        <section className={shared.section}>
          <h2>Aperçu des contours {formOpen ? "saisis" : "de cette page"}</h2>
          <p className={shared.mutedText}>
            Schéma géographique sans fond de carte. Nord en haut ; les trous
            sont préservés.
          </p>
          <svg
            viewBox="0 0 800 320"
            role="img"
            aria-label="Contours des zones"
            className={local.geometryPreview}
          >
            {preview.paths.map((path, index) => (
              <path
                key={index}
                d={path}
                fillRule="evenodd"
                fill="currentColor"
                fillOpacity={0.15}
                stroke="currentColor"
                strokeWidth={2}
              />
            ))}
          </svg>
          <small>
            Longitude {preview.bounds.west.toFixed(5)} à{" "}
            {preview.bounds.east.toFixed(5)} · Latitude{" "}
            {preview.bounds.south.toFixed(5)} à{" "}
            {preview.bounds.north.toFixed(5)}
          </small>
        </section>
      )}
      <section className={shared.section}>
        {query.isFetching && <p role="status">Chargement…</p>}
        {query.error ? (
          <p role="alert" className={shared.errorText}>
            {getApiErrorMessage(
              query.error,
              "Chargement impossible. Réessayez.",
            )}
          </p>
        ) : (
          data && (
            <>
              {data.items.length === 0 ? (
                <p className={shared.emptyState}>
                  {tab === "zones"
                    ? "Aucune zone configurée. Importez vos limites réelles ; aucune commune fictive n’est utilisée."
                    : tab === "events"
                      ? "Aucune alerte enregistrée. Cela ne prouve pas une couverture GPS continue."
                      : "Aucune attribution disponible pour le moment."}
                </p>
              ) : (
                <div className={shared.tableWrapper}>
                  <table className={shared.table}>
                    <thead>
                      <tr>
                        {(tab === "zones"
                          ? ["Zone", "Statut", "Priorité", "Version", "Action"]
                          : tab === "assignments"
                            ? ["Objet", "Départ", "Arrivée", "Calculé le"]
                            : ["Trajet", "Événement", "Observation", "Révision"]
                        ).map((title) => (
                          <th key={title}>{title}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tab === "zones" &&
                        zones.currentData?.items.map((z) => (
                          <tr key={z.id}>
                            <td>
                              <strong>{z.name}</strong>
                              <p>{z.description}</p>
                            </td>
                            <td>{z.active ? "Active" : "Inactive"}</td>
                            <td>{z.priority}</td>
                            <td>{z.version}</td>
                            <td>
                              {canWrite ? (
                                <button
                                  className={shared.secondaryButton}
                                  onClick={() => openForm(z)}
                                >
                                  Modifier
                                </button>
                              ) : (
                                "Lecture seule"
                              )}
                            </td>
                          </tr>
                        ))}
                      {tab === "assignments" &&
                        assignments.currentData?.items.map((a) => (
                          <tr key={a.id}>
                            <td>
                              {a.tripId ? "Trajet" : "Demande"}{" "}
                              {a.tripId ?? a.requestId}
                            </td>
                            <td>{a.departureZone ?? "Hors couverture"}</td>
                            <td>{a.arrivalZone ?? "Hors couverture"}</td>
                            <td>
                              {new Date(a.checkedAt).toLocaleString("fr-FR")}
                            </td>
                          </tr>
                        ))}
                      {tab === "events" &&
                        events.currentData?.items.map((e) => (
                          <tr key={e.id}>
                            <td>
                              <Link
                                className={shared.textLink}
                                href={
                                  "/trips?fiche=" + encodeURIComponent(e.tripId)
                                }
                              >
                                {e.tripId}
                              </Link>
                            </td>
                            <td>
                              {e.kind === "outside"
                                ? "Sortie de couverture confirmée"
                                : "Retour en couverture confirmé"}
                            </td>
                            <td>
                              {new Date(e.observedAt).toLocaleString("fr-FR")}
                            </td>
                            <td>{e.revision}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pager page={page} total={data.total} setPage={setPage} />
            </>
          )
        )}
      </section>
    </>
  );
}

function ZoneSettings({ status }: { status: ZoneStatus }) {
  const { data: profile } = useGetCurrentUserProfileQuery();
  const [update, { isLoading }] = useUpdateZoneSettingsMutation();
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState("");
  async function toggle() {
    if (isLoading || confirming || status.version === null) return;
    setConfirming(true);
    setFailure("");
    try {
      if (!(await confirmAction({
        title: status.enabled ? "Désactiver la surveillance" : "Activer la surveillance",
        message: status.enabled
          ? "Les nouvelles observations seront suspendues. Les zones et leur historique seront conservés."
          : "Les attributions et les alertes hors zone reprendront en arrière-plan.",
        confirmLabel: status.enabled ? "Désactiver" : "Activer",
      }))) return;
      await update({ enabled: !status.enabled, version: status.version }).unwrap();
    } catch (error) {
      setFailure(getApiErrorMessage(error, "Modification impossible. Actualisez puis réessayez."));
    } finally {
      setConfirming(false);
    }
  }
  return (
    <section className={shared.section}>
      <h2>{status.enabled ? "Surveillance activée" : "Surveillance désactivée"}</h2>
      <p className={shared.mutedText}>
        {status.enabled
          ? "Les attributions et les alertes sont actualisées en arrière-plan."
          : "Les zones restent configurables. Les attributions et alertes affichées sont historiques et ne sont plus actualisées."}
      </p>
      {isSuperAdminRole(profile?.user?.role) && (
        <button className={shared.secondaryButton}
          disabled={isLoading || confirming || status.version === null}
          onClick={() => void toggle()}>
          {status.enabled ? "Désactiver la surveillance" : "Activer la surveillance"}
        </button>
      )}
      {failure && <p role="alert" className={shared.errorText}>{failure}</p>}
    </section>
  );
}

export default function ZonesPage() {
  const status = useGetZonesStatusQuery(undefined, { pollingInterval: 15000 });
  return (
    <div className={shared.page}>
      <h1 className={local.m0FlexCenterGap10}>
        <MapPin size={28} className={local.primary} />
        Zones géographiques
      </h1>
      <p className={shared.mutedText}>
        Limites opérationnelles, attribution des trajets et alertes hors
        couverture.
      </p>
      {status.isLoading ? (
        <p role="status">Vérification du module…</p>
      ) : status.error ? (
        <section className={shared.section}>
          <p role="alert" className={shared.errorText}>
            {getApiErrorMessage(
              status.error,
              "API des zones indisponible. Vérifiez le déploiement du backend.",
            )}
          </p>
          <button
            className={shared.secondaryButton}
            onClick={() => status.refetch()}
          >
            Réessayer
          </button>
        </section>
      ) : !status.data?.ready ? (
        <section className={shared.section}>
          <h2>Géofencing non activé</h2>
          <p>
            Appliquer les migrations OperationalZones et ZoneRuntimeSettings sur le backend.
          </p>
          <button
            className={shared.secondaryButton}
            onClick={() => status.refetch()}
          >
            Vérifier à nouveau
          </button>
        </section>
      ) : (
        <>
          <ZoneSettings status={status.data} />
          <ZoneWorkspace />
        </>
      )}
    </div>
  );
}
