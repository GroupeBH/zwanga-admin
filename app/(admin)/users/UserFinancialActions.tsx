"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { User } from "@/lib/features/admin/types";
import type { AdminFinanceUser } from "@/lib/features/finance/types";
import { useAdjustAdminWalletMutation } from "@/lib/features/finance/financeApi";
import { financeLabel } from "@/lib/features/finance/format";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { isAdminRole } from "@/lib/features/auth/adminRoles";
import {
  useAttachUserReferrerMutation,
  useGetUserFinancialSummaryQuery,
} from "@/lib/features/users/userFinancialApi";
import {
  adjustmentError,
  readAdjustmentIntent,
  type WalletAdjustmentIntent,
} from "@/lib/features/users/walletAdjustment";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/utils/apiErrors";
import UserSearchField from "@/app/components/admin/UserSearchField";
import shared from "../styles/page.module.css";
import styles from "./UserFinancialActions.module.css";
import detailStyles from "./UserDetails.module.css";

import { confirmAction } from "@/app/components/ui/Feedback";
import { FinanceOtpConfirmation } from '../payments/FinanceOtpConfirmation';

const tokens = (value: number) =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value)} jetons`;
const name = (user: { firstName?: string; lastName?: string }) =>
  `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
const date = (value: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
const definitiveRejection = (error: unknown) =>
  [400, 403, 404, 409, 422].includes(Number(getApiErrorStatus(error)));

export default function UserFinancialActions({
  user,
  view,
}: {
  user: User;
  /** Portefeuille de jetons ou parrainage : chaque rubrique a son onglet. */
  view: "wallet" | "referral";
}) {
  const summary = useGetUserFinancialSummaryQuery(user.id);
  const profile = useGetCurrentUserProfileQuery();
  const canManage = isAdminRole(profile.data?.user.role);
  const canAdjust = profile.data?.user.role === 'super_admin';
  const [otpCode, setOtpCode] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [adjust, adjustmentState] = useAdjustAdminWalletMutation();
  const [attach, attachmentState] = useAttachUserReferrerMutation();
  const [direction, setDirection] = useState<"credit" | "debit" | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<WalletAdjustmentIntent | null>(null);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const busy = useRef(false);
  const storageKey = profile.data?.user.id
    ? `zwanga:admin-adjustment:${profile.data.user.id}:${user.id}`
    : null;
  const [selected, setSelected] = useState<AdminFinanceUser | null>(null);
  const [referralReason, setReferralReason] = useState("");
  const [referralPending, setReferralPending] = useState(false);
  const [referralFailure, setReferralFailure] = useState("");
  const referralBusy = useRef(false);
  const [filleulSelected, setFilleulSelected] = useState<AdminFinanceUser | null>(
    null,
  );
  const [filleulReason, setFilleulReason] = useState("");
  const [filleulPending, setFilleulPending] = useState(false);
  const [filleulFailure, setFilleulFailure] = useState("");
  const filleulBusy = useRef(false);
  const [referrerFormOpen, setReferrerFormOpen] = useState(false);
  const [filleulFormOpen, setFilleulFormOpen] = useState(false);
  useEffect(() => {
    if (!storageKey) return;
    try {
      const restored = readAdjustmentIntent(
        sessionStorage.getItem(storageKey),
        user.id,
      );
      if (restored) {
        setPending(restored);
        setDirection(restored.amount > 0 ? "credit" : "debit");
        setAmount(String(Math.abs(restored.amount)));
        setReason(restored.reason);
      }
    } catch {
      /* A blocked browser store is reported before any new mutation. */
    }
  }, [storageKey, user.id]);

  const submitAdjustment = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || !canAdjust || !storageKey || !/^\d{6}$/.test(otpCode)) return;
    const signedAmount =
      Number(amount.replace(",", ".")) * (direction === "debit" ? -1 : 1);
    const knownBalance =
      summary.data?.wallet.balance ?? Number.POSITIVE_INFINITY;
    if (!pending) {
      const error = adjustmentError(signedAmount, reason, knownBalance);
      if (error) {
        setFailure(error);
        return;
      }
      // Verrou tenu pendant la confirmation (asynchrone): un second envoi
      // creerait une autre demande et donc un second mouvement de solde.
      busy.current = true;
      const confirmed = await confirmAction(
        `${signedAmount > 0 ? "Ajouter" : "Retirer"} ${tokens(Math.abs(signedAmount))} ${signedAmount > 0 ? "à" : "de"} ${name(user)} ?`,
      );
      busy.current = false;
      if (!confirmed) return;
    }
    const intent = pending ?? {
      requestId,
      userId: user.id,
      amount: signedAmount,
      reason: reason.trim(),
    };
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(intent));
    } catch {
      setFailure(
        "Le navigateur ne permet pas de conserver la demande. Autorisez le stockage de session avant de modifier le solde.",
      );
      return;
    }
    busy.current = true;
    setPending(intent);
    setFailure("");
    setNotice("");
    try {
      await adjust({ ...intent, otpCode }).unwrap();
      sessionStorage.removeItem(storageKey);
      setRequestId(crypto.randomUUID());
      setPending(null);
      setDirection(null);
      setAmount("");
      setReason("");
      setNotice(
        `${tokens(Math.abs(intent.amount))} ${intent.amount > 0 ? "ajoutés" : "retirés"}. L’opération est enregistrée et la notification utilisateur est prise en charge par le backend.`,
      );
    } catch (error) {
      // A rejected OTP says nothing about a previous request whose reply was lost.
      if (definitiveRejection(error) && Number(getApiErrorStatus(error)) !== 403) {
        sessionStorage.removeItem(storageKey);
        setPending(null);
      }
      setFailure(
        getApiErrorMessage(
          error,
          "Confirmation indisponible. Réessayez la même opération pour vérifier son résultat sans la dupliquer.",
        ),
      );
    } finally {
      busy.current = false;
      setOtpCode('');
    }
  };

  const submitReferral = async (event: FormEvent) => {
    event.preventDefault();
    if (
      referralBusy.current ||
      !canManage ||
      !selected ||
      referralReason.trim().length < 10
    )
      return;
    referralBusy.current = true;
    if (
      !referralPending &&
      !(await confirmAction(
        `Rattacher ${name(user)} à ${name(selected)} ? Ce parrain ne pourra pas être remplacé. Le bonus de rattachement habituel sera accordé une seule fois, sans commissions rétroactives.`,
      ))
    ) {
      referralBusy.current = false;
      return;
    }
    setReferralPending(true);
    setReferralFailure("");
    setNotice("");
    try {
      const result = await attach({
        userId: user.id,
        referrerUserId: selected.id,
        reason: referralReason.trim(),
      }).unwrap();
      setReferralPending(false);
      setSelected(null);
      setReferralReason("");
      setReferrerFormOpen(false);
      setNotice(
        result.newlyAttached
          ? `Parrain rattaché. Bonus crédité au parrain : ${tokens(result.attributionBonusTokens)}.`
          : "Ce parrain était déjà rattaché ; aucun bonus supplémentaire n’a été crédité.",
      );
    } catch (error) {
      if (definitiveRejection(error)) setReferralPending(false);
      setReferralFailure(
        getApiErrorMessage(
          error,
          "Confirmation indisponible. Réessayez le même rattachement.",
        ),
      );
    } finally {
      referralBusy.current = false;
    }
  };

  const submitFilleul = async (event: FormEvent) => {
    event.preventDefault();
    if (
      filleulBusy.current ||
      !canManage ||
      !filleulSelected ||
      filleulReason.trim().length < 10
    )
      return;
    filleulBusy.current = true;
    if (
      !filleulPending &&
      !(await confirmAction(
        `Rattacher ${name(filleulSelected)} comme filleul de ${name(user)} ? Le parrain ne pourra pas être remplacé. Le bonus de rattachement habituel sera accordé une seule fois, sans commissions rétroactives.`,
      ))
    ) {
      filleulBusy.current = false;
      return;
    }
    setFilleulPending(true);
    setFilleulFailure("");
    setNotice("");
    try {
      const result = await attach({
        userId: filleulSelected.id,
        referrerUserId: user.id,
        reason: filleulReason.trim(),
      }).unwrap();
      setFilleulPending(false);
      setFilleulSelected(null);
      setFilleulReason("");
      setFilleulFormOpen(false);
      setNotice(
        result.newlyAttached
          ? `${name(filleulSelected)} est rattaché. Bonus crédité au parrain : ${tokens(result.attributionBonusTokens)}.`
          : "Ce filleul était déjà rattaché ; aucun bonus supplémentaire n’a été crédité.",
      );
    } catch (error) {
      if (definitiveRejection(error)) setFilleulPending(false);
      setFilleulFailure(
        getApiErrorMessage(
          error,
          "Confirmation indisponible. Réessayez le même rattachement.",
        ),
      );
    } finally {
      filleulBusy.current = false;
    }
  };

  if (summary.isLoading && !summary.data)
    return (
      <section className={shared.section} role="status">
        <h2>{view === "wallet" ? "Portefeuille de jetons" : "Parrainage"}</h2>
        <p className={shared.mutedText}>Chargement…</p>
      </section>
    );
  const wallet = summary.data?.wallet;
  const referral = summary.data?.referral;
  const invalid =
    !pending &&
    adjustmentError(
      Number(amount.replace(",", ".")) * (direction === "debit" ? -1 : 1),
      reason,
      wallet?.balance ?? Number.POSITIVE_INFINITY,
    );
  const loadError = summary.error ? (
    <div role="alert" className={styles.error}>
      <p>
        {getApiErrorMessage(
          summary.error,
          "Impossible de charger les informations financières.",
        )}
      </p>
      <button
        type="button"
        className={shared.secondaryButton}
        onClick={() => summary.refetch()}
      >
        Réessayer
      </button>
    </div>
  ) : null;
  const noticeBlock = notice ? (
    <p role="status" className={styles.message}>
      {notice}
    </p>
  ) : null;

  if (view === "wallet")
    return (
      <section className={shared.section} aria-labelledby="user-wallet-heading">
        <div className={styles.header}>
          <div>
            <h2 id="user-wallet-heading">Portefeuille de jetons</h2>
            <p className={styles.muted}>
              Les jetons servent à payer dans l’application. Une partie peut
              être convertie en argent par l’utilisateur.
            </p>
          </div>
          {canAdjust && !direction && (
            <div className={styles.actions}>
              <button
                type="button"
                className={shared.primaryButton}
                onClick={() => {
                  setDirection("credit");
                  setFailure("");
                }}
              >
                Ajouter des jetons
              </button>
              <button
                type="button"
                className={shared.dangerButton}
                disabled={!!wallet && wallet.balance <= 0}
                onClick={() => {
                  setDirection("debit");
                  setFailure("");
                }}
              >
                Retirer des jetons
              </button>
            </div>
          )}
        </div>
        {wallet ? (
          <div className={styles.balances}>
            <div className={styles.balanceCard}>
              <span>Solde total</span>
              <strong className={styles.balance}>{tokens(wallet.balance)}</strong>
            </div>
            <div className={styles.balanceCard}>
              <span>Convertible en argent</span>
              <strong>{tokens(wallet.account?.withdrawableBalance ?? 0)}</strong>
            </div>
            <div className={styles.balanceCard}>
              <span>Bloqué pour un retrait en cours</span>
              <strong>{tokens(wallet.account?.reservedWithdrawalBalance ?? 0)}</strong>
            </div>
          </div>
        ) : (
          !summary.error && <p className={styles.muted}>Solde non chargé.</p>
        )}
        {!canAdjust && (
          <p className={styles.muted}>
            Seul le super administrateur peut ajouter ou retirer des jetons, avec confirmation SMS.
          </p>
        )}
        {loadError}
        {wallet?.account?.withdrawalsBlocked && (
          <p role="alert" className={styles.message}>
            Ce portefeuille est en vérification : l’utilisateur ne peut pas
            convertir ses jetons en argent. Un administrateur peut tout de
            même en enlever.
          </p>
        )}
        {noticeBlock}
        {direction && canAdjust && (
          <form className={styles.form} onSubmit={submitAdjustment}>
            <h3>
              {direction === "credit"
                ? "Ajouter des jetons"
                : "Retirer des jetons"}{" "}
              — {name(user)}
            </h3>
            <p className={styles.muted}>
              {direction === "credit"
                ? "Les jetons ajoutés manuellement sont utilisables dans l’application, mais ne sont pas convertibles en argent."
                : "Le retrait est définitif après confirmation. Il ne peut pas dépasser le solde disponible ni toucher les jetons bloqués pour un retrait. Il reste possible même si l’utilisateur ne peut plus convertir ses jetons en argent."}
            </p>
            {pending && (
              <p className={styles.message}>
                Une demande est conservée pour vérification. Réessayez cette
                même opération : son identifiant empêche un deuxième ajustement.
              </p>
            )}
            <label className={styles.field}>
              Nombre de jetons
              <input
                type="number"
                min="0.01"
                max="1000000"
                step="0.01"
                required
                value={amount}
                disabled={!!pending || adjustmentState.isLoading}
                onChange={(event) => { setAmount(event.target.value); setOtpCode(''); }}
              />
            </label>
            <label className={styles.field}>
              Motif (obligatoire, 10 caractères minimum)
              <textarea
                minLength={10}
                maxLength={400}
                required
                value={reason}
                disabled={!!pending || adjustmentState.isLoading}
                onChange={(event) => { setReason(event.target.value); setOtpCode(''); }}
                placeholder="Correction, geste commercial, référence du ticket…"
              />
            </label>
            {failure && (
              <p role="alert" className={styles.error}>
                {failure}
              </p>
            )}
            {invalid && amount && <p className={styles.muted}>{invalid}</p>}
            <FinanceOtpConfirmation intent={{ action: 'wallet_adjustment', targetId: user.id,
              payload: { requestId: pending?.requestId ?? requestId,
                amount: pending?.amount ?? Number(amount.replace(',', '.')) * (direction === 'debit' ? -1 : 1),
                reason: pending?.reason ?? reason.trim() } }}
              code={otpCode} onCode={setOtpCode} disabled={!!invalid || adjustmentState.isLoading || !storageKey} />
            <div className={styles.actions}>
              <button
                className={
                  direction === "debit" ? shared.dangerButton : shared.primaryButton
                }
                disabled={!!invalid || adjustmentState.isLoading || !storageKey || !/^\d{6}$/.test(otpCode)}
              >
                {adjustmentState.isLoading
                  ? "Enregistrement…"
                  : pending
                    ? "Vérifier / réessayer la même opération"
                    : direction === "debit"
                      ? "Retirer les jetons"
                      : "Ajouter les jetons"}
              </button>
              {!pending && (
                <button
                  type="button"
                  className={shared.secondaryButton}
                  onClick={() => {
                    setDirection(null);
                    setAmount("");
                    setReason("");
                    setFailure("");
                  }}
                >
                  Annuler
                </button>
              )}
            </div>
          </form>
        )}
        {wallet && <h3>Derniers mouvements</h3>}
        {wallet && wallet.entries.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Opération</th>
                  <th>Mouvement</th>
                  <th>Solde après</th>
                </tr>
              </thead>
              <tbody>
                {wallet.entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{date(entry.createdAt)}</td>
                    <td>{entry.description || financeLabel(entry.type)}</td>
                    <td
                      className={
                        entry.amount > 0 ? detailStyles.credit : detailStyles.debit
                      }
                    >
                      {entry.amount > 0 ? "+" : ""}
                      {tokens(entry.amount)}
                    </td>
                    <td>{tokens(entry.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={styles.muted}>
              Les 20 derniers mouvements sont affichés. L’historique complet
              reste disponible dans la rubrique Jetons du menu.
            </p>
          </div>
        ) : wallet ? (
          <p className={styles.muted}>Aucun mouvement enregistré.</p>
        ) : null}
      </section>
    );

  const canAttachReferrer = canManage && referral?.canAttach !== false;
  const showReferrerForm = canAttachReferrer && (referrerFormOpen || referralPending);
  const showFilleulForm = canManage && (filleulFormOpen || filleulPending);
  return (
    <section className={shared.section} aria-labelledby="user-referrer-heading">
      <div>
        <h2 id="user-referrer-heading">Parrainage</h2>
        <p className={styles.muted}>
          Rattacher quelqu’un à un parrain ne déplace pas ses jetons et ne crée
          aucune commission sur ses anciens paiements.
        </p>
      </div>
      {loadError}
      {noticeBlock}

      <div className={styles.referrerCard}>
        <span className={styles.cardLabel}>Parrain de {name(user)}</span>
        {referral?.referrer ? (
          <p>
            <a
              className={shared.textLink}
              href={`/users?fiche=${encodeURIComponent(referral.referrer.id)}`}
            >
              {name(referral.referrer)}
            </a>{" "}
            · {referral.referrer.phone ?? referral.referrer.email}
            {referral.referredAt && <> · depuis le {date(referral.referredAt)}</>}
          </p>
        ) : summary.error ? (
          <p className={styles.muted}>
            Le parrain actuel n’a pas pu être chargé. Le rattachement reste
            proposé : le serveur le refuse si un parrain existe déjà.
          </p>
        ) : (
          <p>Aucun parrain.</p>
        )}
        {canAttachReferrer && !showReferrerForm && !referral?.referrer && (
          <div className={styles.actions}>
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={() => setReferrerFormOpen(true)}
            >
              Rattacher à un parrain
            </button>
          </div>
        )}
      </div>

      {showReferrerForm && (
        <form className={styles.form} onSubmit={submitReferral}>
          <h3>Rattacher {name(user)} à un parrain</h3>
          <UserSearchField
            label="Rechercher le parrain"
            selected={selected}
            onSelect={setSelected}
            excludeId={user.id}
            disabled={referralPending}
          />
          <label className={styles.field}>
            Motif du rattachement (10 caractères minimum)
            <textarea
              minLength={10}
              maxLength={300}
              required
              disabled={referralPending}
              value={referralReason}
              onChange={(event) => setReferralReason(event.target.value)}
            />
          </label>
          <p className={styles.muted}>
            Le bonus de rattachement habituel sera crédité au parrain une
            seule fois. Un parrain ne peut plus être remplacé ensuite.
          </p>
          {referralPending && !attachmentState.isLoading && (
            <p className={styles.message}>
              Résultat à confirmer : réessayez le même rattachement.
            </p>
          )}
          {referralFailure && (
            <p role="alert" className={styles.error}>
              {referralFailure}
            </p>
          )}
          <div className={styles.actions}>
            <button
              className={shared.primaryButton}
              disabled={
                !selected ||
                referralReason.trim().length < 10 ||
                attachmentState.isLoading
              }
            >
              {attachmentState.isLoading
                ? "Rattachement…"
                : referralPending
                  ? "Vérifier / réessayer le rattachement"
                  : "Confirmer le parrain"}
            </button>
            {!referralPending && (
              <button
                type="button"
                className={shared.secondaryButton}
                onClick={() => {
                  setReferrerFormOpen(false);
                  setSelected(null);
                  setReferralReason("");
                  setReferralFailure("");
                }}
              >
                Annuler
              </button>
            )}
          </div>
        </form>
      )}

      {canManage && !showFilleulForm && (
        <div className={styles.actions}>
          <button
            type="button"
            className={shared.primaryButton}
            onClick={() => setFilleulFormOpen(true)}
          >
            Ajouter un filleul
          </button>
        </div>
      )}
      {!canManage && (
        <p className={styles.muted}>
          Seuls les administrateurs peuvent rattacher un parrain ou un filleul.
        </p>
      )}

      {showFilleulForm && (
        <form className={styles.form} onSubmit={submitFilleul}>
          <h3>Ajouter un filleul à {name(user)}</h3>
          <UserSearchField
            label="Rechercher le filleul"
            selected={filleulSelected}
            onSelect={setFilleulSelected}
            excludeId={user.id}
            disabled={filleulPending}
          />
          <label className={styles.field}>
            Motif du rattachement (10 caractères minimum)
            <textarea
              minLength={10}
              maxLength={300}
              required
              disabled={filleulPending}
              value={filleulReason}
              onChange={(event) => setFilleulReason(event.target.value)}
            />
          </label>
          <p className={styles.muted}>
            {name(user)} devient le parrain. Le bonus habituel lui est crédité
            une seule fois. Un filleul qui a déjà un parrain ne peut pas être
            déplacé.
          </p>
          {filleulPending && !attachmentState.isLoading && (
            <p className={styles.message}>
              Résultat à confirmer : réessayez le même rattachement.
            </p>
          )}
          {filleulFailure && (
            <p role="alert" className={styles.error}>
              {filleulFailure}
            </p>
          )}
          <div className={styles.actions}>
            <button
              className={shared.primaryButton}
              disabled={
                !filleulSelected ||
                filleulReason.trim().length < 10 ||
                attachmentState.isLoading
              }
            >
              {attachmentState.isLoading && filleulPending
                ? "Rattachement…"
                : filleulPending
                  ? "Vérifier / réessayer le rattachement"
                  : "Confirmer le filleul"}
            </button>
            {!filleulPending && (
              <button
                type="button"
                className={shared.secondaryButton}
                onClick={() => {
                  setFilleulFormOpen(false);
                  setFilleulSelected(null);
                  setFilleulReason("");
                  setFilleulFailure("");
                }}
              >
                Annuler
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
