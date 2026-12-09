import { baseApi } from "../api/baseApi";

export type MapCoordinate = { lat: number; lng: number };
export interface MappedTrip {
  id: string;
  status: string;
  departureLocation: string;
  arrivalLocation: string;
  departure: MapCoordinate | null;
  arrival: MapCoordinate | null;
  currentPosition: MapCoordinate | null;
  lastLocationUpdateAt: string | null;
  positionStatus: "fresh" | "stale" | "missing" | "ended";
  driverId: string;
  driverName: string;
  vehicleType: string | null;
  licensePlate: string | null;
}
export interface OngoingTripMap {
  items: MappedTrip[];
  total: number;
  located: number;
  generatedAt: string;
  maxAgeSeconds: number;
}
export interface TripMapDetail {
  trip: MappedTrip;
  recentPositions: (MapCoordinate & { recordedAt: string })[];
  generatedAt: string;
  maxAgeSeconds: number;
}
export type TripMapRoute =
  | { available: false; reason: "missing_coordinates" | "no_route" }
  | {
      available: true;
      encodedPolyline: string;
      distanceMeters: number;
      durationSeconds: number;
      copyrights: string;
      warnings: string[];
      origin: MapCoordinate;
      destination: MapCoordinate;
    };
export const tripMapApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getOngoingTripMap: builder.query<OngoingTripMap, void>({
      query: () => "/admin/trip-map/ongoing",
      providesTags: [{ type: "Rides", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    getTripMap: builder.query<TripMapDetail, string>({
      query: (id) => `/admin/trip-map/${encodeURIComponent(id)}`,
      providesTags: (_r, _e, id) => [{ type: "Rides", id }],
      keepUnusedDataFor: 0,
    }),
    getTripMapRoute: builder.query<TripMapRoute, string>({
      query: (id) => `/admin/trip-map/${encodeURIComponent(id)}/route`,
      providesTags: (_r, _e, id) => [{ type: "Rides", id }],
      keepUnusedDataFor: 60,
    }),
  }),
});
export const {
  useGetOngoingTripMapQuery,
  useGetTripMapQuery,
  useGetTripMapRouteQuery,
} = tripMapApi;
