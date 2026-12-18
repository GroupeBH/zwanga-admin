"use client";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { isMarketingManager } from "@/lib/features/auth/adminRoles";
import { useMarketingBudgetQuery } from "@/lib/features/marketing/marketingApi";
import { clearCampaignTarget, numberFr, readTarget } from "@/lib/features/marketing/marketing";

import { MessageSquareText } from "lucide-react";

import {
  useGetSmsCampaignQuery,
  useGetSmsStatusQuery,
  type SmsServiceStatus,
} from "@/lib/features/smsMarketing/smsMarketingApi";
import { getApiErrorMessage, getApiErrorStatus, isMissingRouteError } from "@/lib/utils/apiErrors";
import { useUrlState } from "@/lib/utils/useUrlState";
import { SkeletonCards } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./sms.module.css";
import { CampaignDetail } from "./CampaignDetail";
import { CampaignEditor } from "./CampaignEditor";
import { CampaignList } from "./CampaignList";
import { OptOuts } from "./OptOuts";
import { SmsService } from "./SmsService";

const TABS = [
  { id: "campagnes", label: "Campagnes" },
  { id: "desinscriptions", label: "Désinscriptions" },
  { id: "service", label: "Service et règles" },
] as const;
export const NEW_CAMPAIGN = "nouvelle";

/**
 * Un brouillon s'ouvre dans l'éditeur ; une campagne partie, dans son suivi.
 * L'éditeur reste le même composant quand une nouvelle campagne reçoit son
 * identifiant à la première sauvegarde : la saisie et l'estimation sont gardées.
 */
function CampaignView({ id, status, open, back }: { id: string; status: SmsServiceStatus; open: (id: string) => void; back: () => void }) {
  const isNew = id === NEW_CAMPAIGN;
  const campaign = useGetSmsCampaignQuery(id, { skip: isNew });
  const sent = !isNew && !!campaign.currentData && campaign.currentData.status !== "draft";
  if (isNew && typeof window!=="undefined" && !readTarget(window.location.search))
    return <div role="alert" className={styles.alert}>Critères d’audience invalides. <button type="button" onClick={back}>Retour aux campagnes</button></div>;
  if (sent) return <CampaignDetail id={id} status={status} onBack={back} onOpen={open} />;
  return <CampaignEditor id={isNew ? null : id} status={status} onSaved={open} onLaunched={open} onBack={back} />;
}

export default function SmsMarketingWorkspace() {
  const {data:profile}=useGetCurrentUserProfileQuery();
  const manager=isMarketingManager(profile?.user.role);
  const tabs=TABS.filter(item=>!manager||item.id!=="desinscriptions");
  const budget=useMarketingBudgetQuery(undefined,{skip:!manager,refetchOnMountOrArgChange:true,pollingInterval:60000,skipPollingIfUnfocused:true});
  const status = useGetSmsStatusQuery(undefined, { refetchOnMountOrArgChange: true });
  const [rawTab, setTab] = useUrlState<string>("vue", "campagnes");
  const [campaignId, setCampaignId] = useUrlState<string>("campagne", "");
  const tab = tabs.some((item) => item.id === rawTab) ? rawTab : "campagnes";
  const data = status.currentData;

  const open = (id: string) => {
    clearCampaignTarget();
    setTab("campagnes");
    setCampaignId(id);
  };
  const back = () => {
    clearCampaignTarget();
    setCampaignId("");
  };

  const header = (
    <header className={styles.header}>
      <div>
        <h1>SMS marketing</h1>
        <p className={shared.mutedText}>
          Envoyez des messages personnalisés aux passagers et conducteurs : promotions, relances, annonces. Chaque SMS contient
          un lien de désinscription, et les personnes désinscrites ne reçoivent plus rien.
        </p>
      </div>
    </header>
  );

  if (status.isLoading)
    return (
      <div className={shared.page} aria-busy="true">
        {header}
        <SkeletonCards count={3} />
      </div>
    );
  if (!data) {
    const missing = isMissingRouteError(status.error);
    const forbidden = getApiErrorStatus(status.error) === 403;
    return (
      <div className={shared.page}>
        {header}
        <section className={shared.section}>
          <MessageSquareText size={24} aria-hidden="true" />
          <h2>{missing ? "Fonction pas encore disponible" : forbidden ? "Accès réservé" : "Service indisponible"}</h2>
          <p className={shared.mutedText}>
            {missing
              ? "Le serveur Zwanga ne propose pas encore les campagnes SMS : la mise à jour du backend doit d’abord être déployée."
              : forbidden
                ? "Les campagnes SMS sont réservées aux membres de l’équipe habilités au marketing."
                : getApiErrorMessage(status.error, "L’état du service SMS n’a pas pu être lu.")}
          </p>
          {!missing && !forbidden ? (
            <button type="button" className={shared.secondaryButton} onClick={() => void status.refetch()}>Réessayer</button>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div className={shared.page}>
      {header}

      {manager && <div className={styles.warning}>
        {budget.currentData && !budget.error ? <span>Budget partagé · <strong>{numberFr(budget.currentData.remaining)} crédits restants</strong> sur {numberFr(budget.currentData.dailyCredits)} aujourd’hui, tests compris.</span>
          : <span>{budget.error?"Budget indisponible.":"Consultation du budget…"}</span>}
        {" "}<button className={styles.linkButton} type="button" disabled={budget.isFetching} onClick={()=>void budget.refetch()}>Actualiser</button>
      </div>}
      {!data.enabled || !data.configured ? (
        <p role="status" className={styles.warning}>
          {!data.enabled
            ? "Le service SMS marketing est désactivé sur le serveur : vous pouvez préparer des brouillons, mais rien ne peut partir."
            : "La connexion à Mobishastra n’est pas configurée sur le serveur : les tests et les envois sont impossibles pour le moment."}
        </p>
      ) : null}

      {campaignId ? null : (
        <div className={styles.tabs} role="tablist" aria-label="SMS marketing">
          {tabs.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      )}

      {campaignId ? (
        <CampaignView id={campaignId} status={data} open={open} back={back} />
      ) : tab === "desinscriptions" ? (
        <OptOuts status={data} />
      ) : tab === "service" ? (
        <SmsService status={data} />
      ) : (
        <CampaignList status={data} onOpen={open} onCreate={() => open(NEW_CAMPAIGN)} />
      )}
    </div>
  );
}
