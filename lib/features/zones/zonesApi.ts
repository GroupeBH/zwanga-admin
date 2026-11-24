import { baseApi } from "../api/baseApi";
export interface ZoneGeometry {
  type: "MultiPolygon";
  coordinates: number[][][][];
}
export interface ZoneStatus {
  enabled: boolean;
  ready: boolean;
  mode: "observe";
  version: number | null;
}
export interface Zone {
  id: string;
  name: string;
  description: string;
  active: boolean;
  priority: number;
  version: number;
  geometry: ZoneGeometry;
  updatedAt: string;
}
export interface ZoneEvent {
  id: string;
  tripId: string;
  kind: "outside" | "returned";
  observedAt: string;
  revision: number;
}
export interface ZoneAssignment {
  id: string;
  tripId: string | null;
  requestId: string | null;
  departureZone: string | null;
  arrivalZone: string | null;
  checkedAt: string;
}
export interface ZonePage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
export type SaveZone = Pick<
  Zone,
  "name" | "description" | "active" | "priority"
> & { geometry: Record<string, unknown> };
const zonesApi = baseApi
  .enhanceEndpoints({ addTagTypes: ["Zones"] })
  .injectEndpoints({
    endpoints: (b) => ({
      getZonesStatus: b.query<ZoneStatus, void>({
        query: () => "/admin/zones/status",
        providesTags: ["Zones"],
      }),
      updateZoneSettings: b.mutation<ZoneStatus, { enabled: boolean; version: number }>({
        query: (body) => ({ url: "/admin/zones/settings", method: "PUT", body }),
        invalidatesTags: ["Zones"],
      }),
      getZones: b.query<ZonePage<Zone>, number>({
        query: (page) => "/admin/zones?page=" + page + "&limit=20",
        providesTags: ["Zones"],
      }),
      getZoneEvents: b.query<ZonePage<ZoneEvent>, number>({
        query: (page) => "/admin/zones/events?page=" + page + "&limit=20",
      }),
      getZoneAssignments: b.query<ZonePage<ZoneAssignment>, number>({
        query: (page) => "/admin/zones/assignments?page=" + page + "&limit=20",
        providesTags: ["Zones"],
      }),
      saveZone: b.mutation<
        Zone,
        { body: SaveZone; id?: string; version?: number }
      >({
        query: ({ body, id, version }) => ({
          url: id ? "/admin/zones/" + encodeURIComponent(id) : "/admin/zones",
          method: id ? "PUT" : "POST",
          body: id ? { ...body, version } : body,
        }),
        invalidatesTags: ["Zones"],
      }),
    }),
  });
export const {
  useGetZonesStatusQuery,
  useUpdateZoneSettingsMutation,
  useGetZonesQuery,
  useGetZoneEventsQuery,
  useGetZoneAssignmentsQuery,
  useSaveZoneMutation,
} = zonesApi;
