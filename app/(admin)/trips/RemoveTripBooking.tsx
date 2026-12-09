"use client";

import { useRef } from "react";
import { useCancelBookingMutation } from "@/lib/features/bookings/bookingsApi";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import shared from "../styles/page.module.css";

export default function RemoveTripBooking({ bookingId, passengerName, canCancel }: {
  bookingId: string; passengerName: string; canCancel: boolean;
}) {
  const [cancelBooking, { isLoading }] = useCancelBookingMutation();
  const busy = useRef(false);
  const remove = async () => {
    if (busy.current || !canCancel) return;
    busy.current = true;
    try {
      const confirmed = await confirmAction({
        title: "Retirer cette réservation du trajet ?",
        message: `${passengerName}. La réservation sera annulée et conservée dans l’historique. Le conducteur et le passager seront notifiés. Aucun remboursement externe immédiat n’est garanti par cette action.`,
        confirmLabel: "Retirer la réservation", cancelLabel: "Garder", tone: "danger",
      });
      if (!confirmed) return;
      await cancelBooking(bookingId).unwrap();
      notify("Réservation retirée. Les notifications des deux parties sont prises en charge.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Impossible de retirer cette réservation. Vérifiez son état avant de réessayer."), "error");
    } finally {
      busy.current = false;
    }
  };
  if (!canCancel) return <small>Retrait indisponible</small>;
  return <button type="button" className={shared.dangerButton}
    aria-label={`Retirer la réservation de ${passengerName}`} disabled={isLoading}
    onClick={() => void remove()}>{isLoading ? "Retrait…" : "Retirer"}</button>;
}
