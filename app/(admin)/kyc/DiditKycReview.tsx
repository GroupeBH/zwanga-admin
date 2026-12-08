"use client";

import { useEffect, useRef, useState } from "react";
import {
  useGetDiditReviewQuery,
  useDecideDiditReviewMutation,
  useRetryDiditReviewMutation,
  useReadDiditReviewFileMutation,
  type ReviewInput,
  type ReviewResult,
  type ReviewWarning,
} from "@/lib/features/kyc/kycReviewApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { downloadBlob } from "@/lib/utils/downloadBlob";
import { confirmAction } from "@/app/components/ui/Feedback";
import styles from "./kyc.module.css";

const labels: Record<string, string> = {
  document_front: "Pièce — recto",
  document_back: "Pièce — verso",
  selfie: "Selfie",
  document_type: "Type de pièce",
  document_number: "Numéro de pièce",
  first_name: "Prénom",
  last_name: "Nom",
  full_name: "Nom complet",
  date_of_birth: "Date de naissance",
  expiration_date: "Expiration",
  date_of_issue: "Date de délivrance",
  nationality: "Nationalité",
  issuing_state_name: "Pays de délivrance",
  id_verifications: "Pièce d’identité",
  liveness_checks: "Présence réelle",
  face_matches: "Correspondance du visage",
  aml_screenings: "Contrôle AML",
  ip_analyses: "Analyse réseau",
  phone_verifications: "Téléphone",
  email_verifications: "Email",
  poa_verifications: "Adresse",
  database_validations: "Bases de référence",
};
const date = (value?: string | null) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("fr-CD")
    : "—";
function Warnings({ items }: { items: ReviewWarning[] }) {
  return items.length ? (
    <ul>
      {items.map((w, i) => (
        <li key={i}>
          {[w.severity, w.code, w.message].filter(Boolean).join(" — ")}
        </li>
      ))}
    </ul>
  ) : null;
}
function Evidence({
  kycId,
  archiveId,
  index,
  kind,
}: {
  kycId: string;
  archiveId?: string;
  index: number;
  kind: string;
}) {
  const [read, { isLoading, reset }] = useReadDiditReviewFileMutation();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const mounted = useRef(false);
  const objectUrl = useRef("");
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, []);
  const open = async () => {
    try {
      setError("");
      const blob = await read({ kycId, archiveId, index }).unwrap();
      if (!mounted.current) return;
      if (blob.type !== "image/jpeg") throw new Error("Unexpected media");
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(blob);
      setUrl(objectUrl.current);
    } catch {
      if (mounted.current) setError("Pièce indisponible. Réessayez.");
    } finally {
      reset();
    }
  };
  return (
    <div className={styles.document}>
      <div className={styles.documentLabel}>{labels[kind] ?? kind}</div>
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.documentPreview}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={labels[kind] ?? kind} />
          <span className={styles.zoomHint}>Ouvrir en grand</span>
        </a>
      ) : (
        <button
          type="button"
          className={styles.documentPreview}
          disabled={isLoading}
          onClick={() => void open()}
        >
          {isLoading ? "Chargement…" : "Consulter la preuve"}
        </button>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}

export default function DiditKycReview({
  kycId,
  onSynced,
}: {
  kycId: string;
  onSynced?: (approved: boolean) => void;
}) {
  const {
    currentData: dossier,
    isFetching,
    error: loadError,
    refetch,
  } = useGetDiditReviewQuery(kycId, { refetchOnMountOrArgChange: true });
  const [decide, deciding] = useDecideDiditReviewMutation();
  const [retry, retrying] = useRetryDiditReviewMutation();
  const [read, reading] = useReadDiditReviewFileMutation();
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  // Keep the exact same operation on an uncertain HTTP outcome. Never silently
  // create an opposite decision when the first one may have reached Didit.
  const [uncertain, setUncertain] = useState<ReviewInput | null>(null);
  const submitting = useRef(false);
  const busy = deciding.isLoading || retrying.isLoading;
  const active = dossier?.history.find((op) =>
    ["pending", "processing", "blocked"].includes(op.state),
  );
  const savedUncertain =
    uncertain && dossier?.history.find((op) => op.id === uncertain.operationId);
  const canDecide =
    dossier?.fresh &&
    dossier.canDecide &&
    dossier.reviewVersion &&
    !active &&
    !uncertain &&
    !busy &&
    !isFetching &&
    note.trim().length >= 10;
  const result = (value: ReviewResult) => {
    setUncertain(null);
    if (value.synchronization.state === "synced") {
      setMessage("Décision confirmée dans Didit et enregistrée dans Zwanga.");
      setNote("");
      onSynced?.(value.synchronization.approved);
    } else if (value.synchronization.state === "cancelled")
      setMessage(
        "Dossier modifié : décision non envoyée. Actualisez et examinez à nouveau les preuves.",
      );
    else
      setMessage(
        "Décision enregistrée, synchronisation non confirmée. Ne considérez pas encore ce dossier comme validé.",
      );
  };
  const submit = async (approved: boolean, repeat?: ReviewInput) => {
    if (submitting.current || (!repeat && !canDecide)) return;
    submitting.current = true;
    try {
      if (
        !repeat &&
        !(await confirmAction({
          title: approved
            ? "Valider dans Zwanga et Didit ?"
            : "Refuser dans Zwanga et Didit ?",
          message: approved
            ? "Votre note de contrôle sera conservée dans les deux systèmes."
            : "Le motif sera visible par la personne et conservé dans Didit.",
          confirmLabel: "Confirmer la décision",
          tone: approved ? "default" : "danger",
        }))
      )
        return;
      const input = repeat ?? {
        kycId,
        approved,
        reason: note.trim(),
        reviewVersion: dossier!.reviewVersion!,
        operationId: crypto.randomUUID(),
      };
      setError("");
      setMessage("");
      setUncertain(input);
      try {
        result(await decide(input).unwrap());
      } catch (e) {
        if (
          e &&
          typeof e === "object" &&
          "status" in e &&
          [400, 403, 404, 409].includes(Number(e.status))
        )
          setUncertain(null);
        setError(
          getApiErrorMessage(
            e,
            "Réponse non confirmée. Vérifiez l’état ou reprenez la même décision.",
          ),
        );
        void refetch();
      }
    } finally {
      submitting.current = false;
    }
  };
  const resume = async () => {
    if (!active || submitting.current) return;
    submitting.current = true;
    setError("");
    try {
      result(await retry({ kycId, operationId: active.id }).unwrap());
    } catch (e) {
      setError(getApiErrorMessage(e, "Reprise non confirmée."));
    } finally {
      submitting.current = false;
    }
  };
  const pdf = async () => {
    if (!dossier?.archive) return;
    try {
      downloadBlob(
        await read({
          kycId,
          archiveId: dossier.archive.id,
          pdf: true,
        }).unwrap(),
        "rapport-kyc.pdf",
      );
    } catch {
      setError("Rapport indisponible.");
    } finally {
      reading.reset();
    }
  };
  const archived =
    dossier?.archive && !dossier.archive.unavailable ? dossier.archive : null;
  const files = archived?.files.length
    ? archived.files
    : (dossier?.files ?? []);
  return (
    <div className={styles.card} aria-label="Arbitrage Didit">
      <div className={styles.decisionRow}>
        <h3>Examen Didit</h3>
        <button
          className={styles.ghost}
          type="button"
          disabled={isFetching || busy}
          onClick={() => void refetch()}
        >
          Actualiser le dossier
        </button>
      </div>
      {loadError ? (
        <p role="alert">
          Dossier indisponible. Aucune décision ne peut être prise.
        </p>
      ) : null}
      {!dossier && isFetching ? <p role="status">Lecture du dossier…</p> : null}
      {dossier ? (
        <>
          <p>
            Compte : {dossier.account.firstName} {dossier.account.lastName}
          </p>
          <p>
            Didit :{" "}
            <strong>{dossier.summary?.status ?? "Statut indisponible"}</strong>{" "}
            · Lecture du {date(dossier.fetchedAt)}
          </p>
          {!dossier.fresh ? (
            <p role="alert">
              Didit est indisponible. Les archives ne constituent pas une
              confirmation du statut actuel ; la décision est bloquée.
            </p>
          ) : null}
          {dossier.summary ? (
            <>
              <Warnings items={dossier.summary.warnings} />
              {dossier.summary.documents.map((doc, index) => (
                <div key={index}>
                  <h4>
                    Pièce d’identité {index + 1} —{" "}
                    {String(doc.status ?? "Non renseigné")}
                  </h4>
                  <dl>
                    {Object.entries(labels)
                      .filter(([key]) => key in doc)
                      .map(([key, label]) => (
                        <div key={key}>
                          <dt>{label}</dt>
                          <dd>
                            {typeof doc[key] === "string"
                              ? (doc[key] as string)
                              : "Non renseigné"}
                          </dd>
                        </div>
                      ))}
                  </dl>
                  {doc.duplicateCount > 0 ? (
                    <p role="alert">
                      {doc.duplicateCount} correspondance(s) détectée(s) :
                      examiner le signalement de doublon.
                    </p>
                  ) : null}
                  <Warnings items={doc.warnings} />
                </div>
              ))}
              <h4>Contrôles et anomalies</h4>
              {dossier.summary.checks.length ? (
                dossier.summary.checks.map((check, i) => (
                  <div key={i}>
                    <strong>{labels[check.feature] ?? check.feature}</strong> :{" "}
                    {check.status ?? "Non renseigné"}
                    {check.score !== null ? ` · Score : ${check.score}` : ""}
                    <Warnings items={check.warnings} />
                  </div>
                ))
              ) : (
                <p>Aucun résultat de contrôle disponible.</p>
              )}
              <p className={styles.cardHint}>
                Comparer les noms, la validité et la lisibilité de la pièce,
                puis le selfie. L’absence de signalement ne garantit pas la
                conformité.
              </p>
            </>
          ) : null}
          <h4>Preuves</h4>
          {archived ? (
            <p>
              Archive privée du {date(archived.capturedAt)} — {archived.state}.
              Elle peut être antérieure au dernier contrôle.
            </p>
          ) : (
            <p>Lecture sécurisée des pièces actuelles chez Didit.</p>
          )}
          {archived?.missing?.length ? (
            <p role="alert">
              Archive incomplète : {archived.missing.join(", ")}
            </p>
          ) : null}
          <div className={styles.documentGrid}>
            {files.map((file) => (
              <Evidence
                key={`${kycId}-${archived?.id ?? dossier.reviewVersion}-${file.index}`}
                kycId={kycId}
                archiveId={archived?.files.length ? archived.id : undefined}
                {...file}
              />
            ))}
          </div>
          {!files.length ? (
            <p>
              Aucune image consultable. Ne pas conclure à une identité vérifiée
              sans preuve.
            </p>
          ) : null}
          {archived?.attachments?.some((a) => a.kind === "report") ? (
            <button
              type="button"
              className={styles.ghost}
              disabled={reading.isLoading}
              onClick={() => void pdf()}
            >
              Télécharger le rapport PDF
            </button>
          ) : null}
          <h4>Décision motivée</h4>
          <label htmlFor={`didit-note-${kycId}`}>
            Note de contrôle (10 à 1 000 caractères ; le motif de refus est
            transmis à la personne)
          </label>
          <textarea
            id={`didit-note-${kycId}`}
            className={styles.reasonText}
            maxLength={1000}
            value={note}
            disabled={busy || !!active || !!uncertain}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className={styles.buttons}>
            <button
              type="button"
              className={styles.reject}
              disabled={!canDecide}
              onClick={() => void submit(false)}
            >
              Refuser dans les deux systèmes
            </button>
            <button
              type="button"
              className={styles.approve}
              disabled={!canDecide}
              onClick={() => void submit(true)}
            >
              Valider dans les deux systèmes
            </button>
          </div>
          {active ? (
            <p role="status">
              Synchronisation{" "}
              {active.state === "blocked" ? "à reprendre" : "en cours"} (
              {active.approved ? "validation" : "refus"}).{" "}
              {active.errorCode ? `Code : ${active.errorCode}.` : ""}{" "}
              <button
                type="button"
                disabled={busy || isFetching}
                onClick={() => void resume()}
              >
                Reprendre la synchronisation
              </button>
            </p>
          ) : null}
          {uncertain && !active ? (
            <p role="alert">
              La réponse précédente doit être vérifiée.{" "}
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  savedUncertain?.state === "cancelled"
                    ? setUncertain(null)
                    : void submit(uncertain.approved, uncertain)
                }
              >
                {savedUncertain?.state === "cancelled"
                  ? "Examiner à nouveau le dossier"
                  : "Vérifier la même décision"}
              </button>
            </p>
          ) : null}
          <details>
            <summary>Historique des décisions</summary>
            <ul>
              {dossier.history.map((op) => (
                <li key={op.id}>
                  {date(op.createdAt)} — {op.approved ? "Validation" : "Refus"}{" "}
                  — {op.state} : {op.reason}
                </li>
              ))}
            </ul>
            <ul>
              {dossier.summary?.reviews.map((r, i) => (
                <li key={i}>
                  Didit · {date(r.createdAt)} — {r.status} : {r.comment}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
      {error ? (
        <p role="alert" className={styles.feedbackError}>
          {error}
        </p>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
    </div>
  );
}
