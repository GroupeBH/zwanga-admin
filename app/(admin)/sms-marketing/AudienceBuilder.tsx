"use client";
import { canAccessMarketing, isMarketingManager } from "@/lib/features/auth/adminRoles";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { TargetFields } from "../marketing/TargetFields";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, Users } from "lucide-react";

import {
  useEstimateSmsAudienceMutation,
  type SmsAudience,
  type SmsAudienceEstimate,
  type SmsKycFilter,
  type SmsProFilter,
  type SmsRole,
  type SmsTripsFilter,
} from "@/lib/features/smsMarketing/smsMarketingApi";
import { costLabel, describeAudience, parsePhoneList } from "@/lib/features/smsMarketing/smsPresentation";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";

import shared from "../styles/page.module.css";
import styles from "./sms.module.css";

const ROLES: { value: SmsRole[]; label: string }[] = [
  { value: [], label: "Tout le monde" },
  { value: ["passenger"], label: "Passagers" },
  { value: ["driver"], label: "Conducteurs" },
];
const ACTIVITY = [
  { id: "any", label: "Peu importe" },
  { id: "active", label: "Actifs récemment" },
  { id: "inactive", label: "Inactifs à relancer" },
] as const;
const EXCLUDED_LABEL: Record<keyof SmsAudienceEstimate["excluded"], string> = {
  optedOut: "se sont désinscrits",
  frequencyCap: "ont déjà reçu un SMS marketing récemment",
  unverifiedPhone: "n’ont pas de numéro vérifié",
  noPhone: "n’ont pas de numéro",
  invalidPhone: "ont un numéro invalide",
  inactiveAccount: "ont un compte suspendu ou fermé",
  duplicates: "sont en double",
  unknownPhones: "numéros ne correspondent à aucun compte Zwanga",
};

const sameRoles = (a: SmsRole[], b: SmsRole[]) => a.length === b.length && a.every((role) => b.includes(role));

/**
 * L'audience d'une campagne : des critères simples, ou une liste nominative.
 * Le nombre de destinataires vient toujours du serveur, qui applique les
 * désinscriptions et le plafond de fréquence.
 */
export function AudienceBuilder({
  audience,
  onChange,
  message,
  frequencyCapDays,
  maxRecipients,
  disabled,
  onEstimate,
}: {
  audience: SmsAudience;
  onChange: (audience: SmsAudience) => void;
  message: string;
  frequencyCapDays: number;
  maxRecipients: number;
  disabled?: boolean;
  onEstimate: (estimate: SmsAudienceEstimate | null) => void;
}) {
  const {data:profile}=useGetCurrentUserProfileQuery();
  const manager=isMarketingManager(profile?.user.role);
  const showSegments=canAccessMarketing(profile?.user.role);
  const [estimate, { data, error, isLoading, reset }] = useEstimateSmsAudienceMutation();
  const [listText, setListText] = useState(() => audience.phones?.join("\n") ?? "");
  const phonesKey = JSON.stringify(audience.phones ?? null);
  const appliedPhonesKey = useRef(phonesKey);
  // Hydrater une liste chargée après le premier rendu. Une frappe locale conserve
  // son texte brut (numéro incomplet, séparateurs) quand le parent la répercute.
  useEffect(() => {
    if (appliedPhonesKey.current === phonesKey) return;
    appliedPhonesKey.current = phonesKey;
    if (audience.phones) setListText(audience.phones.join("\n"));
  }, [phonesKey, audience.phones]);
  const mode = !manager && audience.phones ? "list" : "criteria";
  const parsed = parsePhoneList(listText);
  const activity = audience.inactiveForDays ? "inactive" : audience.activeWithinDays ? "active" : "any";
  const set = (patch: Partial<SmsAudience>) => {
    if ("phones" in patch) appliedPhonesKey.current = JSON.stringify(patch.phones ?? null);
    onChange({ ...audience, ...patch });
  };
  const report = useRef(onEstimate);
  report.current = onEstimate;

  // Le compte suit l'audience et le message (le coût dépend des prénoms) ;
  // une seconde de pause évite un calcul par frappe.
  const key = JSON.stringify({ audience, message });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    reset();
    report.current(null);
    const timer = setTimeout(() => {
      estimate({ audience, message })
        .unwrap()
        .then((result) => { if (active) report.current(result); })
        .catch(() => { if (active) report.current(null); });
    }, 1000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, retry]);

  const current = data && !isLoading ? data : null;
  const excluded = current
    ? (Object.entries(current.excluded) as [keyof SmsAudienceEstimate["excluded"], number][]).filter(([, count]) => count > 0)
    : [];

  return (
    <div className={styles.audience}>
      {!manager && <div className={styles.modes} role="radiogroup" aria-label="Façon de choisir les destinataires">
        <button type="button" role="radio" aria-checked={mode === "criteria"} className={styles.chip} disabled={disabled} onClick={() => set({ phones: null })}>
          Selon des critères
        </button>
        <button type="button" role="radio" aria-checked={mode === "list"} className={styles.chip} disabled={disabled} onClick={() => set({ phones: parsed.valid,segment:undefined,zoneId:undefined,controlPercent:undefined,experimentId:undefined })}>
          Liste de numéros
        </button>
      </div>}

      {mode==="criteria" && showSegments && <>
        <TargetFields value={audience} change={set} disabled={disabled}/>
        <label className={shared.filterField}>
          <span className={shared.filterLabel}>Groupe témoin sans SMS</span>
          <select value={audience.controlPercent??0} disabled={disabled} onChange={event=>{
            const percent=Number(event.target.value);
            set({controlPercent:percent||undefined,experimentId:percent?audience.experimentId??crypto.randomUUID():undefined});
          }}>
            <option value={0}>Sans groupe témoin</option>
            {Array.from({length:50},(_,i)=><option key={i} value={i+1}>{i+1} %</option>)}
          </select>
        </label>
      </>}
      {mode === "criteria" ? (
        <div className={styles.criteria}>
          <fieldset className={styles.fieldset}>
            <legend>Qui ?</legend>
            <div className={styles.chips}>
              {ROLES.map((item) => (
                <button key={item.label} type="button" role="radio" aria-checked={sameRoles(audience.roles, item.value)} className={styles.chip} disabled={disabled} onClick={() => set({ roles: item.value, ...(item.value[0] === "passenger" ? { proSubscription: "any" as SmsProFilter } : {}) })}>
                  {item.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend>Activité dans l’application</legend>
            <div className={styles.chips}>
              {ACTIVITY.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={activity === item.id}
                  className={styles.chip}
                  disabled={disabled}
                  onClick={() => set({ activeWithinDays: item.id === "active" ? 30 : null, inactiveForDays: item.id === "inactive" ? 30 : null })}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {activity !== "any" ? (
              <label className={styles.inline}>
                {activity === "active" ? "Connectés dans les" : "Sans connexion depuis"}
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={(activity === "active" ? audience.activeWithinDays : audience.inactiveForDays) ?? 30}
                  disabled={disabled}
                  onChange={(event) => {
                    const days = Math.min(365, Math.max(1, Number(event.target.value) || 1));
                    set(activity === "active" ? { activeWithinDays: days } : { inactiveForDays: days });
                  }}
                />
                {activity === "active" ? "derniers jours" : "jours"}
              </label>
            ) : null}
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend>Inscription</legend>
            <div className={shared.toolbar}>
              <label className={shared.filterField}>
                <span className={shared.filterLabel}>Depuis le</span>
                <input type="date" value={audience.signedUpFrom ?? ""} max={audience.signedUpTo ?? undefined} disabled={disabled} onChange={(event) => set({ signedUpFrom: event.target.value || null })} />
              </label>
              <label className={shared.filterField}>
                <span className={shared.filterLabel}>Jusqu’au</span>
                <input type="date" value={audience.signedUpTo ?? ""} min={audience.signedUpFrom ?? undefined} disabled={disabled} onChange={(event) => set({ signedUpTo: event.target.value || null })} />
              </label>
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend>Autres critères</legend>
            <div className={shared.toolbar}>
              <label className={shared.filterField}>
                <span className={shared.filterLabel}>Trajets</span>
                <select value={audience.trips} disabled={disabled} onChange={(event) => set({ trips: event.target.value as SmsTripsFilter })}>
                  <option value="any">Peu importe</option>
                  <option value="none">Aucun trajet encore</option>
                  <option value="atLeastOne">Au moins un trajet</option>
                </select>
              </label>
              <label className={shared.filterField}>
                <span className={shared.filterLabel}>Identité (KYC)</span>
                <select value={audience.kyc} disabled={disabled} onChange={(event) => set({ kyc: event.target.value as SmsKycFilter })}>
                  <option value="any">Peu importe</option>
                  <option value="approved">Vérifiée</option>
                  <option value="pending">En attente de vérification</option>
                </select>
              </label>
              {!sameRoles(audience.roles, ["passenger"]) ? (
                <label className={shared.filterField}>
                  <span className={shared.filterLabel}>Abonnement Pro (conducteurs)</span>
                  <select value={audience.proSubscription} disabled={disabled} onChange={(event) => set({ proSubscription: event.target.value as SmsProFilter })}>
                    <option value="any">Peu importe</option>
                    <option value="active">Abonnés en cours</option>
                    <option value="none">Sans abonnement</option>
                  </select>
                </label>
              ) : null}
            </div>
            <label className={shared.checkboxRow}>
              <input type="checkbox" checked={audience.phoneVerifiedOnly} disabled={disabled || manager} onChange={(event) => set({ phoneVerifiedOnly: event.target.checked })} />
              <span>Seulement les numéros vérifiés par code SMS (recommandé : évite de payer des SMS vers des numéros faux)</span>
            </label>
          </fieldset>
        </div>
      ) : (
        <div className={styles.criteria}>
          <label className={shared.filterField} htmlFor="sms-phones">
            <span className={shared.filterLabel}>Numéros, un par ligne</span>
          </label>
          <textarea
            id="sms-phones"
            className={styles.textarea}
            rows={6}
            value={listText}
            disabled={disabled}
            placeholder={"0812345678\n+243 97 123 4567"}
            onChange={(event) => {
              setListText(event.target.value);
              set({ phones: parsePhoneList(event.target.value).valid });
            }}
          />
          <p className={styles.muted}>
            {parsed.valid.length.toLocaleString("fr-FR")} numéro{parsed.valid.length > 1 ? "s" : ""} reconnu{parsed.valid.length > 1 ? "s" : ""}
            {parsed.invalid.length ? ` · ${parsed.invalid.length} ligne${parsed.invalid.length > 1 ? "s" : ""} ignorée${parsed.invalid.length > 1 ? "s" : ""} (${parsed.invalid.slice(0, 3).join(", ")}${parsed.invalid.length > 3 ? "…" : ""})` : ""}.
            Seuls les numéros de comptes Zwanga reçoivent le SMS ; les désinscrits restent exclus.
          </p>
        </div>
      )}

      <section className={styles.estimate} aria-live="polite" aria-busy={isLoading}>
        <Users size={20} aria-hidden="true" />
        <div>
          <p className={styles.estimateTitle}>
            {current ? (
              <>
                <strong>{current.recipients.toLocaleString("fr-FR")}</strong> destinataire{current.recipients > 1 ? "s" : ""}
                {current.controlRecipients!=null && <span> · {current.controlRecipients} comptes témoins sans SMS</span>}
                {current.segments ? <span className={styles.muted}> · {costLabel(current.segments, current.credits)}</span> : null}
              </>
            ) : isLoading ? (
              "Calcul de l’audience…"
            ) : error ? (
              getApiErrorMessage(error, "L’audience n’a pas pu être calculée.")
            ) : (
              "Calcul de l’audience…"
            )}
          </p>
          <p className={styles.muted}>{describeAudience(audience)}</p>
          {current && current.recipients > maxRecipients ? (
            <p role="alert" className={styles.alertText}>
              C’est plus que le maximum autorisé par campagne ({maxRecipients.toLocaleString("fr-FR")}) : précisez les critères.
            </p>
          ) : null}
          {excluded.length ? (
            <details className={styles.excluded}>
              <summary>
                {excluded.reduce((sum, [, count]) => sum + count, 0).toLocaleString("fr-FR")} personne(s) écartée(s) automatiquement
              </summary>
              <ul>
                {excluded.map(([key, count]) => (
                  <li key={key}>
                    {count.toLocaleString("fr-FR")} {EXCLUDED_LABEL[key]}
                    {key === "frequencyCap" ? ` (moins de ${frequencyCapDays} jours)` : ""}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
        {error ? (
          <button type="button" className={shared.secondaryButton} onClick={() => setRetry(value => value + 1)}>
            <RefreshCw size={14} aria-hidden="true" /> Recalculer
          </button>
        ) : null}
      </section>
    </div>
  );
}
