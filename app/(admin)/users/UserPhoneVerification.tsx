"use client";

import { useState, type FormEvent } from "react";
import { useVerifyUserPhoneMutation } from "@/lib/features/users/usersApi";
import type { User } from "@/lib/features/admin/types";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import shared from "../styles/page.module.css";
import styles from "./UserDetails.module.css";

export default function UserPhoneVerification({
  user,
}: {
  user: Pick<User, "id" | "phone" | "isPhoneVerified">;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [verifyPhone, { isLoading }] = useVerifyUserPhoneMutation();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user.phone || user.isPhoneVerified || isLoading) return;
    setError("");
    setMessage("");
    const note = reason.trim();
    if (note.length < 10 || note.length > 300) {
      setError("Décrivez le contrôle du numéro (10 à 300 caractères).");
      return;
    }
    try {
      await verifyPhone({ userId: user.id, phone: user.phone, reason: note }).unwrap();
      setReason("");
      setMessage("Téléphone confirmé. La personne peut poursuivre sans saisir le code de vérification.");
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Impossible de valider ce numéro."));
    }
  };

  return (
    <section className={shared.section} aria-labelledby="user-phone-title">
      <div className={shared.sectionHeader}>
        <div>
          <h2 id="user-phone-title">Numéro de téléphone</h2>
          <p className={styles.sectionIntro}>
            {!user.phone
              ? "Aucun numéro renseigné sur ce compte."
              : user.isPhoneVerified
                ? `Le numéro ${user.phone} est confirmé.`
                : `Le numéro ${user.phone} n’a pas encore été confirmé avec le code reçu par la personne.`}
          </p>
        </div>
        <span className={`${shared.badge} ${user.isPhoneVerified ? shared.badgeSuccess : shared.badgeWarning}`}>
          {user.isPhoneVerified ? "Confirmé" : "À confirmer"}
        </span>
      </div>
      {user.phone && !user.isPhoneVerified ? (
        <form onSubmit={submit} className={styles.decisionBox}>
          <h3>Confirmer le numéro manuellement</h3>
          <p className={shared.mutedText}>
            À faire uniquement après avoir vérifié vous-même que ce numéro appartient bien à la
            personne (appel, présence au bureau…).
          </p>
          <div>
            <label className={styles.fieldLabel} htmlFor="user-phone-reason">
              Comment avez-vous vérifié ce numéro ?
            </label>
            <textarea
              id="user-phone-reason"
              className={styles.textArea}
              value={reason}
              onChange={(event) => { setReason(event.target.value); setError(""); setMessage(""); }}
              minLength={10}
              maxLength={300}
              rows={3}
              required
              disabled={isLoading}
              placeholder="Ex. : appel au numéro, la personne a confirmé son identité…"
            />
            <p className={styles.fieldHelp}>Obligatoire, 10 caractères minimum.</p>
          </div>
          <div className={shared.rowActions}>
            <button type="submit" className={shared.primaryButton} disabled={isLoading || reason.trim().length < 10}>
              {isLoading ? "Confirmation…" : "Confirmer le numéro"}
            </button>
          </div>
        </form>
      ) : null}
      {error ? <p className={shared.errorText} role="alert">{error}</p> : null}
      {message ? <p className={shared.successText} role="status">{message}</p> : null}
    </section>
  );
}
