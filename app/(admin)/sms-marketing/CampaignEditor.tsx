"use client";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { canAccessMarketing, isMarketingManager } from "@/lib/features/auth/adminRoles";
import { useMarketingBudgetQuery } from "@/lib/features/marketing/marketingApi";
import { readTarget } from "@/lib/features/marketing/marketing";
import { TargetLabel } from "../marketing/TargetFields";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarClock, CheckCircle2, Save, Send, Smartphone } from "lucide-react";

import {
  SMS_PERMISSIONS,
  useCreateSmsCampaignMutation,
  useGetSmsCampaignQuery,
  useLaunchSmsCampaignMutation,
  useTestSmsCampaignMutation,
  useUpdateSmsCampaignMutation,
  type SmsAudience,
  type SmsAudienceEstimate,
  type SmsCampaign,
  type SmsServiceStatus,
} from "@/lib/features/smsMarketing/smsMarketingApi";
import {
  costLabel,
  defaultAudience,
  describeAudience,
  formatKinshasa,
  hasPermission,
  inSendingWindow,
  isEditable,
  isTestCurrent,
  kinshasaToIso,
  sameSmsDraft,
} from "@/lib/features/smsMarketing/smsPresentation";
import { smsLength, unknownPlaceholders, withOptOut } from "@/lib/features/smsMarketing/smsText";
import { createRequestIntent } from "@/lib/features/mobileOperations/mobilePresentation";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./sms.module.css";
import { AudienceBuilder } from "./AudienceBuilder";
import { maxSegmentsOf, MessageComposer } from "./MessageComposer";

interface Draft {
  name: string;
  message: string;
  audience: SmsAudience;
}
const fromCampaign = (campaign: SmsCampaign): Draft => ({ name: campaign.name, message: campaign.message, audience: campaign.audience });

/** Ce qui empêche encore l'envoi, dit simplement : la liste s'affiche à côté du bouton. */
export function launchBlockers({
  status,
  campaign,
  dirty,
  estimate,
  draft,
}: {
  status: SmsServiceStatus;
  campaign: SmsCampaign | undefined;
  dirty: boolean;
  estimate: SmsAudienceEstimate | null;
  draft: Draft;
}) {
  const blockers: string[] = [];
  if (!status.enabled) blockers.push("Le service SMS marketing est désactivé sur le serveur.");
  else if (!status.configured) blockers.push("La connexion à Mobishastra n’est pas configurée sur le serveur.");
  if (!hasPermission(status, SMS_PERMISSIONS.send)) blockers.push("Votre compte n’a pas le droit d’envoyer des campagnes.");
  if (!draft.name.trim()) blockers.push("Donnez un nom à la campagne.");
  if (!draft.message.trim()) blockers.push("Écrivez le message.");
  const max = maxSegmentsOf(status);
  if (smsLength(withOptOut(draft.message, status.optOut.suffixExample)).segments > max) blockers.push(`Raccourcissez le message (${max} SMS au plus).`);
  if (unknownPlaceholders(draft.message, status.placeholders).length) blockers.push("Corrigez les champs personnalisés inconnus.");
  if (!campaign || dirty) blockers.push("Enregistrez vos modifications.");
  else if (!isTestCurrent(campaign)) blockers.push("Envoyez-vous un SMS de test de cette version.");
  if (!estimate) blockers.push("Attendez le calcul de l’audience.");
  else if (!estimate.recipients) blockers.push("Aucun destinataire avec ces critères.");
  else if (estimate.recipients > status.maxRecipientsPerCampaign) blockers.push("L’audience dépasse le maximum par campagne.");
  return blockers;
}

export function CampaignEditor({
  id,
  status,
  onSaved,
  onLaunched,
  onBack,
}: {
  id: string | null;
  status: SmsServiceStatus;
  onSaved: (id: string) => void;
  onLaunched: (id: string) => void;
  onBack: () => void;
}) {
  const loaded = useGetSmsCampaignQuery(id ?? "", { skip: !id });
  const campaign = id ? loaded.currentData : undefined;
  const {data:profile}=useGetCurrentUserProfileQuery();
  const manager=isMarketingManager(profile?.user.role);
  const budget=useMarketingBudgetQuery(undefined,{skip:!manager});
  const remaining=budget.error?0:budget.currentData?.remaining??0;
  const [draft, setDraft] = useState<Draft>(()=>{
    const audience=defaultAudience();
    if(!id && canAccessMarketing(profile?.user.role) && typeof window!=="undefined"){
      const target=readTarget(window.location.search);
      if(target) {
        audience.roles=target.role?[target.role]:[];
        audience.segment=target.segment;
        audience.zoneId=target.zoneId;
      }
    }
    return { name:"",message:"",audience };
  });
  const [estimate, setEstimate] = useState<SmsAudienceEstimate | null>(null);
  const [when, setWhen] = useState<"now" | "later">("now");
  const [scheduledLocal, setScheduledLocal] = useState("");
  const [create, creating] = useCreateSmsCampaignMutation();
  const [update, updating] = useUpdateSmsCampaignMutation();
  const [test, testing] = useTestSmsCampaignMutation();
  const [launch, launching] = useLaunchSmsCampaignMutation();
  const intent = useRef(createRequestIntent());
  const hydratedFor = useRef<string | null>(null);

  // Le brouillon reprend la campagne une seule fois : un rafraîchissement ne doit pas écraser la saisie.
  useEffect(() => {
    if (campaign && hydratedFor.current !== campaign.id) {
      hydratedFor.current = campaign.id;
      setDraft(fromCampaign(campaign));
    }
  }, [campaign]);

  const canWrite = hasPermission(status, SMS_PERMISSIONS.write);
  const editable = canWrite && (!campaign || isEditable(campaign));
  const dirty = !campaign || !sameSmsDraft(draft, fromCampaign(campaign));
  const busy = creating.isLoading || updating.isLoading || testing.isLoading || launching.isLoading;
  const scheduledIso = when === "later" ? kinshasaToIso(scheduledLocal) : null;
  const scheduleProblem =
    when === "later" && !scheduledIso
      ? "Choisissez la date et l’heure d’envoi."
      : scheduledIso && Date.parse(scheduledIso) < Date.now() + 5 * 60000
        ? "Choisissez une heure au moins 5 minutes plus tard."
        : null;
  const outsideWindow = !inSendingWindow(scheduledIso ?? new Date().toISOString(), status.sendingWindow);
  const blockers = launchBlockers({ status, campaign, dirty, estimate, draft });
  if (scheduleProblem) blockers.push(scheduleProblem);
  if (manager && (!remaining || (estimate?.credits??0)>remaining))
    blockers.push("Le budget marketing restant ne permet pas cet envoi.");

  if (id && loaded.isLoading) return <Skeleton height={420} radius="var(--radius-lg)" />;
  if (id && loaded.error)
    return (
      <div role="alert" className={styles.alert}>
        {getApiErrorMessage(loaded.error, "Campagne introuvable.")}{" "}
        <button type="button" className={shared.secondaryButton} onClick={onBack}>Retour aux campagnes</button>
      </div>
    );

  /** Enregistre et renvoie la campagne à jour, ou null si l'enregistrement a échoué. */
  const save = async (): Promise<SmsCampaign | null> => {
    const submitted = draft;
    // Reprendre les normalisations serveur (nom, audience), sans écraser une saisie plus récente.
    const acceptSaved = (saved: SmsCampaign) => {
      setDraft((current) => sameSmsDraft(current, submitted) ? fromCampaign(saved) : current);
      return saved;
    };
    try {
      if (!campaign) {
        const created = await create({ ...draft, requestId: intent.current.id("create") }).unwrap();
        intent.current.complete("create");
        hydratedFor.current = created.id;
        acceptSaved(created);
        onSaved(created.id);
        return created;
      }
      if (!dirty) return campaign;
      return acceptSaved(await update({ id: campaign.id, revision: campaign.revision, ...draft }).unwrap());
    } catch (error) {
      notify(getApiErrorMessage(error, "Le brouillon n’a pas pu être enregistré."), "error");
      return null;
    }
  };

  const sendTest = async () => {
    const saved = await save();
    if (!saved) return;
    const key = `test:${saved.id}:${saved.revision}`;
    try {
      await test({ id: saved.id, revision: saved.revision, requestId: intent.current.id(key) }).unwrap();
      intent.current.complete(key);
      notify(`SMS de test envoyé au ${status.testPhone}. Vérifiez-le sur votre téléphone avant d’envoyer la campagne.`, "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Le SMS de test n’a pas pu être confirmé. Attendez une minute avant de réessayer."), "error");
    }
  };

  const send = async () => {
    if (!campaign || !estimate || blockers.length) return;
    const confirmed = await confirmAction({
      title: when === "later" ? "Planifier cette campagne ?" : "Envoyer cette campagne maintenant ?",
      message: (
        <>
          <strong>{estimate.recipients.toLocaleString("fr-FR")} personnes</strong> recevront « {draft.name} », soit{" "}
          {costLabel(estimate.segments, estimate.credits)}
          {status.credits.balance !== null ? ` sur un crédit de ${status.credits.balance.toLocaleString("fr-FR")}` : ""}.{" "}
          {when === "later" ? `Départ le ${formatKinshasa(scheduledIso)}.` : ""}
          {outsideWindow ? ` Hors de la plage ${status.sendingWindow.start}–${status.sendingWindow.end}, les SMS attendront son ouverture.` : ""} Un SMS envoyé
          ne peut pas être rappelé.
        </>
      ),
      confirmLabel: when === "later" ? "Planifier" : `Envoyer à ${estimate.recipients.toLocaleString("fr-FR")} personnes`,
      tone: "danger",
    });
    if (!confirmed) return;
    const key = `launch:${campaign.id}:${campaign.revision}`;
    try {
      const launched = await launch({
        id: campaign.id,
        revision: campaign.revision,
        requestId: intent.current.id(key),
        scheduledAt: scheduledIso,
        expectedRecipients: estimate.recipients,
      }).unwrap();
      intent.current.complete(key);
      notify(when === "later" ? "Campagne planifiée." : "Envoi lancé. Vous pouvez suivre sa progression.", "success");
      onLaunched(launched.id);
    } catch (error) {
      notify(getApiErrorMessage(error, "L’envoi n’a pas été confirmé. Ouvrez la campagne avant de recommencer."), "error");
    }
  };

  const length = smsLength(withOptOut(draft.message, status.optOut.suffixExample));

  return (
    <div className={styles.editor}>
      <div className={styles.editorHead}>
        <button type="button" className={styles.linkButton} onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> Toutes les campagnes
        </button>
        {campaign && !isEditable(campaign) ? (
          <p className={styles.info}>Cette campagne est partie : elle n’est plus modifiable. Dupliquez-la pour en préparer une nouvelle version.</p>
        ) : null}
      </div>

      <section className={shared.section} aria-labelledby="step-message">
        <h2 id="step-message"><span className={styles.step}>1</span> Le message</h2>
        <label className={shared.filterField}>
          <span className={shared.filterLabel}>Nom de la campagne (visible seulement par l’équipe)</span>
          <input type="text" maxLength={80} value={draft.name} disabled={!editable} placeholder="Promo week-end novembre" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <MessageComposer value={draft.message} onChange={(message) => setDraft({ ...draft, message })} status={status} disabled={!editable} />
      </section>

      <section className={shared.section} aria-labelledby="step-audience">
        <h2 id="step-audience"><span className={styles.step}>2</span> Les destinataires</h2>
        <AudienceBuilder
          audience={draft.audience}
          onChange={(audience) => setDraft({ ...draft, audience })}
          message={draft.message}
          frequencyCapDays={status.frequencyCapDays}
          maxRecipients={status.maxRecipientsPerCampaign}
          disabled={!editable}
          onEstimate={setEstimate}
        />
      </section>

      {editable ? (
        <section className={shared.section} aria-labelledby="step-send">
          <h2 id="step-send"><span className={styles.step}>3</span> Tester puis envoyer</h2>

          <div className={styles.testRow}>
            <Smartphone size={20} aria-hidden="true" />
            <div>
              <strong>SMS de test</strong>
              <p className={styles.muted}>
                {status.testPhone
                  ? `Le message part d’abord sur votre numéro (${status.testPhone}), avec votre prénom, pour vérifier le texte et le lien de désinscription.`
                  : "Votre compte n’a pas de numéro de téléphone : ajoutez-en un à votre profil pour recevoir le test."}
              </p>
              {campaign && isTestCurrent(campaign) ? (
                <p className={styles.okText}>
                  <CheckCircle2 size={14} aria-hidden="true" /> Test envoyé le {formatKinshasa(campaign.test?.sentAt)} pour cette version.
                </p>
              ) : campaign?.test ? (
                <p className={styles.muted}>Le dernier test portait sur une version précédente : refaites-le.</p>
              ) : null}
            </div>
            <button type="button" className={shared.secondaryButton} disabled={busy || (manager && !remaining) || !status.testPhone || !status.enabled || !status.configured || !draft.message.trim() || !draft.name.trim()} onClick={() => void sendTest()}>
              {testing.isLoading ? "Envoi du test…" : "M’envoyer un test"}
            </button>
          </div>

          <fieldset className={styles.fieldset}>
            <legend>Quand ?</legend>
            <div className={styles.chips} role="radiogroup" aria-label="Moment de l’envoi">
              <button type="button" role="radio" aria-checked={when === "now"} className={styles.chip} onClick={() => setWhen("now")}>
                <Send size={14} aria-hidden="true" /> Dès maintenant
              </button>
              <button type="button" role="radio" aria-checked={when === "later"} className={styles.chip} onClick={() => setWhen("later")}>
                <CalendarClock size={14} aria-hidden="true" /> À une date précise
              </button>
            </div>
            {when === "later" ? (
              <label className={shared.filterField}>
                <span className={shared.filterLabel}>Date et heure (heure de Kinshasa)</span>
                <input type="datetime-local" value={scheduledLocal} onChange={(event) => setScheduledLocal(event.target.value)} />
              </label>
            ) : null}
            <p className={styles.muted}>
              Les SMS partent entre {status.sendingWindow.start} et {status.sendingWindow.end}, heure de Kinshasa, par petits lots.
              {outsideWindow && !scheduleProblem ? " L’heure choisie est en dehors : l’envoi commencera à l’ouverture suivante." : ""}
            </p>
          </fieldset>

          <div className={styles.sendBar}>
            <div>
              <p className={styles.estimateTitle}>
                {estimate ? `${estimate.recipients.toLocaleString("fr-FR")} destinataires · ${costLabel(estimate.segments, estimate.credits)}` : "Audience en cours de calcul"}
              </p>
              <p className={styles.muted}>
                {describeAudience(draft.audience)}<TargetLabel target={draft.audience}/> · {length.segments} SMS par personne
              </p>
              {blockers.length ? (
                <ul className={styles.blockers} aria-label="Avant de pouvoir envoyer">
                  {blockers.map((item) => <li key={item}>{item}</li>)}
                </ul>
              ) : null}
            </div>
            <div className={styles.sendActions}>
              <button type="button" className={shared.secondaryButton} disabled={busy || !dirty || !draft.name.trim()} onClick={() => void save().then((saved) => saved && notify("Brouillon enregistré.", "success"))}>
                <Save size={16} aria-hidden="true" />
                {creating.isLoading || updating.isLoading ? "Enregistrement…" : "Enregistrer le brouillon"}
              </button>
              <button type="button" className={shared.primaryButton} disabled={busy || blockers.length > 0} onClick={() => void send()}>
                <Send size={16} aria-hidden="true" />
                {launching.isLoading ? "Lancement…" : when === "later" ? "Planifier l’envoi" : estimate ? `Envoyer à ${estimate.recipients.toLocaleString("fr-FR")} personnes` : "Envoyer"}
              </button>
            </div>
          </div>
        </section>
      ) : !canWrite ? (
        <p className={styles.info}>Votre compte peut consulter les campagnes, mais pas les préparer ni les envoyer.</p>
      ) : null}
    </div>
  );
}
