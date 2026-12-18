"use client";

import { FormEvent, useMemo, useState } from "react";
import { Bell, Check, Circle, CircleAlert, CreditCard, Info, KeyRound } from "lucide-react";

import { formatPaymentMethod } from "@/lib/features/admin/insights";
import type { User } from "@/lib/features/admin/types";
import { isAdminRole, isMarketingManager } from "@/lib/features/auth/adminRoles";
import { useChangeAdminPasswordMutation } from "@/lib/features/auth/authApi";
import { finishPasswordChange, sameAdminPassword } from "@/lib/features/auth/passwordChange";
import { useGetNotificationsQuery } from "@/lib/features/notifications/notificationsApi";
import { useGetSubscriptionPlansQuery } from "@/lib/features/subscriptions/subscriptionsApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";

import shared from "../styles/page.module.css";
import PasswordInput from "./PasswordInput";
import { MIN_PASSWORD_LENGTH } from "./settingsModel";
import styles from "./settings.module.css";

const EMPTY_PASSWORD_FORM = { currentPassword: "", newPassword: "", confirmPassword: "" };

export default function AccountPanel({ user }: { readonly user: User }) {
  const locked = Boolean(user.passwordChangeRequired);
  const showNotifications = !isMarketingManager(user.role) && !locked;
  const showPayments = isAdminRole(user.role) && !locked;

  const [changeAdminPassword, { isLoading: isChangingPassword }] = useChangeAdminPasswordMutation();
  const { data: notificationsData } = useGetNotificationsQuery({ limit: 1 }, { skip: !showNotifications });
  const { data: subscriptionPlans, isLoading: isLoadingPlans } = useGetSubscriptionPlansQuery(undefined, {
    skip: !showPayments,
  });

  const [form, setForm] = useState(EMPTY_PASSWORD_FORM);
  const [error, setError] = useState<string | null>(null);

  const paymentMethods = useMemo(
    () => Array.from(new Set((subscriptionPlans ?? []).flatMap((plan) => plan.paymentMethods))),
    [subscriptionPlans]
  );

  const currentPassword = form.currentPassword.trim();
  const newPassword = form.newPassword.trim();
  const confirmPassword = form.confirmPassword.trim();
  const longEnough = newPassword.length >= MIN_PASSWORD_LENGTH;
  const different = Boolean(currentPassword && newPassword) && !sameAdminPassword(currentPassword, newPassword);
  const reused = Boolean(currentPassword && newPassword) && !different;
  const matches = confirmPassword.length > 0 && confirmPassword === newPassword;

  const update = (field: keyof typeof EMPTY_PASSWORD_FORM) => (value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isChangingPassword || reused) return;
    setError(null);

    if (currentPassword.length < 4) {
      setError(locked ? "Saisissez le mot de passe temporaire reçu." : "Saisissez votre mot de passe actuel.");
      return;
    }
    if (!longEnough) {
      setError(`Le nouveau mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`);
      return;
    }
    if (!matches) {
      setError("La confirmation ne correspond pas au nouveau mot de passe.");
      return;
    }

    try {
      await changeAdminPassword({ currentPassword, newPassword }).unwrap();
    } catch (caught) {
      setError(getApiErrorMessage(caught, "Modification du mot de passe impossible."));
      return;
    }
    setForm(EMPTY_PASSWORD_FORM);
    finishPasswordChange();
  };

  const notificationsTotal = notificationsData?.total;
  const notificationsUnread = notificationsData?.unreadCount;
  const hasSide = showNotifications || showPayments;

  return (
    <div className={hasSide ? styles.accountGrid : styles.accountSingle}>
      <article
        className={`${styles.block} ${locked ? styles.blockAttention : ""}`}
        aria-labelledby="settings-password-title"
      >
        <header className={styles.blockHead}>
          <span className={styles.blockIcon}>
            <KeyRound size={18} aria-hidden="true" />
          </span>
          <div>
            <h3 id="settings-password-title">Mot de passe</h3>
            <p>
              {locked
                ? "Saisissez le mot de passe temporaire dans le premier champ. Choisissez un autre mot de passe et confirmez-le."
                : "Choisissez un mot de passe que vous n’utilisez nulle part ailleurs."}
            </p>
          </div>
        </header>

        <form className={styles.form} onSubmit={handleSubmit}>
          <PasswordInput
            label={locked ? "Mot de passe temporaire reçu" : "Mot de passe actuel"}
            name="currentPassword"
            value={form.currentPassword}
            onChange={(event) => update("currentPassword")(event.target.value)}
            autoComplete="current-password"
            minLength={4}
            maxLength={128}
            required
          />

          <div className={styles.fieldRow}>
            <PasswordInput
              label="Nouveau mot de passe"
              name="newPassword"
              value={form.newPassword}
              aria-invalid={reused}
              aria-errormessage={reused ? "password-reused" : undefined}
              onChange={(event) => update("newPassword")(event.target.value)}
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={128}
              required
            />
            <PasswordInput
              label="Confirmation"
              name="confirmPassword"
              value={form.confirmPassword}
              onChange={(event) => update("confirmPassword")(event.target.value)}
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={128}
              required
            />
          </div>

          <ul className={styles.checks} aria-label="Règles du nouveau mot de passe">
            <li data-met={longEnough}>
              {longEnough ? <Check size={14} aria-hidden="true" /> : <Circle size={12} aria-hidden="true" />}
              {MIN_PASSWORD_LENGTH} caractères au moins
            </li>
            <li data-met={different}>
              {different ? <Check size={14} aria-hidden="true" /> : <Circle size={12} aria-hidden="true" />}
              {locked ? "Différent du mot de passe temporaire" : "Différent du mot de passe actuel"}
            </li>
            <li data-met={matches}>
              {matches ? <Check size={14} aria-hidden="true" /> : <Circle size={12} aria-hidden="true" />}
              Les deux saisies correspondent
            </li>
          </ul>

          {reused ? (
            <p id="password-reused" className={`${styles.message} ${styles.messageError}`} role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              {locked
                ? "Choisissez un mot de passe différent du mot de passe temporaire."
                : "Choisissez un mot de passe différent de votre mot de passe actuel."}
              {" "}Les espaces au début et à la fin sont ignorés.
            </p>
          ) : error ? (
            <p className={`${styles.message} ${styles.messageError}`} role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              {error}
            </p>
          ) : null}

          <div className={styles.formFooter}>
            <small className={styles.fieldHint}>Après l’enregistrement, reconnectez-vous avec le nouveau mot de passe.</small>
            <button className={shared.primaryButton} type="submit" disabled={isChangingPassword || reused}>
              {isChangingPassword ? "Enregistrement…" : "Enregistrer le mot de passe"}
            </button>
          </div>
        </form>
      </article>

      {hasSide ? (
        <div className={styles.stack}>
          {/* Cette carte affichait des preferences de canal inventees, que le
              backend ne stocke pas. Elle rend compte a la place des
              notifications réellement reçues par ce compte. */}
          {showNotifications ? (
            <article className={styles.block} aria-labelledby="settings-notifications-title">
              <header className={styles.blockHead}>
                <span className={styles.blockIcon} data-tone="blue">
                  <Bell size={18} aria-hidden="true" />
                </span>
                <div>
                  <h3 id="settings-notifications-title">Mes notifications</h3>
                  <p>À consulter avec l’icône cloche, en haut à droite de l’écran.</p>
                </div>
              </header>
              <div className={styles.metrics}>
                <div className={styles.metric}>
                  <strong>{notificationsTotal ?? "–"}</strong>
                  <span>reçue{(notificationsTotal ?? 0) > 1 ? "s" : ""} sur ce compte</span>
                </div>
                <div className={`${styles.metric} ${notificationsUnread ? styles.metricAccent : ""}`}>
                  <strong>{notificationsUnread ?? "–"}</strong>
                  <span>non lue{(notificationsUnread ?? 0) > 1 ? "s" : ""}</span>
                </div>
              </div>
              <p className={styles.footnote}>
                <Info size={14} aria-hidden="true" />
                Le suivi courant des trajets et des demandes de trajet n’y est pas repris, pour
                garder cette liste lisible.
              </p>
            </article>
          ) : null}

          {showPayments ? (
            <article className={styles.block} aria-labelledby="settings-payments-title">
              <header className={styles.blockHead}>
                <span className={styles.blockIcon} data-tone="green">
                  <CreditCard size={18} aria-hidden="true" />
                </span>
                <div>
                  <h3 id="settings-payments-title">Moyens de paiement acceptés</h3>
                  <p>Tirés de la configuration réelle des offres d’abonnement.</p>
                </div>
              </header>
              {isLoadingPlans ? (
                <p className={shared.mutedText}>Chargement…</p>
              ) : paymentMethods.length > 0 ? (
                <ul className={styles.chips}>
                  {paymentMethods.map((method) => (
                    <li key={method}>
                      <Check size={14} aria-hidden="true" />
                      {formatPaymentMethod(method)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={shared.emptyState}>
                  Aucun moyen de paiement n’est configuré sur les offres d’abonnement.
                </p>
              )}
            </article>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
