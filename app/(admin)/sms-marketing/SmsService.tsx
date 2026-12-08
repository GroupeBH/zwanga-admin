"use client";

import type { SmsServiceStatus } from "@/lib/features/smsMarketing/smsMarketingApi";
import { formatKinshasa } from "@/lib/features/smsMarketing/smsPresentation";
import { StatusBadge } from "@/app/components/charts/DataCharts";

import shared from "../styles/page.module.css";
import styles from "./sms.module.css";

const PERMISSION_LABEL: Record<string, string> = {
  "sms.read": "Consulter les campagnes",
  "sms.write": "Préparer et tester des campagnes",
  "sms.send": "Envoyer des campagnes",
  "sms.optouts.manage": "Gérer les désinscriptions",
};

/** Les règles appliquées par le serveur, pour que l'équipe sache à quoi s'attendre. */
export function SmsService({ status }: { status: SmsServiceStatus }) {
  const ready = status.enabled && status.configured;
  return (
    <section className={shared.section} aria-labelledby="service-title">
      <div className={styles.detailHead}>
        <div>
          <h2 id="service-title">Service d’envoi</h2>
          <p className={styles.muted}>Les SMS partent par Mobishastra, le même fournisseur que les codes de connexion.</p>
        </div>
        <StatusBadge tone={ready ? "good" : "critical"}>
          {!status.enabled ? "Désactivé sur le serveur" : !status.configured ? "Connexion à configurer" : "Opérationnel"}
        </StatusBadge>
      </div>
      <dl className={styles.facts}>
        <div><dt>Nom d’expéditeur</dt><dd>{status.senderId ?? "—"}</dd></div>
        <div>
          <dt>Crédit SMS restant</dt>
          <dd>
            {status.credits.balance !== null ? status.credits.balance.toLocaleString("fr-FR") : "Non communiqué"}
            {status.credits.checkedAt ? <span className={styles.cellSub}>Vérifié le {formatKinshasa(status.credits.checkedAt)}</span> : null}
          </dd>
        </div>
        <div><dt>Heures d’envoi</dt><dd>De {status.sendingWindow.start} à {status.sendingWindow.end} (Kinshasa)</dd></div>
        <div><dt>Fréquence maximale</dt><dd>1 SMS promotionnel par personne tous les {status.frequencyCapDays} jours</dd></div>
        <div><dt>Taille maximale d’une campagne</dt><dd>{status.maxRecipientsPerCampaign.toLocaleString("fr-FR")} destinataires</dd></div>
        <div><dt>Mention ajoutée à chaque SMS</dt><dd>« {status.optOut.suffixExample.trim()} » ({status.optOut.suffixLength} caractères)</dd></div>
      </dl>
      <div>
        <h3 className={styles.smallTitle}>Vos droits</h3>
        <ul className={styles.rights}>
          {Object.entries(PERMISSION_LABEL).map(([permission, label]) => (
            <li key={permission} className={status.permissions.includes(permission) ? styles.okText : styles.muted}>
              {status.permissions.includes(permission) ? "✓" : "—"} {label}
            </li>
          ))}
        </ul>
      </div>
      <p className={styles.muted}>
        Ces réglages se modifient sur le serveur par l’équipe technique. Les SMS indispensables (codes de connexion, sécurité)
        ne passent pas par ici et partent même aux personnes désinscrites.
      </p>
    </section>
  );
}
