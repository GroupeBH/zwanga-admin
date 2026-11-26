"use client";

import { useState } from "react";
import { Download } from "lucide-react";

import { useExportStoreReportMutation, type StorePlatform } from "@/lib/features/stores/storesApi";
import { REPORT_TOPIC_LABEL, STORE_PLATFORM_LABEL } from "@/lib/features/stores/storeMonitoring";
import { formatDay } from "@/lib/features/stores/storeLabels";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { downloadBlob } from "@/lib/utils/downloadBlob";
import { notify } from "@/app/components/ui/Feedback";

import Dialog from "../terrain-agents/Dialog";
import shared from "../styles/page.module.css";
import styles from "./stores.module.css";

const TOPICS: { id: string; permission: string; hint: string }[] = [
  { id: "global", permission: "store.analytics.read", hint: "Les chiffres clés des deux stores." },
  { id: "google", permission: "store.analytics.read", hint: "Tous les indicateurs Google Play." },
  { id: "apple", permission: "store.analytics.read", hint: "Tous les indicateurs App Store." },
  { id: "acquisition", permission: "store.analytics.read", hint: "Visites de la fiche et installations." },
  { id: "conversion", permission: "store.analytics.read", hint: "Des inscriptions au premier trajet." },
  { id: "reviews", permission: "store.reviews.read", hint: "Avis, notes et réponses." },
  { id: "stability", permission: "store.vitals.read", hint: "Plantages et blocages." },
  { id: "versions", permission: "store.versions.read", hint: "Versions publiées et leur état." },
];
const FORMATS = [
  { id: "xls", label: "Excel", hint: "À ouvrir dans Excel ou Google Sheets." },
  { id: "csv", label: "CSV", hint: "Fichier texte pour un autre outil." },
  { id: "pdf", label: "PDF", hint: "Synthèse prête à partager." },
] as const;

export function StoreExport({ permissions, period, platform, onClose }: {
  permissions: string[];
  period: { from: string; to: string; valid: boolean };
  platform?: StorePlatform;
  onClose: () => void;
}) {
  const topics = TOPICS.filter((topic) => permissions.includes(topic.permission));
  const [topic, setTopic] = useState(topics[0]?.id ?? "");
  const [format, setFormat] = useState<(typeof FORMATS)[number]["id"]>("xls");
  const [exportReport, state] = useExportStoreReportMutation();

  const download = async () => {
    if (!topic || !period.valid) return;
    try {
      const blob = await exportReport({ topic, format, from: period.from, to: period.to, platform }).unwrap();
      downloadBlob(blob, `zwanga-stores-${topic}-${period.to}.${format}`);
      notify("Rapport téléchargé.", "success");
      onClose();
    } catch (error) {
      notify(getApiErrorMessage(error, "Export impossible pour le moment."), "error");
    }
  };

  return (
    <Dialog
      title="Exporter un rapport"
      description={`Du ${formatDay(period.from)} au ${formatDay(period.to)}${platform ? ` · ${STORE_PLATFORM_LABEL[platform]}` : " · les deux stores"}. Pour changer, modifiez les filtres de la page.`}
      busy={state.isLoading}
      onClose={onClose}
    >
      <div className={styles.workflow}>
        {!period.valid ? <p className={styles.alert}>La période choisie n’est pas valide : corrigez les dates sur la page.</p> : null}
        <fieldset className={styles.options}>
          <legend>Rapport</legend>
          {topics.map((item) => (
            <label key={item.id} className={`${styles.option} ${topic === item.id ? styles.optionActive : ""}`}>
              <input type="radio" name="topic" checked={topic === item.id} onChange={() => setTopic(item.id)} />
              <strong>{REPORT_TOPIC_LABEL[item.id] ?? item.id}</strong>
              <small>{item.hint}</small>
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.options}>
          <legend>Format</legend>
          {FORMATS.map((item) => (
            <label key={item.id} className={`${styles.option} ${format === item.id ? styles.optionActive : ""}`}>
              <input type="radio" name="format" checked={format === item.id} onChange={() => setFormat(item.id)} />
              <strong>{item.label}</strong>
              <small>{item.hint}</small>
            </label>
          ))}
        </fieldset>
        <p className={styles.muted}>10 000 lignes au plus. Chaque export est enregistré dans le journal des actions.</p>
        <div className={styles.actions}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={state.isLoading}>Annuler</button>
          <button type="button" className={shared.primaryButton} disabled={state.isLoading || !topic || !period.valid} onClick={() => void download()}>
            <Download size={16} aria-hidden="true" />
            {state.isLoading ? "Préparation…" : "Télécharger"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
