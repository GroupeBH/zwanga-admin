"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";

import { useVerifyKycMutation, useRecordOfficeKycMutation } from "@/lib/features/kyc/kycApi";
import type { KycDocument } from "@/lib/features/admin/types";
import { KYC_STATUS_LABEL, formatDate, labelOf, statusTone } from "@/lib/features/users/userLabels";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction } from "@/app/components/ui/Feedback";

import shared from "../styles/page.module.css";
import styles from "./UserDetails.module.css";
import { ToneBadge } from "./UserActivity";
import ManualKycForm from './ManualKycForm';
import DiditKycReview from '../kyc/DiditKycReview';

const providerLabel: Record<string, string> = {
  legacy: "application Zwanga",
  didit: "Didit",
  aws: "AWS",
};

const sourceLabel = (document: KycDocument) => {
  if (document.providerMetadata?.channel === "bureau") return "contrôle au bureau";
  return providerLabel[document.provider ?? ""] ?? document.provider ?? "application";
};

export default function UserKycDecision({
  userId,
  userName = "cette personne",
  documents,
}: {
  userId: string;
  userName?: string;
  documents: KycDocument[];
}) {
  const latest = documents[0] ?? null;
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [verifyKyc, { isLoading }] = useVerifyKycMutation();
  const [recordOfficeKyc, { isLoading: isRecordingOffice }] = useRecordOfficeKycMutation();
  const busy = isLoading || isRecordingOffice;
  const awsApproval = latest?.provider === "aws" && latest.status !== "approved";

  const confirmDecision = (approved: boolean, reason: string) =>
    confirmAction(
      approved
        ? {
            title: "Valider l’identité ?",
            message: `L’identité de ${userName} sera considérée comme vérifiée.`,
            confirmLabel: "Valider l’identité",
            tone: "default",
          }
        : {
            title: "Refuser l’identité ?",
            message: `Ce motif sera envoyé à ${userName} : « ${reason} »`,
            confirmLabel: "Refuser l’identité",
            tone: "danger",
          }
    );

  const decide = async (approved: boolean) => {
    if (!latest) return;
    setError("");
    setMessage("");
    const reason = note.trim();
    if (!approved && reason.length < 3) {
      setError("Indiquez le motif du refus : il est envoyé à l’utilisateur.");
      return;
    }
    if (approved && awsApproval && reason.length < 10) {
      setError("Pour ce dossier, décrivez votre contrôle (10 caractères minimum) : pièce, validité, noms.");
      return;
    }
    if (!(await confirmDecision(approved, reason))) return;
    try {
      await verifyKyc({
        kycId: latest.id,
        approved,
        ...(reason ? { reason } : {}),
      }).unwrap();
      setNote("");
      setMessage(approved ? "Identité validée." : "Identité refusée. L’utilisateur a reçu le motif.");
    } catch (reasonError) {
      setError(getApiErrorMessage(reasonError, "Impossible d’enregistrer cette décision."));
    }
  };

  const decideAtOffice = async (approved: boolean) => {
    setError("");
    setMessage("");
    const reason = note.trim();
    if (reason.length < 10) {
      setError("Décrivez la vérification faite au bureau (10 caractères minimum).");
      return;
    }
    if (!(await confirmDecision(approved, reason))) return;
    try {
      await recordOfficeKyc({ userId, approved, reason }).unwrap();
      setNote("");
      setMessage(approved ? "Identité validée au bureau." : "Identité refusée au bureau.");
    } catch (reasonError) {
      setError(getApiErrorMessage(reasonError, "Impossible d’enregistrer cette décision."));
    }
  };

  const canApprove = !latest || latest.status !== "approved";
  const canReject = !latest || latest.status !== "rejected";
  const onApprove = () => void (latest ? decide(true) : decideAtOffice(true));
  const onReject = () => void (latest ? decide(false) : decideAtOffice(false));

  return (
    <section className={shared.section} aria-labelledby="user-kyc-title">
      <div className={shared.sectionHeader}>
        <div>
          <h2 id="user-kyc-title">Pièce d’identité (KYC)</h2>
          <p className={styles.sectionIntro}>
            {intro(latest, userName)}
          </p>
        </div>
        {latest ? (
          <ToneBadge tone={statusTone(latest.status)}>{labelOf(KYC_STATUS_LABEL, latest.status)}</ToneBadge>
        ) : (
          <ToneBadge tone="neutral">Aucun dossier</ToneBadge>
        )}
      </div>

      {latest ? (
        <>
          <p className={styles.meta}>
            <span>Envoyé le {formatDate(latest.createdAt)} via {sourceLabel(latest)}</span>
            {latest.reviewedAt ? <span>Examiné le {formatDate(latest.reviewedAt)}</span> : null}
          </p>
          {latest.rejectionReason ? (
            <p className={`${styles.banner} ${styles.bannerDanger}`}>
              Motif du refus : {latest.rejectionReason}
            </p>
          ) : null}
          {latest.providerMetadata?.channel === "bureau" &&
          typeof latest.providerMetadata.note === "string" &&
          latest.providerMetadata.note !== latest.rejectionReason ? (
            <p className={shared.mutedText}>Compte rendu du bureau : {latest.providerMetadata.note}</p>
          ) : null}
          {latest.provider === 'didit' ? <DiditKycReview key={latest.id} kycId={latest.id} /> : <Proofs document={latest} />}
        </>
      ) : null}

      <ManualKycForm key={userId} userId={userId} />

      {latest?.provider !== 'didit' ? <div className={styles.decisionBox}>
        <h3>{latest ? "Votre décision" : "Enregistrer un contrôle fait au bureau"}</h3>
        <div>
          <label className={styles.fieldLabel} htmlFor="user-kyc-note">
            {noteLabel(latest)}
          </label>
          <textarea
            id="user-kyc-note"
            className={styles.textArea}
            value={note}
            maxLength={1000}
            rows={3}
            disabled={busy}
            placeholder={
              latest
                ? awsApproval
                  ? "Pièce RDC, validité et noms concordants…"
                  : "Ex. : photo floue, pièce expirée, nom différent…"
                : "Pièce présentée, validité et concordance des noms…"
            }
            onChange={(event) => {
              setNote(event.target.value);
              setError("");
              setMessage("");
            }}
          />
          <p className={styles.fieldHelp}>{noteHelp(latest, awsApproval)}</p>
        </div>

        {error ? (
          <p className={shared.errorText} role="alert">
            {error}
          </p>
        ) : null}
        {message ? (
          <p className={shared.successText} role="status">
            {message}
          </p>
        ) : null}

        <div className={shared.rowActions}>
          {canApprove ? (
            <button type="button" className={shared.primaryButton} disabled={busy} onClick={onApprove}>
              {busy ? "Enregistrement…" : "Valider l’identité"}
            </button>
          ) : null}
          {canReject ? (
            <button type="button" className={shared.dangerButton} disabled={busy} onClick={onReject}>
              {latest?.status === "approved" ? "Retirer la validation" : "Refuser l’identité"}
            </button>
          ) : null}
        </div>
      </div> : null}

      {documents.length > 1 ? (
        <details className={styles.history}>
          <summary>Dossiers précédents ({documents.length - 1})</summary>
          <ul className={styles.historyList}>
            {documents.slice(1).map((document) => (
              <li key={document.id}>
                <ToneBadge tone={statusTone(document.status)}>
                  {labelOf(KYC_STATUS_LABEL, document.status)}
                </ToneBadge>
                <span>Envoyé le {formatDate(document.createdAt)}</span>
                {document.rejectionReason ? <span>· {document.rejectionReason}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function intro(latest: KycDocument | null, userName: string) {
  if (!latest) {
    return "Aucune pièce envoyée depuis l’application. Si la personne s’est présentée au bureau, vous pouvez enregistrer ici le résultat du contrôle.";
  }
  if (latest.status === "pending") {
    return `Ouvrez les photos, vérifiez que la pièce est valide et que le nom correspond à ${userName}, puis validez ou refusez.`;
  }
  if (latest.status === "approved") {
    return "Cette identité a été validée. Vous pouvez retirer la validation si vous constatez un problème.";
  }
  return "Ce dossier a été refusé. La personne doit en envoyer un nouveau, ou vous pouvez le valider s’il est finalement conforme.";
}

function noteLabel(latest: KycDocument | null) {
  if (!latest) return "Compte rendu du contrôle";
  if (latest.status === "pending") return "Motif ou note de contrôle";
  return "Motif du changement";
}

function noteHelp(latest: KycDocument | null, awsApproval: boolean) {
  if (!latest) return "Obligatoire, 10 caractères minimum.";
  if (awsApproval) {
    return "Obligatoire pour valider ce dossier (10 caractères minimum). Pour refuser, le motif est envoyé à l’utilisateur.";
  }
  return "Facultatif pour valider. Obligatoire pour refuser : le motif est envoyé à l’utilisateur.";
}

function Proofs({ document }: { document: KycDocument }) {
  const fronts = document.cniFrontUrls ?? [];
  const photos = [
    ...fronts.map((url, index) => ({
      url,
      label: fronts.length > 1 ? `Pièce d’identité — photo ${index + 1}` : "Pièce d’identité (recto)",
    })),
    ...(document.cniFrontUrl ? [{ url: document.cniFrontUrl, label: "Pièce d’identité (recto)" }] : []),
    ...(document.cniBackUrl ? [{ url: document.cniBackUrl, label: "Pièce d’identité (verso)" }] : []),
    ...(document.selfieUrl ? [{ url: document.selfieUrl, label: "Selfie" }] : []),
  ].filter((photo, index, all) => all.findIndex((other) => other.url === photo.url) === index);

  if (photos.length === 0) {
    return <p className={shared.mutedText}>Aucune photo n’est jointe à ce dossier.</p>;
  }

  return (
    <div className={styles.proofs}>
      {photos.map((photo) => (
        <figure key={photo.url} className={styles.proof}>
          <a href={photo.url} target="_blank" rel="noopener noreferrer" title="Ouvrir en grand">
            {/* Photos servies par le prestataire KYC : pas d'optimisation Next. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={photo.label} />
          </a>
          <figcaption>
            <span>{photo.label}</span>
            <ExternalLink size={13} aria-hidden="true" />
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
