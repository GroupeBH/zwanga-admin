"use client";

import { useMemo, useState } from "react";
import { useGetOngoingTripMapQuery } from "@/lib/features/trips/tripMapApi";
import {
  isLivePosition,
  VEHICLE_TYPES,
  vehicleLabel,
  vehicleSvg,
} from "@/lib/features/trips/tripMapModel";
import { useMapFreshness } from "@/lib/features/trips/useMapFreshness";
import GoogleTripMap from "./GoogleTripMap";
import styles from "./TripMaps.module.css";
import shared from "@/app/(admin)/styles/page.module.css";

export const OngoingTripsMap = () => {
  const [selectedId, setSelectedId] = useState<string | null>(null),
    [type, setType] = useState("all");
  const {
    currentData: data,
    isFetching,
    isError,
    fulfilledTimeStamp,
    refetch,
  } = useGetOngoingTripMapQuery(undefined, {
    pollingInterval: 5000,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
    refetchOnMountOrArgChange: true,
  });
  const { now, fresh, online } = useMapFreshness(fulfilledTimeStamp, isError);
  const items = useMemo(
    () =>
      (data?.items ?? []).filter(
        (trip) =>
          type === "all" ||
          (type === "other"
            ? !VEHICLE_TYPES.some((item) => item.value === trip.vehicleType)
            : trip.vehicleType === type),
      ),
    [data, type],
  );
  const markers = useMemo(
    () =>
      items
        .filter(
          (trip) =>
            fresh && isLivePosition(trip, now, data?.maxAgeSeconds ?? 90),
        )
        .map((trip) => ({
          id: trip.id,
          position: trip.currentPosition!,
          title: `${vehicleLabel(trip.vehicleType)} · ${trip.driverName} · ${trip.departureLocation} → ${trip.arrivalLocation}`,
          vehicleType: trip.vehicleType,
          selected: trip.id === selectedId,
        })),
    [items, fresh, now, data?.maxAgeSeconds, selectedId],
  );
  const locatedIds = new Set(markers.map((marker) => marker.id));
  return (
    <div className={shared.page}>
      <a href="/trips" className={shared.textLink}>
        ← Liste des trajets
      </a>
      <header className={styles.header}>
        <div>
          <h1>Trajets en cours</h1>
          <p className={shared.mutedText}>
            {data
              ? `${data.total} trajet(s) en cours · ${markers.length} position(s) récente(s) affichée(s)`
              : "Chargement des trajets…"}
          </p>
        </div>
        <button
          type="button"
          className={shared.secondaryButton}
          disabled={isFetching}
          onClick={() => refetch()}
        >
          Actualiser
        </button>
      </header>
      <div className={styles.toolbar}>
        <label>
          Type de véhicule{" "}
          <select
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              setSelectedId(null);
            }}
          >
            <option value="all">Tous les véhicules</option>
            {VEHICLE_TYPES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
            <option value="other">Autres / non renseignés</option>
          </select>
        </label>
        <p className={shared.mutedText}>Actualisation toutes les 5 secondes</p>
      </div>
      {!online ? (
        <p role="alert" className={shared.errorText}>
          Hors connexion : positions masquées jusqu’à la reconnexion.
        </p>
      ) : isError ? (
        <p role="alert" className={shared.errorText}>
          Impossible d’actualiser les trajets. Les positions sont masquées ;
          réessayez.
        </p>
      ) : data && !fresh ? (
        <p role="status" className={shared.mutedText}>
          Actualisation en attente : positions temporairement masquées.
        </p>
      ) : null}
      <div className={styles.workspace}>
        <GoogleTripMap
          markers={markers}
          selectedId={selectedId}
          onSelect={setSelectedId}
          fitVersion={type}
          label="Google Maps : positions des véhicules en trajet"
        />
        <aside className={styles.inspector} aria-label="Trajets sur la carte">
          {!data && isFetching && <p role="status">Chargement…</p>}
          {data && items.length === 0 && (
            <p>
              {data.total === 0
                ? "Aucun trajet en cours pour le moment."
                : "Aucun trajet pour ce type de véhicule."}
            </p>
          )}
          <ul>
            {items.map((trip) => {
              const located = locatedIds.has(trip.id);
              return (
                <li
                  key={trip.id}
                  className={selectedId === trip.id ? styles.selectedTrip : ""}
                >
                  <button
                    type="button"
                    aria-pressed={selectedId === trip.id}
                    onClick={() => setSelectedId(trip.id)}
                    className={styles.tripButton}
                  >
                    <span
                      className={styles.vehicleGlyph}
                      dangerouslySetInnerHTML={{
                        __html: vehicleSvg(trip.vehicleType),
                      }}
                    />
                    <span>
                      <strong>
                        {trip.departureLocation} → {trip.arrivalLocation}
                      </strong>
                      <span>{trip.driverName}</span>
                      <small>
                        {vehicleLabel(trip.vehicleType)}
                        {trip.licensePlate ? ` · ${trip.licensePlate}` : ""}
                      </small>
                    </span>
                  </button>
                  <p className={located ? styles.fresh : styles.unlocated}>
                    {located
                      ? "Position GPS récente"
                      : trip.positionStatus === "missing"
                        ? "Position GPS indisponible"
                        : "Position GPS non actualisée"}
                    {trip.lastLocationUpdateAt && (
                      <>
                        {" "}
                        ·{" "}
                        {new Date(trip.lastLocationUpdateAt).toLocaleTimeString(
                          "fr-FR",
                          {
                            timeZone: "Africa/Kinshasa",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          },
                        )}
                      </>
                    )}
                  </p>
                  <a
                    href={`/trips?fiche=${encodeURIComponent(trip.id)}`}
                    className={shared.textLink}
                  >
                    Voir le trajet et son itinéraire →
                  </a>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
      <div className={styles.legend}>
        {VEHICLE_TYPES.map((item) => (
          <span key={item.value}>
            <span
              aria-hidden
              dangerouslySetInnerHTML={{ __html: vehicleSvg(item.value) }}
            />
            {item.label}
          </span>
        ))}
      </div>
      <p className={shared.mutedText}>
        Les positions de plus de {data?.maxAgeSeconds ?? 90} secondes sont
        retirées de la carte. Les trajets concernés restent consultables dans la
        liste à droite.
      </p>
    </div>
  );
};
