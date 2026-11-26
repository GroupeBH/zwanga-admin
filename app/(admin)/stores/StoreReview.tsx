"use client";

import { useRef, useState } from "react";
import { MessageSquareReply, Send, ShieldCheck, UserCheck, X } from "lucide-react";

import {
  useGetStoreReviewQuery,
  useReplyStoreReviewMutation,
  useStoreActionMutation,
  type StoreRecord,
} from "@/lib/features/stores/storesApi";
import { label, REVIEW_STATUS_LABEL } from "@/lib/features/stores/storeMonitoring";
import { formatDay, REVIEW_LIMIT, REVIEW_STEPS, reviewStep, stars } from "@/lib/features/stores/storeLabels";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify, promptText } from "@/app/components/ui/Feedback";

import shared from "../styles/page.module.css";
import styles from "./stores.module.css";
import { StatusBadge } from "./StoreCharts";
import type { AdminOption } from "./useAdminDirectory";

const str = (value: unknown) => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

export function StoreReview({
  record,
  permissions,
  repliesEnabled = true,
  team,
}: {
  record: StoreRecord;
  permissions: string[];
  repliesEnabled?: boolean;
  team: { options: AdminOption[]; available: boolean; name: (id: unknown) => string };
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [assignee, setAssignee] = useState<string | null>(null);
  const detail = useGetStoreReviewQuery(record.id, { skip: !open });
  const [action, actionState] = useStoreActionMutation();
  const [publish, publishing] = useReplyStoreReviewMutation();
  const intent = useRef<{ revision: number; id: string }>();
  const workflow = detail.data?.workflow;
  const can = (permission: string) => permissions.includes("store.reviews." + permission);
  const busy = actionState.isLoading || publishing.isLoading;
  const c = record.content;
  const rating = Number(c.rating) || 0;
  const response = str(c.response);
  const limit = REVIEW_LIMIT[record.platform] ?? 350;
  const draft = text ?? workflow?.draft ?? "";

  const run = async (kind: string, body: unknown, success: string, method?: "POST" | "PATCH") => {
    try {
      await action({ path: `reviews/${record.id}/${kind}`, body, method }).unwrap();
      setText(null);
      notify(success, "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Modification refusée. Rechargez l’avis : il a peut-être été modifié par quelqu’un d’autre."), "error");
    }
  };
  const send = async () => {
    if (!workflow) return;
    const confirmed = await confirmAction({
      title: "Publier la réponse sur le store ?",
      message: "La réponse sera visible publiquement sous l’avis, par tous les visiteurs de la fiche.",
      confirmLabel: "Publier",
    });
    if (!confirmed) return;
    if (intent.current?.revision !== workflow.revision) intent.current = { revision: workflow.revision, id: crypto.randomUUID() };
    try {
      await publish({ id: record.id, revision: workflow.revision, requestId: intent.current.id }).unwrap();
      notify("Publication demandée. Elle sera confirmée au prochain import des avis.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Publication non confirmée. Vérifiez l’onglet Imports avant de recommencer."), "error");
    }
  };
  const close = async () => {
    if (!workflow) return;
    const confirmed = await confirmAction({
      title: "Clôturer cet avis sans répondre ?",
      message: "Il sortira de la liste des avis à traiter. Vous pourrez toujours y répondre plus tard.",
      confirmLabel: "Clôturer",
    });
    if (confirmed) void run("status", { revision: workflow.revision, status: "closed" }, "Avis clôturé.", "PATCH");
  };

  const step = workflow ? reviewStep(workflow.status) : 0;
  const closed = workflow?.status === "closed";
  /** En validation ou approuvée, la réponse n'est modifiable qu'à la demande. */
  const locked = !!workflow && ["approved", "pending_approval"].includes(workflow.status);
  const editable = can("draft") && (!locked || text !== null);
  const chosenAssignee = assignee ?? workflow?.assigneeId ?? "";

  return (
    <li className={styles.review}>
      <div className={styles.reviewHead}>
        <span className={`${styles.stars} ${rating && rating <= 2 ? styles.lowRating : ""}`} aria-label={`${rating} étoile${rating > 1 ? "s" : ""} sur 5`}>
          {stars(rating)}
        </span>
        <strong>{str(c.author) || "Utilisateur anonyme"}</strong>
        <span className={`${shared.badge}`}>{record.platform === "google" ? "Google Play" : "App Store"}</span>
        {response ? (
          <StatusBadge tone="good">Réponse publiée</StatusBadge>
        ) : (
          <StatusBadge tone={rating && rating <= 2 ? "critical" : "warning"}>Sans réponse</StatusBadge>
        )}
      </div>
      <p className={styles.reviewMeta}>
        {[formatDay(c.modifiedAt) || "Date non fournie", str(c.territory) && `Pays : ${str(c.territory)}`, str(c.language) && `Langue : ${str(c.language)}`, str(c.version) && `App ${str(c.version)}`]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {str(c.title) ? <strong>{str(c.title)}</strong> : null}
      <p className={styles.reviewText}>{str(c.text) || <em className={styles.muted}>Avis sans commentaire, seulement une note.</em>}</p>
      {response ? (
        <div className={styles.reply}>
          <span>Réponse de Zwanga{str(c.responseState) && str(c.responseState) !== "published" && str(c.responseState) !== "PUBLISHED" ? " · en attente de publication" : ""}</span>
          <p>{response}</p>
        </div>
      ) : null}

      <div className={styles.actions}>
        <button type="button" className={open ? shared.secondaryButton : response ? shared.secondaryButton : shared.primaryButton} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X size={14} aria-hidden="true" /> : <MessageSquareReply size={14} aria-hidden="true" />}
          {open ? "Fermer" : response ? "Suivi et nouvelle réponse" : can("draft") ? "Répondre" : "Voir le suivi"}
        </button>
      </div>

      {open ? (
        <div className={styles.workflow}>
          {detail.isFetching && !workflow ? <p role="status" className={styles.muted}>Chargement du suivi…</p> : null}
          {detail.error ? <p role="alert" className={styles.alert}>{getApiErrorMessage(detail.error, "Suivi indisponible.")}</p> : null}
          {workflow ? (
            <>
              {closed ? (
                <StatusBadge tone="neutral">Clôturé sans réponse</StatusBadge>
              ) : (
                <ol className={styles.stepper} aria-label="Étapes de la réponse">
                  {REVIEW_STEPS.map((item, index) => (
                    <li key={item.id} className={index < step ? styles.stepDone : index === step ? styles.stepCurrent : undefined} aria-current={index === step ? "step" : undefined}>
                      <span>{index + 1}</span>
                      {item.label}
                    </li>
                  ))}
                </ol>
              )}
              <p className={styles.muted}>
                État : {label(REVIEW_STATUS_LABEL, workflow.status)} · Responsable : {workflow.assigneeId ? team.name(workflow.assigneeId) : "personne"}
                {workflow.preparedBy ? ` · Rédigée par ${team.name(workflow.preparedBy)}` : ""}
                {workflow.approvedBy ? ` · Approuvée par ${team.name(workflow.approvedBy)}` : ""}
              </p>

              {workflow.publishedJobId && workflow.status !== "responded" ? (
                <div className={styles.info}>
                  <span>Une publication a été demandée. Si la réponse n’apparaît pas après le prochain import des avis, vérifiez-la directement sur le store.</span>
                  {can("reply") ? (
                    <button type="button" className={shared.secondaryButton} disabled={busy} onClick={() => void run("reconcile", {}, "Vérification enregistrée.")}>
                      Vérifier si la réponse est en ligne
                    </button>
                  ) : null}
                </div>
              ) : null}

              {editable ? (
                <label className={styles.field}>
                  <span>Votre réponse</span>
                  <textarea rows={4} value={draft} maxLength={limit} placeholder="Merci pour votre retour…" onChange={(event) => setText(event.target.value)} />
                  <small className={styles.counter}>{draft.length} / {limit} caractères</small>
                  {locked ? <small>Enregistrer une modification renverra la réponse à l’étape de validation.</small> : null}
                </label>
              ) : workflow.draft ? (
                <div className={styles.reply}>
                  <span>Réponse proposée</span>
                  <p>{workflow.draft}</p>
                </div>
              ) : null}

              <div className={styles.actions}>
                {editable ? (
                  <button type="button" className={shared.secondaryButton} disabled={busy || !draft.trim() || text === null}
                    onClick={() => void run("draft", { text: draft, revision: workflow.revision }, "Brouillon enregistré.")}>
                    Enregistrer le brouillon
                  </button>
                ) : null}
                {can("draft") && locked && text === null ? (
                  <button type="button" className={shared.secondaryButton} disabled={busy} onClick={() => setText(workflow.draft ?? "")}>
                    Modifier la réponse
                  </button>
                ) : null}
                {locked && text !== null ? (
                  <button type="button" className={shared.secondaryButton} disabled={busy} onClick={() => setText(null)}>
                    Annuler la modification
                  </button>
                ) : null}
                {can("draft") && workflow.status === "draft" ? (
                  <button type="button" className={shared.primaryButton} disabled={busy || text !== null}
                    title={text !== null ? "Enregistrez d’abord vos modifications." : undefined}
                    onClick={() => void run("submit", { revision: workflow.revision }, "Réponse envoyée en validation.")}>
                    <ShieldCheck size={14} aria-hidden="true" />
                    Envoyer en validation
                  </button>
                ) : null}
                {can("approve") && workflow.status === "pending_approval" ? (
                  <button type="button" className={shared.primaryButton} disabled={busy}
                    onClick={async () => {
                      if (await confirmAction({ title: "Approuver cette réponse ?", message: "Elle pourra ensuite être publiée publiquement sur le store.", confirmLabel: "Approuver" }))
                        void run("approve", { revision: workflow.revision }, "Réponse approuvée.");
                    }}>
                    <ShieldCheck size={14} aria-hidden="true" />
                    Approuver la réponse
                  </button>
                ) : null}
                {permissions.includes("store.access.manage") && workflow.status === "pending_approval" ? (
                  <button type="button" className={shared.secondaryButton} disabled={busy}
                    onClick={async () => {
                      const reason = await promptText({ title: "Approuver votre propre réponse ?", message: "Exception réservée au Super Admin : indiquez pourquoi personne d’autre ne peut la valider.", confirmLabel: "Approuver" });
                      if (reason?.trim()) void run("approve", { revision: workflow.revision, overrideReason: reason.trim() }, "Réponse approuvée par dérogation.");
                    }}>
                    Approuver par dérogation
                  </button>
                ) : null}
                {can("reply") && workflow.status === "approved" ? (
                  <button type="button" className={shared.primaryButton} disabled={busy || !repliesEnabled} onClick={() => void send()}>
                    <Send size={14} aria-hidden="true" />
                    Publier sur le store
                  </button>
                ) : null}
              </div>
              {can("reply") && workflow.status === "approved" && !repliesEnabled ? (
                <p className={styles.warning}>La publication des réponses est désactivée sur le serveur (réglage STORE_REVIEW_REPLIES_ENABLED).</p>
              ) : null}
              {workflow.status === "pending_approval" && !can("approve") ? (
                <p className={styles.muted}>En attente d’un membre autorisé à valider les réponses.</p>
              ) : null}

              {can("draft") && !closed ? (
                <div className={styles.actions}>
                  {team.available ? (
                    <label className={styles.field}>
                      <span>Responsable</span>
                      <select value={chosenAssignee} onChange={(event) => setAssignee(event.target.value)}>
                        <option value="">Personne</option>
                        {team.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                      </select>
                    </label>
                  ) : (
                    <label className={styles.field}>
                      <span>Identifiant du responsable</span>
                      <input value={chosenAssignee} placeholder="Laisser vide pour retirer" onChange={(event) => setAssignee(event.target.value.trim())} />
                    </label>
                  )}
                  <button type="button" className={shared.secondaryButton} disabled={busy || chosenAssignee === (workflow.assigneeId ?? "")}
                    onClick={() => void run("status", { revision: workflow.revision, assigneeId: chosenAssignee || null }, chosenAssignee ? "Responsable enregistré." : "Responsable retiré.", "PATCH").then(() => setAssignee(null))}>
                    <UserCheck size={14} aria-hidden="true" />
                    {chosenAssignee ? "Confier l’avis" : "Retirer le responsable"}
                  </button>
                  {workflow.status !== "responded" ? (
                    <button type="button" className={shared.secondaryButton} disabled={busy} onClick={() => void close()}>
                      Clôturer sans répondre
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
