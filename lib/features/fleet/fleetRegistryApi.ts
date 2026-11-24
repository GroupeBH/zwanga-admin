import { baseApi } from "../api/baseApi";

/**
 * Registre des flottes partenaires (zwanga-backend `src/partners/fleet-registry.*`).
 * Un propriétaire enregistre un véhicule dans le portail partenaire ; Zwanga contrôle ses pièces
 * hors logiciel, puis le rattache au véhicule actif de même plaque dans l'application.
 * Seul le propriétaire (ownerId) de ce véhicule pourra ensuite accepter une affectation.
 */
export interface FleetReviewItem {
  id: string;
  plate: string;
  brand: string;
  model: string;
  color: string;
  seats: number;
  createdAt: string;
  organizationName: string;
}

export interface ReviewFleetVehiclePayload {
  id: string;
  appVehicleId: string;
  verificationReference: string;
}

export const fleetRegistryApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // ADMIN et SUPER_ADMIN ; 100 véhicules en attente au plus, les plus anciens d'abord.
    getFleetReviewQueue: builder.query<{ items: FleetReviewItem[] }, void>({
      query: () => "/partners/fleet-registry/review",
      providesTags: [{ type: "FleetRegistry", id: "QUEUE" }],
    }),
    reviewFleetVehicle: builder.mutation<{ id: string }, ReviewFleetVehiclePayload>({
      query: ({ id, ...body }) => ({ url: `/partners/fleet-registry/${encodeURIComponent(id)}/review`, method: "POST", body }),
      invalidatesTags: [{ type: "FleetRegistry", id: "QUEUE" }],
    }),
  }),
});

export const { useGetFleetReviewQueueQuery, useReviewFleetVehicleMutation } = fleetRegistryApi;

export { normalizePlate } from "./fleetRegistryModel";
