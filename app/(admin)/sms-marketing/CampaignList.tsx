"use client";

import { useState } from "react";
import { MessageSquarePlus } from "lucide-react";

import {
  SMS_PERMISSIONS,
  useGetSmsCampaignsQuery,
  type SmsCampaignStatus,
  type SmsServiceStatus,
} from "@/lib/features/smsMarketing/smsMarketingApi";
import { CAMPAIGN_STATUS, costLabel, describeAudience, formatKinshasa, hasPermission, progress } from "@/lib/features/smsMarketing/smsPresentation";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { StatusBadge } from "@/app/components/charts/DataCharts";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./sms.module.css";
import { Pagination } from "../stores/StorePagination";

const FILTERS: { id: SmsCampaignStatus | ""; label: string }[] = [
  { id: "", label: "Toutes" },
  { id: "draft", label: "Brouillons" },
  { id: "scheduled", label: "Planifiées" },
  { id: "sending", label: "En cours" },
  { id: "completed", label: "Terminées" },
  { id: "cancelled", label: "Annulées" },
];

export function CampaignList({ status, onOpen, onCreate }: { status: SmsServiceStatus; onOpen: (id: string) => void; onCreate: () => void }) {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<SmsCampaignStatus | "">("");
  const list = useGetSmsCampaignsQuery({ page, limit: 20, ...(filter ? { status: filter } : {}) }, { pollingInterval: 20000, skipPollingIfUnfocused: true });
  const data = list.currentData;
  const canWrite = hasPermission(status, SMS_PERMISSIONS.write);

  return (
    <section className={shared.section} aria-labelledby="campaigns-title" aria-busy={list.isFetching}>
      <div className={styles.detailHead}>
        <div>
          <h2 id="campaigns-title">Campagnes</h2>
          <p className={styles.muted}>Chaque campagne envoie un SMS personnalisé à une audience choisie, une seule fois.</p>
        </div>
        {canWrite ? (
          <button type="button" className={shared.primaryButton} onClick={onCreate}>
            <MessageSquarePlus size={16} aria-hidden="true" /> Nouvelle campagne
          </button>
        ) : null}
      </div>
      <div className={styles.chips} role="radiogroup" aria-label="Filtrer les campagnes">
        {FILTERS.map((item) => (
          <button key={item.id || "all"} type="button" role="radio" aria-checked={filter === item.id} className={styles.chip} onClick={() => { setFilter(item.id); setPage(1); }}>
            {item.label}
          </button>
        ))}
      </div>

      {list.error ? (
        <p role="alert" className={styles.alert}>
          {getApiErrorMessage(list.error, "Les campagnes n’ont pas pu être chargées.")}{" "}
          <button type="button" className={styles.linkButton} onClick={() => void list.refetch()}>Réessayer</button>
        </p>
      ) : !data ? (
        <Skeleton height={240} radius="var(--radius-md)" />
      ) : !data.items.length ? (
        <div className={styles.empty}>
          <p>{filter ? "Aucune campagne dans cette catégorie." : "Aucune campagne pour le moment."}</p>
          {canWrite && !filter ? (
            <button type="button" className={shared.secondaryButton} onClick={onCreate}>Préparer la première campagne</button>
          ) : null}
        </div>
      ) : (
        <>
          <ul className={styles.campaigns}>
            {data.items.map((campaign) => {
              const state = CAMPAIGN_STATUS[campaign.status];
              const stats = campaign.stats;
              const count = stats?.recipients ?? campaign.estimate?.recipients ?? null;
              return (
                <li key={campaign.id}>
                  <button type="button" className={styles.campaignCard} onClick={() => onOpen(campaign.id)}>
                    <span className={styles.campaignMain}>
                      <strong>{campaign.name}</strong>
                      <span className={styles.muted}>{campaign.message.length > 110 ? `${campaign.message.slice(0, 110)}…` : campaign.message}</span>
                      <span className={styles.cellSub}>{describeAudience(campaign.audience)}</span>
                    </span>
                    <span className={styles.campaignSide}>
                      <StatusBadge tone={state.tone} running={campaign.status === "sending"}>{state.label}</StatusBadge>
                      <span className={styles.cellSub}>
                        {count !== null ? `${count.toLocaleString("fr-FR")} destinataire${count > 1 ? "s" : ""}` : "Audience non calculée"}
                        {stats ? ` · ${costLabel(stats.segments, stats.credits)}` : ""}
                      </span>
                      {stats && campaign.status !== "draft" ? <span className={styles.cellSub}>{progress(stats)} % traités · {stats.failed.toLocaleString("fr-FR")} échec(s)</span> : null}
                      <span className={styles.cellSub}>
                        {campaign.status === "scheduled" ? `Départ le ${formatKinshasa(campaign.scheduledAt)}` : `Modifiée le ${formatKinshasa(campaign.updatedAt)}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <Pagination total={data.total} page={page} limit={20} onPage={setPage} unit="campagne" />
        </>
      )}
    </section>
  );
}
