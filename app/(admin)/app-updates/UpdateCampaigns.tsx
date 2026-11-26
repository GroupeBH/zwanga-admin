"use client";

import { useRef, useState, type FormEvent } from "react";
import { BellRing, RefreshCw, Send, Square } from "lucide-react";

import {
  useCreateUpdateCampaignMutation,
  useGetUpdateCampaignsQuery,
  usePreviewUpdateCampaignQuery,
  useWithdrawUpdateCampaignMutation,
  type AppRelease,
} from "@/lib/features/appUpdates/appUpdatesApi";
import { updateDeliveryMessage } from "@/lib/features/appUpdates/delivery";
import { campaignState, releaseName } from "@/lib/features/appUpdates/releaseState";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";

import shared from "../styles/page.module.css";
import styles from "./page.module.css";
import { updateCampaignIntent } from "./updateCampaignIntent";

const count = (value: string | number | undefined) => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number.toLocaleString("fr-FR") : "—";
};
const formatDate = (value?: string) =>
  value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "";

export function UpdateCampaigns({ releases }: { releases: AppRelease[] }) {
  const active = releases.filter((item) => item.available);
  const [chosen, setChosen] = useState("");
  const releaseId = active.some((item) => item.id === chosen) ? chosen : active[0]?.id ?? "";
  const [title, setTitle] = useState("Une mise à jour de Zwanga est disponible");
  const [body, setBody] = useState("");
  const [failure, setFailure] = useState("");
  const lock = useRef(false);
  const preview = usePreviewUpdateCampaignQuery(releaseId, { skip: !releaseId, refetchOnMountOrArgChange: true });
  const campaigns = useGetUpdateCampaignsQuery(undefined, { pollingInterval: 15_000, skipPollingIfUnfocused: true, refetchOnFocus: true });
  const [create, creating] = useCreateUpdateCampaignMutation();
  const [withdraw, withdrawing] = useWithdrawUpdateCampaignMutation();
  const busy = creating.isLoading || withdrawing.isLoading;
  const audience = preview.currentData?.eligibleInstallations;
  const release = active.find((item) => item.id === releaseId);
  const valid = title.trim().length >= 3 && body.trim().length >= 3;
  const canSend = !!release && valid && !busy && !preview.isFetching && !preview.error && !!audience;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSend || lock.current || !release) return;
    const confirmed = await confirmAction({
      title: `Envoyer ce message à ${count(audience)} appareil${audience === 1 ? "" : "s"} ?`,
      message: `« ${title.trim()} » sera envoyé aux appareils qui ont une version plus ancienne que ${releaseName(release)}. Un envoi ne peut pas être annulé une fois les notifications livrées.`,
      confirmLabel: "Envoyer",
    });
    if (!confirmed) return;
    lock.current = true;
    setFailure("");
    const input = { releaseId, title: title.trim(), body: body.trim() };
    try {
      const id = updateCampaignIntent(JSON.stringify(input), sessionStorage, () => crypto.randomUUID());
      const result = await create({ ...input, id }).unwrap();
      notify(`Message enregistré. ${updateDeliveryMessage(result.dispatch)}`, "success");
      setBody("");
    } catch (error) {
      setFailure(getApiErrorMessage(error, "Envoi non confirmé. Réessayez : le même message ne sera pas créé deux fois."));
    } finally {
      lock.current = false;
    }
  };
  const stop = async (id: string, name: string) => {
    if (lock.current) return;
    const confirmed = await confirmAction({
      title: `Arrêter l’envoi « ${name} » ?`,
      message: "Les appareils pas encore servis ne recevront pas ce message. Les notifications déjà livrées ne peuvent pas être rappelées.",
      confirmLabel: "Arrêter l’envoi",
      tone: "danger",
    });
    if (!confirmed) return;
    lock.current = true;
    try {
      await withdraw(id).unwrap();
      notify("Envoi arrêté.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Impossible d’arrêter cet envoi."), "error");
    } finally {
      lock.current = false;
    }
  };

  const items = campaigns.data ?? [];
  return (
    <section className={styles.block} aria-labelledby="manual-update-title">
      <div>
        <h2 id="manual-update-title">Envoyer un rappel</h2>
        <p className={shared.mutedText}>
          Pour relancer ceux qui n’ont pas encore mis à jour, y compris les personnes qui utilisent l’app sans compte.
          Seuls les appareils qui ont une version plus ancienne et qui acceptent les annonces sont visés.
        </p>
      </div>

      {!active.length ? (
        <p className={shared.emptyState}>Annoncez d’abord une version : le rappel vise les appareils qui ne l’ont pas encore installée.</p>
      ) : (
        <form onSubmit={submit} className={styles.form}>
          <fieldset className={styles.fields} disabled={busy}>
            <div className={styles.grid}>
              <label>
                <span>Version à installer</span>
                <select value={releaseId} onChange={(event) => { setChosen(event.target.value); setFailure(""); }}>
                  {active.map((item) => <option key={item.id} value={item.id}>{releaseName(item)}</option>)}
                </select>
              </label>
              <div className={styles.audience} aria-live="polite">
                <span>Destinataires</span>
                <strong>{preview.error ? "—" : preview.isFetching && audience === undefined ? "…" : count(audience)}</strong>
                <small>
                  {preview.error
                    ? "Comptage indisponible."
                    : audience === 0
                      ? "Aucun appareil à prévenir : tous sont à jour ou n’acceptent pas les annonces."
                      : "appareils avec une version plus ancienne"}
                </small>
                <button type="button" className={styles.linkButton} disabled={preview.isFetching} onClick={() => void preview.refetch()}>
                  <RefreshCw size={12} aria-hidden="true" />
                  Recompter
                </button>
              </div>
            </div>
            <label>
              <span>Titre de la notification <em aria-hidden="true">*</em></span>
              <input minLength={3} maxLength={90} value={title} onChange={(event) => { setTitle(event.target.value); setFailure(""); }} />
              <small className={styles.counter}>{title.length} / 90</small>
            </label>
            <label>
              <span>Message <em aria-hidden="true">*</em></span>
              <textarea minLength={3} maxLength={300} rows={3} value={body} placeholder="Ex. : Installez la nouvelle version pour continuer à réserver vos trajets sans souci."
                onChange={(event) => { setBody(event.target.value); setFailure(""); }} />
              <small className={styles.counter}>{body.length} / 300</small>
            </label>

            <div className={styles.preview} aria-label="Aperçu de la notification">
              <span className={styles.previewLabel}>Aperçu sur le téléphone</span>
              <div className={styles.push}>
                <BellRing size={16} aria-hidden="true" />
                <div>
                  <strong>{title.trim() || "Titre de la notification"}</strong>
                  <p>{body.trim() || "Votre message apparaîtra ici."}</p>
                </div>
              </div>
            </div>

            {failure ? <p role="alert" className={styles.alert}>{failure}</p> : null}
            <button type="submit" className={shared.primaryButton} disabled={!canSend}>
              <Send size={16} aria-hidden="true" />
              {creating.isLoading ? "Envoi…" : audience ? `Envoyer à ${count(audience)} appareil${audience === 1 ? "" : "s"}` : "Envoyer le rappel"}
            </button>
          </fieldset>
        </form>
      )}

      <div className={shared.sectionHeader}>
        <h3>Rappels envoyés</h3>
        <button className={shared.secondaryButton} type="button" disabled={campaigns.isFetching} onClick={() => void campaigns.refetch()}>
          <RefreshCw size={14} aria-hidden="true" />
          {campaigns.isFetching ? "Actualisation…" : "Actualiser"}
        </button>
      </div>
      {campaigns.error ? (
        <p role="alert" className={styles.alert}>{getApiErrorMessage(campaigns.error, "Impossible de lire les rappels envoyés.")}</p>
      ) : !items.length ? (
        <p className={shared.emptyState}>{campaigns.isFetching ? "Chargement…" : "Aucun rappel envoyé pour le moment."}</p>
      ) : (
        <ul className={styles.campaigns}>
          {items.map((campaign) => {
            const target = releases.find((item) => item.id === campaign.releaseId);
            const state = campaignState(campaign, releases);
            return (
              <li key={campaign.id}>
                <div>
                  <strong>{campaign.title}</strong>
                  {campaign.body ? <p>{campaign.body}</p> : null}
                  <small className={shared.mutedText}>
                    {[formatDate(campaign.createdAt), target ? releaseName(target) : ""].filter(Boolean).join(" · ")}
                  </small>
                </div>
                <div className={styles.campaignStats}>
                  <span><b>{count(campaign.queued)}</b> préparées</span>
                  <span><b>{count(campaign.sent)}</b> remises au service push</span>
                </div>
                <div className={styles.campaignState}>
                  <span className={`${shared.badge} ${state.tone === "success" ? shared.badgeSuccess : ""}`}>{state.label}</span>
                  {state.running ? (
                    <button className={shared.secondaryButton} disabled={busy} type="button" onClick={() => void stop(campaign.id, campaign.title)}>
                      <Square size={12} aria-hidden="true" />
                      Arrêter
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className={shared.mutedText}>
        Ces chiffres ne prouvent pas que le message a été lu. Une personne qui a refusé les notifications ou qui n’a jamais
        ouvert cette version de Zwanga ne peut pas être jointe par ce canal.
      </p>
    </section>
  );
}
