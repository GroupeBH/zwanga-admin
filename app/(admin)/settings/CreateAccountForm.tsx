"use client";

import { FormEvent, useState } from "react";
import { CircleAlert, Info } from "lucide-react";

import type { AdminAccount } from "@/lib/features/admin/types";
import type { CreateAdminAccountPayload } from "@/lib/features/users/usersApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";

import shared from "../styles/page.module.css";
import PasswordInput from "./PasswordInput";
import { MIN_PASSWORD_LENGTH, ROLE_INFO, type CreatableRole } from "./settingsModel";
import styles from "./settings.module.css";

type CreateTrigger = (payload: CreateAdminAccountPayload) => { unwrap: () => Promise<AdminAccount> };

const emptyForm = (role: CreatableRole) => ({
  phone: "",
  firstName: "",
  lastName: "",
  defaultPassword: "",
  role,
});

/* Formulaire commun : dans une fenêtre pour le super admin, en carte pour
   l'admin qui ne crée que des marketeurs. La mutation vient du parent, qui
   doit savoir qu'un envoi est en cours pour bloquer la fermeture. */
export default function CreateAccountForm({
  roles,
  create,
  busy,
  onCreated,
  onCancel,
}: {
  readonly roles: readonly CreatableRole[];
  readonly create: CreateTrigger;
  readonly busy: boolean;
  readonly onCreated: (account: AdminAccount) => void;
  readonly onCancel?: () => void;
}) {
  const [form, setForm] = useState(() => emptyForm(roles[0]));
  const [error, setError] = useState<string | null>(null);
  const chooseRole = roles.length > 1;

  const update = (field: keyof ReturnType<typeof emptyForm>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const payload: CreateAdminAccountPayload = {
      phone: form.phone.trim(),
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      defaultPassword: form.defaultPassword.trim(),
      role: roles.includes(form.role) ? form.role : roles[0],
    };

    if (payload.defaultPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Le mot de passe temporaire doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`);
      return;
    }

    try {
      const created = await create(payload).unwrap();
      setForm(emptyForm(roles[0]));
      onCreated(created);
    } catch (caught) {
      setError(getApiErrorMessage(caught, "Création du compte impossible."));
    }
  };

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      {chooseRole ? (
        <fieldset className={styles.roleOptions} disabled={busy}>
          <legend>Rôle du compte</legend>
          {roles.map((role) => {
            const info = ROLE_INFO[role];
            const Icon = info.icon;
            return (
              <label key={role} className={styles.roleOption}>
                <span className={styles.roleIcon} data-tone={info.tone}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className={styles.roleOptionText}>
                  <strong>{info.label}</strong>
                  <small>{info.scope}</small>
                </span>
                <input
                  type="radio"
                  name="new-account-role"
                  value={role}
                  checked={form.role === role}
                  onChange={() => update("role", role)}
                />
              </label>
            );
          })}
        </fieldset>
      ) : (
        <p className={styles.tip}>
          <Info size={16} aria-hidden="true" />
          <span>
            Ce compte aura le rôle {ROLE_INFO[roles[0]].label.toLocaleLowerCase("fr")} :{" "}
            {ROLE_INFO[roles[0]].scope.toLocaleLowerCase("fr")}
          </span>
        </p>
      )}

      {form.role === "marketing_manager" ? (
        <p className={styles.tip}>
          <Info size={16} aria-hidden="true" />
          <span>
            Utilisez un numéro libre. Le plafond SMS partagé se règle dans Pilotage marketing,
            onglet Budget et journal.
          </span>
        </p>
      ) : null}

      <label className={styles.field}>
        Téléphone
        <input
          type="tel"
          placeholder="+243 000 000 000"
          value={form.phone}
          onChange={(event) => update("phone", event.target.value)}
          autoComplete="off"
          disabled={busy}
          required
        />
      </label>

      <div className={styles.fieldRow}>
        <label className={styles.field}>
          Prénom
          <input
            type="text"
            value={form.firstName}
            onChange={(event) => update("firstName", event.target.value)}
            autoComplete="off"
            maxLength={100}
            disabled={busy}
            required
          />
        </label>
        <label className={styles.field}>
          Nom
          <input
            type="text"
            value={form.lastName}
            onChange={(event) => update("lastName", event.target.value)}
            autoComplete="off"
            maxLength={100}
            disabled={busy}
            required
          />
        </label>
      </div>

      <PasswordInput
        label="Mot de passe temporaire"
        hint={`${MIN_PASSWORD_LENGTH} caractères minimum. La personne devra le changer à sa première connexion.`}
        value={form.defaultPassword}
        onChange={(event) => update("defaultPassword", event.target.value)}
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        maxLength={128}
        disabled={busy}
        required
      />

      <p className={styles.tip}>
        <Info size={16} aria-hidden="true" />
        <span>
          Transmettez ce mot de passe en dehors de l’application, par exemple de vive voix. Zwanga
          ne le réaffichera plus après la création.
        </span>
      </p>

      {error ? (
        <p className={`${styles.message} ${styles.messageError}`} role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          {error}
        </p>
      ) : null}

      <div className={onCancel ? styles.dialogFooter : styles.formFooter}>
        {onCancel ? (
          <button type="button" className={shared.secondaryButton} onClick={onCancel} disabled={busy}>
            Annuler
          </button>
        ) : null}
        <button className={shared.primaryButton} type="submit" disabled={busy}>
          {busy ? "Création…" : "Créer le compte"}
        </button>
      </div>
    </form>
  );
}
