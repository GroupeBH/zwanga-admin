"use client";

import { useRef } from "react";
import { AlertTriangle, Wand2 } from "lucide-react";

import type { SmsServiceStatus } from "@/lib/features/smsMarketing/smsMarketingApi";
import {
  gsmReplacement,
  renderSms,
  smsLength,
  unknownPlaceholders,
  withOptOut,
  worstCaseLength,
} from "@/lib/features/smsMarketing/smsText";

import shared from "../styles/page.module.css";
import styles from "./sms.module.css";

/** Au-delà, un message coûte cher et se lit mal : le serveur refuse plus de 4 SMS. */
export const MAX_SEGMENTS = 4;
/** La limite donnée par le serveur l'emporte (1 tant que les messages longs ne sont pas confirmés). */
export const maxSegmentsOf = (status: Pick<SmsServiceStatus, "maxSegments">) => status.maxSegments ?? MAX_SEGMENTS;

const visibleChar = (char: string) => (char === " " || char === " " || char === " " ? "espace insécable" : char);

/**
 * Le texte du SMS, avec ce qui compte pour l'équipe : combien de SMS seront
 * facturés par personne, pourquoi, et à quoi il ressemblera sur un téléphone.
 */
export function MessageComposer({
  value,
  onChange,
  status,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  status: SmsServiceStatus;
  disabled?: boolean;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const suffix = status.optOut.suffixExample;
  const sent = withOptOut(value, suffix);
  const length = smsLength(sent);
  const worst = worstCaseLength(value, status.placeholders, suffix);
  const unknown = unknownPlaceholders(value, status.placeholders);
  const fix = gsmReplacement(value);
  const examples = Object.fromEntries(status.placeholders.map((item) => [item.key, item.example]));
  const preview = renderSms(sent, examples);
  const max = maxSegmentsOf(status);

  const insert = (key: string) => {
    const field = area.current;
    const token = `{${key}}`;
    if (!field) return onChange(value + token);
    const start = field.selectionStart ?? value.length;
    const end = field.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + token.length, start + token.length);
    });
  };

  return (
    <div className={styles.composer}>
      <div className={styles.composerMain}>
        <label className={shared.filterField} htmlFor="sms-message">
          <span className={shared.filterLabel}>Message</span>
        </label>
        <textarea
          id="sms-message"
          ref={area}
          className={styles.textarea}
          rows={6}
          value={value}
          disabled={disabled}
          placeholder="Bonjour {prenom}, profitez de -20 % sur votre prochain trajet Zwanga ce week-end !"
          onChange={(event) => onChange(event.target.value)}
          aria-describedby="sms-counter"
        />
        {status.placeholders.length ? (
          <div className={styles.placeholders}>
            <span className={styles.muted}>Personnaliser :</span>
            {status.placeholders.map((item) => (
              <button key={item.key} type="button" className={styles.chip} disabled={disabled} onClick={() => insert(item.key)} title={`Insère {${item.key}}, par exemple « ${item.example} »`}>
                + {item.label}
              </button>
            ))}
          </div>
        ) : null}

        <p id="sms-counter" className={`${styles.counter} ${length.segments > max ? styles.counterOver : ""}`} aria-live="polite">
          <strong>
            {length.segments} SMS par personne
          </strong>
          <span>
            {length.units} caractère{length.units > 1 ? "s" : ""}, mention de désinscription comprise · encore {length.remaining} avant le SMS suivant
          </span>
          {worst.segments > length.segments ? (
            <span>Jusqu’à {worst.segments} SMS pour les prénoms les plus longs.</span>
          ) : null}
        </p>

        {length.segments > max ? (
          <p role="alert" className={styles.alert}>
            Le message est trop long : {max} SMS au plus par personne. Raccourcissez-le.
          </p>
        ) : null}

        {length.encoding === "unicode" ? (
          <div className={styles.warning} role="status">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>
              Certains caractères ({length.unicodeChars.slice(0, 6).map(visibleChar).join(" ")}
              {length.unicodeChars.length > 6 ? "…" : ""}) obligent à envoyer en Unicode : 70 caractères par SMS au lieu de 160,
              donc un coût plus élevé.
            </span>
            {fix.changed ? (
              <button type="button" className={shared.secondaryButton} disabled={disabled} onClick={() => onChange(fix.text)}>
                <Wand2 size={14} aria-hidden="true" />
                {fix.remaining.length ? "Remplacer ce qui peut l’être" : "Remplacer par des caractères simples"}
              </button>
            ) : null}
          </div>
        ) : null}

        {unknown.length ? (
          <p role="alert" className={styles.alert}>
            {unknown.map((key) => `{${key}}`).join(", ")} n’est pas un champ connu : il partirait tel quel. Utilisez les boutons
            « Personnaliser ».
          </p>
        ) : null}
      </div>

      <figure className={styles.phone} aria-label="Aperçu sur un téléphone">
        <figcaption>Aperçu</figcaption>
        <div className={styles.phoneScreen}>
          <span className={styles.phoneSender}>{status.senderId ?? "Zwanga"}</span>
          <p className={styles.bubble}>{preview.trim() ? preview : <span className={styles.muted}>Votre message apparaîtra ici.</span>}</p>
        </div>
        <p className={styles.muted}>
          Exemple avec {status.placeholders.map((item) => `${item.label.toLowerCase()} « ${item.example} »`).join(", ") || "un destinataire fictif"}.
          La mention de désinscription est ajoutée automatiquement.
        </p>
      </figure>
    </div>
  );
}
