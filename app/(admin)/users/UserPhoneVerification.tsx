"use client";

import { useState, type FormEvent } from "react";
import { useVerifyUserPhoneMutation } from "@/lib/features/users/usersApi";
import type { User } from "@/lib/features/admin/types";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import shared from "../styles/page.module.css";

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
      setMessage("Téléphone validé. L’utilisateur peut poursuivre son parcours sans validation OTP du numéro.");
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Impossible de valider ce numéro."));
    }
  };

  return (
    <section className={shared.section} aria-labelledby="user-phone-title">
      <div className={shared.sectionHeader}>
        <div>
          <h2 id="user-phone-title">Vérification du téléphone</h2>
          <p className={shared.mutedText}>{user.phone || "Aucun numéro renseigné."}</p>
        </div>
        <span className={`${shared.badge} ${user.isPhoneVerified ? shared.badgeSuccess : shared.badgeWarning}`}>
          {user.isPhoneVerified ? "Téléphone validé" : "À valider"}
        </span>
      </div>
      {user.phone && !user.isPhoneVerified ? (
        <form onSubmit={submit}>
          <p className={shared.mutedText}>
            Après avoir contrôlé ce numéro avec l’utilisateur, vous pouvez le valider manuellement.
          </p>
          <label className={shared.filterLabel} htmlFor="user-phone-reason">Motif de la validation manuelle</label>
          <textarea
            id="user-phone-reason"
            value={reason}
            onChange={(event) => { setReason(event.target.value); setError(""); setMessage(""); }}
            minLength={10}
            maxLength={300}
            rows={3}
            required
            disabled={isLoading}
            placeholder="Contrôle effectué et raison de la validation sans OTP…"
            style={{ width: "100%", borderRadius: 16, border: "1px solid var(--color-border-strong)", background: "var(--color-field)", color: "var(--color-text)", padding: "12px 14px" }}
          />
          <div className={shared.rowActions}>
            <button type="submit" className={shared.primaryButton} disabled={isLoading || reason.trim().length < 10}>
              {isLoading ? "Validation…" : "Valider sans OTP"}
            </button>
          </div>
        </form>
      ) : null}
      {error ? <p className={shared.errorText} role="alert">{error}</p> : null}
      {message ? <p className={shared.successText} role="status">{message}</p> : null}
    </section>
  );
}
