"use client";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { canAccessMarketing, isMarketingManager } from "@/lib/features/auth/adminRoles";
import { useMarketingBudgetQuery } from "@/lib/features/marketing/marketingApi";
import { TargetLabel } from "../marketing/TargetFields";
import { CampaignImpact, PausedTest } from "./CampaignImpact";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Copy, Play, XCircle } from "lucide-react";

import {
  SMS_PERMISSIONS,
  useCancelSmsCampaignMutation,
  useDuplicateSmsCampaignMutation,
  useGetSmsCampaignQuery,
  useGetSmsRecipientsQuery,
  useResumeSmsCampaignMutation,
  type SmsRecipient,
  type SmsServiceStatus,
} from "@/lib/features/smsMarketing/smsMarketingApi";
import {
  CAMPAIGN_STATUS,
  costLabel,
  describeAudience,
  failureLabel,
  formatKinshasa,
  hasPermission,
  isCancellable,
  progress,
  RECIPIENT_STATUS,
} from "@/lib/features/smsMarketing/smsPresentation";
import { renderSms, withOptOut } from "@/lib/features/smsMarketing/smsText";
import { createRequestIntent } from "@/lib/features/mobileOperations/mobilePresentation";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { StatusBadge } from "@/app/components/charts/DataCharts";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./sms.module.css";
import { Pagination } from "../stores/StorePagination";

const LIVE = ["scheduled", "sending", "paused"];
const FILTERS: { id: SmsRecipient["status"] | ""; label: string }[] = [
  { id: "", label: "Tous" },
  { id: "failed", label: "Échecs" },
  { id: "delivered", label: "Reçus" },
  { id: "sent", label: "Envoyés" },
  { id: "queued", label: "En attente" },
  { id: "skipped", label: "Non envoyés" },
];

export function CampaignDetail({
  id,
  status,
  onBack,
  onOpen,
}: {
  id: string;
  status: SmsServiceStatus;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const {data:profile}=useGetCurrentUserProfileQuery();
  const manager=isMarketingManager(profile?.user.role);
  const budget=useMarketingBudgetQuery(undefined,{skip:!manager});
  const noBudget=manager && (!!budget.error||!budget.currentData?.remaining);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<SmsRecipient["status"] | "">("");
  const first = useGetSmsCampaignQuery(id);
  const live = !!first.currentData && LIVE.includes(first.currentData.status);
  const result = useGetSmsCampaignQuery(id, { pollingInterval: live ? 10000 : 0, skipPollingIfUnfocused: true });
  const campaign = result.currentData;
  const recipients = useGetSmsRecipientsQuery(
    { id, page, limit: 25, ...(filter ? { status: filter } : {}) },
    { skip: manager, pollingInterval: live ? 15000 : 0, skipPollingIfUnfocused: true, refetchOnMountOrArgChange: true },
  );
  const terminalRefresh = useRef<string | null>(null);
  const { refetch: refetchRecipients, isFetching: recipientsFetching, isUninitialized: recipientsUninitialized } = recipients;
  const campaignStatus = campaign?.status;
  useEffect(() => {
    if (manager || !campaignStatus || LIVE.includes(campaignStatus) || campaignStatus === "draft") {
      terminalRefresh.current = null;
      return;
    }
    const key = `${id}:${campaignStatus}`;
    // Attendre aussi une éventuelle requête démarrée avant la fin de campagne :
    // RTK dédupliquerait un refetch immédiat avec cette réponse encore ancienne.
    if (recipientsFetching || recipientsUninitialized || terminalRefresh.current === key) return;
    terminalRefresh.current = key;
    void refetchRecipients();
  }, [manager, id, campaignStatus, recipientsFetching, recipientsUninitialized, refetchRecipients]);
  const [cancel, cancelling] = useCancelSmsCampaignMutation();
  const [resume, resuming] = useResumeSmsCampaignMutation();
  const [duplicate, duplicating] = useDuplicateSmsCampaignMutation();
  const intent = useRef(createRequestIntent());

  if (result.isLoading) return <Skeleton height={420} radius="var(--radius-lg)" />;
  if (!campaign)
    return (
      <div role="alert" className={styles.alert}>
        {getApiErrorMessage(result.error, "Campagne introuvable.")}{" "}
        <button type="button" className={shared.secondaryButton} onClick={onBack}>Retour aux campagnes</button>
      </div>
    );

  const state = CAMPAIGN_STATUS[campaign.status];
  const stats = campaign.stats;
  const percent = progress(stats);
  const canSend = hasPermission(status, SMS_PERMISSIONS.send);
  const canWrite = hasPermission(status, SMS_PERMISSIONS.write);
  const examples = Object.fromEntries(status.placeholders.map((item) => [item.key, item.example]));

  const stop = async () => {
    const remaining = stats ? stats.queued : 0;
    const ok = await confirmAction({
      title: "Annuler cette campagne ?",
      message: `${remaining.toLocaleString("fr-FR")} SMS pas encore partis ne seront pas envoyés. Ceux déjà envoyés ne peuvent pas être rappelés.`,
      confirmLabel: "Annuler cette campagne",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await cancel({ id: campaign.id, revision: campaign.revision }).unwrap();
      notify("Campagne annulée : plus aucun SMS ne partira.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "L’annulation n’a pas été confirmée. Actualisez avant de recommencer."), "error");
    }
  };
  const restart = async () => {
    if(!await confirmAction({title:"Reprendre cette campagne ?",message:"Les SMS en attente pourront partir. Vérifiez le test reçu et le budget disponible.",confirmLabel:"Reprendre l’envoi"}))return;
    try {
      await resume({ id: campaign.id, revision: campaign.revision }).unwrap();
      notify("Envoi repris.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "L’envoi n’a pas pu reprendre."), "error");
    }
  };
  const copy = async () => {
    const key = `duplicate:${campaign.id}`;
    try {
      const created = await duplicate({ id: campaign.id, requestId: intent.current.id(key) }).unwrap();
      intent.current.complete(key);
      notify("Copie créée en brouillon.", "success");
      onOpen(created.id);
    } catch (error) {
      notify(getApiErrorMessage(error, "La copie n’a pas pu être créée."), "error");
    }
  };

  return (
    <div className={styles.editor}>
      <div className={styles.editorHead}>
        <button type="button" className={styles.linkButton} onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> Toutes les campagnes
        </button>
      </div>

      <section className={shared.section} aria-labelledby="campaign-title">
        <div className={styles.detailHead}>
          <div>
            <h2 id="campaign-title">{campaign.name}</h2>
            <p className={styles.muted}>{describeAudience(campaign.audience)}<TargetLabel target={campaign.audience}/></p>
          </div>
          <StatusBadge tone={state.tone} running={campaign.status === "sending"}>{state.label}</StatusBadge>
        </div>
        <p className={styles.muted}>{state.hint}</p>
        {campaign.status==="paused" && campaign.pauseReason && <p className={styles.warning}>{failureLabel(campaign.pauseReason)}</p>}

        {stats ? (
          <>
            <div className={styles.progress} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="SMS traités">
              <span style={{ width: `${percent}%` }} />
            </div>
            <dl className={styles.stats}>
              <div><dt>Destinataires</dt><dd>{stats.recipients.toLocaleString("fr-FR")}</dd></div>
              <div><dt>Envoyés</dt><dd>{stats.sent.toLocaleString("fr-FR")}</dd></div>
              <div><dt>Reçus</dt><dd>{stats.delivered.toLocaleString("fr-FR")}</dd></div>
              <div><dt>En attente</dt><dd>{stats.queued.toLocaleString("fr-FR")}</dd></div>
              <div><dt>Échecs</dt><dd className={stats.failed ? styles.badText : undefined}>{stats.failed.toLocaleString("fr-FR")}</dd></div>
              <div><dt>Désinscriptions</dt><dd>{stats.optOuts.toLocaleString("fr-FR")}</dd></div>
              <div><dt>Coût</dt><dd>{costLabel(stats.segments, stats.credits)}</dd></div>
            </dl>
            <p className={styles.muted}>
              « Reçus » ne compte que les accusés de réception transmis par les opérateurs : un SMS envoyé sans accusé peut
              quand même être arrivé.
            </p>
          </>
        ) : null}

        <dl className={styles.facts}>
          <div><dt>Préparée par</dt><dd>{campaign.createdBy?.name ?? "—"}</dd></div>
          <div><dt>Lancée par</dt><dd>{campaign.launchedBy?.name ?? "—"}</dd></div>
          <div><dt>{campaign.status === "scheduled" ? "Départ prévu" : "Début de l’envoi"}</dt><dd>{formatKinshasa(campaign.status === "scheduled" ? campaign.scheduledAt : campaign.startedAt)}</dd></div>
          <div><dt>{campaign.status === "cancelled" ? "Annulée le" : "Fin"}</dt><dd>{formatKinshasa(campaign.status === "cancelled" ? campaign.cancelledAt : campaign.completedAt)}</dd></div>
        </dl>

        <div className={styles.messageBox}>
          <span className={styles.muted}>Message envoyé (exemple)</span>
          <p>{renderSms(withOptOut(campaign.message, status.optOut.suffixExample), examples)}</p>
        </div>

        {campaign.failures.length ? (
          <div className={styles.failures}>
            <strong>Causes des échecs</strong>
            <ul>
              {campaign.failures.map((item) => (
                <li key={item.code}>{failureLabel(item.code)} : {item.count.toLocaleString("fr-FR")}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className={styles.sendActions}>
          {canWrite ? (
            <button type="button" className={shared.secondaryButton} disabled={duplicating.isLoading} onClick={() => void copy()}>
              <Copy size={16} aria-hidden="true" /> Dupliquer
            </button>
          ) : null}
          {canSend && campaign.status==="paused" && !(manager && campaign.pauseReason==="SMS_AUDIENCE_CHANGED") && campaign.test?.revision!==campaign.revision &&
            <PausedTest campaign={campaign} disabled={noBudget||!status.enabled||!status.configured||!status.testPhone}/>}
          {canSend && campaign.status === "paused" && !(manager && campaign.pauseReason==="SMS_AUDIENCE_CHANGED") ? (
            <button type="button" className={shared.primaryButton} disabled={resuming.isLoading || noBudget || campaign.test?.revision!==campaign.revision} onClick={() => void restart()}>
              <Play size={16} aria-hidden="true" /> Reprendre l’envoi
            </button>
          ) : null}
          {canSend && isCancellable(campaign) ? (
            <button type="button" className={shared.dangerButton} disabled={cancelling.isLoading} onClick={() => void stop()}>
              <XCircle size={16} aria-hidden="true" /> Annuler la campagne
            </button>
          ) : null}
        </div>
      </section>

      {canAccessMarketing(profile?.user.role) && campaign.startedAt && campaign.kind!=="field" && !campaign.audience.phones && campaign.audience.phoneVerifiedOnly!==false &&
        <CampaignImpact id={id} live={live}/>}
      {!manager && <section className={shared.section} aria-labelledby="recipients-title" aria-busy={recipients.isFetching}>
        <div className={styles.detailHead}>
          <h2 id="recipients-title">Destinataires</h2>
          <div className={styles.chips} role="radiogroup" aria-label="Filtrer les destinataires">
            {FILTERS.map((item) => (
              <button key={item.id || "all"} type="button" role="radio" aria-checked={filter === item.id} className={styles.chip} onClick={() => { setFilter(item.id); setPage(1); }}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {recipients.error ? (
          <p role="alert" className={styles.alert}>{getApiErrorMessage(recipients.error, "Liste indisponible pour le moment.")}</p>
        ) : !recipients.currentData ? (
          <Skeleton height={200} radius="var(--radius-md)" />
        ) : !recipients.currentData.items.length ? (
          <p className={styles.muted}>{campaign.status === "draft" || campaign.status === "scheduled" ? "La liste sera arrêtée au moment de l’envoi." : "Aucun destinataire dans cette catégorie."}</p>
        ) : (
          <>
            <div className={shared.tableWrapper}>
              <table className={shared.table}>
                <thead>
                  <tr><th>Destinataire</th><th>État</th><th>SMS</th><th>Envoyé</th><th>Reçu</th><th>Détail</th></tr>
                </thead>
                <tbody>
                  {recipients.currentData.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.name || "—"}<span className={styles.cellSub}>{item.phone}</span></td>
                      <td><StatusBadge tone={RECIPIENT_STATUS[item.status].tone}>{RECIPIENT_STATUS[item.status].label}</StatusBadge></td>
                      <td>{item.segments}</td>
                      <td>{formatKinshasa(item.sentAt)}</td>
                      <td>{formatKinshasa(item.deliveredAt)}</td>
                      <td>{item.errorCode ? failureLabel(item.errorCode) : <span className={styles.muted}>—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination total={recipients.currentData.total} page={page} limit={25} onPage={setPage} unit="destinataire" />
          </>
        )}
      </section>}
    </div>
  );
}
