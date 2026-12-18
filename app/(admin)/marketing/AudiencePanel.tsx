import { useState } from "react";
import Link from "next/link";
import { MessageSquareText, Smartphone } from "lucide-react";
import {
  campaignLink,
  numberFr as n,
  type Audience,
  type Population,
} from "@/lib/features/marketing/marketing";
import { useMarketingAudienceQuery } from "@/lib/features/marketing/marketingApi";
import { useGetStoreStatusQuery } from "@/lib/features/stores/storesApi";
import { TargetFields } from "./TargetFields";
import { QueryState } from "./Shared";
import s from "./marketing.module.css";

export function AudiencePanel() {
  const [filters, set] = useState<Audience>({});
  const q = useMarketingAudienceQuery(filters, { refetchOnMountOrArgChange: true });
  const stores = useGetStoreStatusQuery();
  const mobile =
    stores.currentData?.features?.mobileOperations &&
    stores.currentData.permissions.includes("mobile.campaigns.create") &&
    stores.currentData.permissions.includes("mobile.campaigns.read");
  const totals = q.currentData;
  return (
    <div className={s.split}>
      <section className={s.block}>
        <h2>Définir une audience</h2>
        <label>
          Profil
          <select
            value={filters.role ?? ""}
            onChange={(e) => set({ ...filters, role: (e.target.value as Population) || undefined })}
          >
            <option value="">Tous les profils</option>
            <option value="passenger">Passagers</option>
            <option value="driver">Conducteurs</option>
          </select>
        </label>
        <TargetFields value={filters} change={(patch) => set({ ...filters, ...patch })} />
        <div>
          <button type="button" onClick={() => set({})} className={s.button}>
            Effacer les critères
          </button>
        </div>
      </section>
      <section className={s.block} aria-live="polite" aria-busy={q.isFetching}>
        <h2>Comptes correspondant aux critères</h2>
        {q.error || !totals ? (
          <QueryState query={q} />
        ) : (
          <>
            <strong className={s.big}>{n(totals.accounts)}</strong>
            <p>
              {n(totals.passengers)} passagers · {n(totals.drivers)} conducteurs
            </p>
            <p className={s.muted}>
              Chaque canal vérifie ensuite les autorisations de contact. Le nombre de destinataires peut être
              inférieur à cette estimation.
            </p>
            {!totals.accounts ? (
              <p>Modifiez les critères pour élargir la sélection.</p>
            ) : (
              <div className={s.actions}>
                <Link className={s.primary} href={campaignLink("sms", filters)}>
                  <MessageSquareText size={16} />
                  Préparer un SMS
                </Link>
                {mobile && (
                  <Link className={s.button} href={campaignLink("push", filters)}>
                    <Smartphone size={16} />
                    Préparer un push
                  </Link>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
