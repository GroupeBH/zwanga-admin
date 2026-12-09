"use client";

import { useMemo } from "react";
import {
  useGetTripMapQuery,
  useGetTripMapRouteQuery,
} from "@/lib/features/trips/tripMapApi";
import {
  isLivePosition,
  vehicleLabel,
} from "@/lib/features/trips/tripMapModel";
import { useMapFreshness } from "@/lib/features/trips/useMapFreshness";
import GoogleTripMap, { type TripMapMarker } from "./GoogleTripMap";
import styles from "./TripMaps.module.css";
import shared from "@/app/(admin)/styles/page.module.css";

export default function TripRouteMap({ tripId }: { tripId: string }) {
  const query = useGetTripMapQuery(tripId, {
    pollingInterval: 5000,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const route = useGetTripMapRouteQuery(tripId, {
    refetchOnMountOrArgChange: true,
  });
  const { fresh, now } = useMapFreshness(
    query.fulfilledTimeStamp,
    query.isError,
  );
  const data = query.currentData,
    road = route.currentData?.available ? route.currentData : null;
  const markers = useMemo(() => {
    const result: TripMapMarker[] = [],
      trip = data?.trip;
    if (!trip) return result;
    if (trip.departure)
      result.push({
        id: "departure",
        position: trip.departure,
        endpoint: "D",
        title: `Départ : ${trip.departureLocation}`,
      });
    if (trip.arrival)
      result.push({
        id: "arrival",
        position: trip.arrival,
        endpoint: "A",
        title: `Arrivée : ${trip.arrivalLocation}`,
      });
    if (fresh && isLivePosition(trip, now, data.maxAgeSeconds))
      result.push({
        id: trip.id,
        position: trip.currentPosition!,
        vehicleType: trip.vehicleType,
        title: `${vehicleLabel(trip.vehicleType)} · ${trip.driverName}`,
      });
    return result;
  }, [data, fresh, now]);
  return (
    <section className={styles.detail} aria-labelledby="trip-map-title">
      <div className={styles.header}>
        <div>
          <h2 id="trip-map-title">Itinéraire du trajet</h2>
          <p className={shared.mutedText}>
            {road
              ? `${(road.distanceMeters / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km · environ ${Math.round(road.durationSeconds / 60)} min en voiture`
              : "Départ, arrivée et itinéraire routier Google Maps"}
          </p>
        </div>
        <a className={shared.textLink} href="/trips?vue=carte">
          Tous les trajets en cours →
        </a>
      </div>
      {query.isError && (
        <p role="alert" className={shared.errorText}>
          Les positions de ce trajet sont indisponibles.{" "}
          <button type="button" onClick={() => query.refetch()}>
            Réessayer
          </button>
        </p>
      )}
      {route.isFetching && !road && (
        <p role="status">Calcul de l’itinéraire…</p>
      )}
      {route.isError && (
        <p role="alert" className={shared.errorText}>
          L’itinéraire Google Maps n’a pas pu être chargé.{" "}
          <button type="button" onClick={() => route.refetch()}>
            Réessayer l’itinéraire
          </button>
        </p>
      )}
      {route.currentData?.available === false && (
        <p className={shared.mutedText}>
          {route.currentData.reason === "missing_coordinates"
            ? "Le départ ou l’arrivée n’a pas de coordonnées enregistrées."
            : "Aucun itinéraire routier trouvé pour ce trajet."}
        </p>
      )}
      <GoogleTripMap
        key={tripId}
        markers={query.isError ? [] : markers}
        encodedPolyline={road?.encodedPolyline}
        recentPositions={query.isError ? [] : data?.recentPositions}
        fitVersion={tripId}
        label="Google Maps : itinéraire du trajet"
      />
      <div className={styles.legend}>
        <span>
          <i className={styles.roadLine} />
          Itinéraire routier calculé
        </span>
        {Boolean(data?.recentPositions.length) && (
          <span>
            <i className={styles.gpsLine} />
            Positions GPS récentes
          </span>
        )}
        <span>D : départ · A : arrivée</span>
      </div>
      <p className={shared.mutedText}>
        L’itinéraire calculé peut différer du chemin réellement emprunté. Seules
        quelques positions GPS récentes sont conservées ; elles ne constituent
        pas l’historique complet du trajet.
      </p>
      {data?.trip.status === "ongoing" &&
        !markers.some((marker) => marker.id === tripId) && (
          <p className={shared.mutedText}>
            Position actuelle du véhicule indisponible ou trop ancienne.
          </p>
        )}
      {road?.copyrights && (
        <small className={shared.mutedText}>{road.copyrights}</small>
      )}
      {road?.warnings.map((warning) => (
        <p key={warning} className={shared.mutedText}>
          {warning}
        </p>
      ))}
    </section>
  );
}
