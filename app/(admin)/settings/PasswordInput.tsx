"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

import styles from "./settings.module.css";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "id"> & {
  readonly label: string;
  readonly hint?: string;
};

/* Champ mot de passe avec un bouton pour vérifier la saisie : le bouton reste
   hors du <label>, sinon son nom s'ajouterait à celui du champ. */
export default function PasswordInput({ label, hint, ...input }: Props) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const hintId = `${id}-hint`;

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <span className={styles.passwordField}>
        <input
          {...input}
          id={id}
          type={visible ? "text" : "password"}
          aria-describedby={hint ? hintId : undefined}
        />
        <button
          type="button"
          className={styles.revealButton}
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
        >
          {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
        </button>
      </span>
      {hint ? (
        <small id={hintId} className={styles.fieldHint}>
          {hint}
        </small>
      ) : null}
    </div>
  );
}
