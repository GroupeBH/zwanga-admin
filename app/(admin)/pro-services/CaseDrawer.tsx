"use client";
import { useRef } from "react";
import { X } from "lucide-react";
import { useProCaseQuery } from "@/lib/features/proServices/proServicesApi";
import { labels, type CaseRow, type Offering } from "@/lib/features/proServices/types";
import { useDialogFocus } from "@/lib/hooks/useDialogFocus";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { CaseDetail } from "./CaseDetail";
import { statusBadge } from "./statusBadge";
import s from "./services.module.css";

/** Side panel of one dossier. The list row fills the header while the dossier loads. */
export function CaseDrawer({ id, row, catalogue, onClose }: {
  id: string;
  row?: CaseRow;
  catalogue?: Offering[];
  onClose: () => void;
}) {
  const detail = useProCaseQuery(id, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
    pollingInterval: 30000,
    skipPollingIfUnfocused: true,
  });
  const item = detail.currentData;
  const ref = useRef<HTMLElement>(null);
  useDialogFocus(true, ref, onClose);

  const head = item ?? row;
  const offering = (code: string) => catalogue?.find((service) => service.code === code);
  const documentLabel = (serviceCode: string, code: string) =>
    offering(serviceCode)?.documentOptions.find((doc) => doc.code === code)?.label ?? code;

  return (
    <div
      className={s.overlay}
      role="presentation"
      // Mouse down, not click: releasing a text selection over the backdrop must not close the form.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        ref={ref}
        className={s.drawer}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pro-case-title"
        tabIndex={-1}
      >
        <header className={s.drawerHead}>
          <div>
            <div className={s.titleLine}>
              <h2 id="pro-case-title">{head?.fullName ?? "Dossier"}</h2>
              {head && (
                <span className={statusBadge(head.status)}>
                  {(head.appointmentState || item?.quote?.intake) && head.status === 'quoted' ? 'Contrat signé' :
                    (head.appointmentState || item?.quote?.intake) && head.status === 'accepted' ? 'Contrat entériné' :
                      labels[head.status] ?? head.status}
                </span>
              )}
            </div>
            {head && (
              <p className={s.muted}>
                {offering(head.serviceCode)?.name ?? head.serviceCode} · Soumise le{" "}
                {new Date(head.createdAt).toLocaleDateString("fr-FR")}
              </p>
            )}
          </div>
          {!detail.isError && (
            <button type="button" className={s.button} disabled={detail.isFetching} onClick={() => detail.refetch()}>
              Actualiser
            </button>
          )}
          <button
            type="button"
            className={s.iconButton}
            aria-label="Fermer le dossier"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        {!item && detail.isFetching && (
          <p role="status" className={s.empty}>
            Chargement du dossier…
          </p>
        )}
        {detail.isError && (
          <div className={s.drawerBody}>
            <p role="alert" className={s.error}>
              {getApiErrorMessage(detail.error, "Dossier indisponible.")}
            </p>
            <div className={s.actions}>
              <button
                type="button"
                className={`${s.button} ${s.secondary}`}
                onClick={() => detail.refetch()}
              >
                Réessayer
              </button>
            </div>
          </div>
        )}
        {item && (
          <div style={{ display: detail.isError ? "none" : "contents" }}>
          <CaseDetail
            key={item.id}
            item={item}
            offering={offering(item.serviceCode)}
            documentLabel={documentLabel}
          />
          </div>
        )}
      </aside>
    </div>
  );
}
