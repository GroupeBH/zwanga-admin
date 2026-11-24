"use client";

import { useGetAdminFieldTeamQuery } from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { Skeleton } from "@/app/components/ui/Skeleton";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";
import { formatNumber } from "./utils";

export default function PerformancePanel({ organizationId }: { organizationId: string }) {
  const { data, isLoading, error, refetch } = useGetAdminFieldTeamQuery(organizationId, { pollingInterval: 60_000 });

  if (isLoading) return <div className={styles.panelBody}><Skeleton height={120} radius="var(--radius-lg)" /></div>;
  if (error) return <div className={styles.panelBody}><p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, "Chargement des performances impossible.")}</p><button type="button" className={shared.secondaryButton} onClick={() => refetch()}>Réessayer</button></div>;
  if (!data) return null;

  const steps = [
    { label: "Démarchés", value: data.performance.contacted },
    { label: "Inscrits", value: data.performance.registered },
    { label: "KYC validés", value: data.performance.kycApproved },
    { label: "Prêts à conduire", value: data.performance.readyToDrive },
  ];
  return <div className={styles.panelBody}>
    <div>
      <h2 className={styles.performanceTitle}>Rendement de l’équipe</h2>
      <p className={shared.mutedText}>Progression cumulée des conducteurs démarchés par {data.performance.agents} membres terrain.</p>
    </div>
    <dl className={styles.performanceGrid}>{steps.map((step) => <div key={step.label} className={styles.performanceMetric}><dt>{step.label}</dt><dd>{formatNumber(step.value)}</dd></div>)}</dl>
    <div className={styles.performanceMonthly}>
      <div><h3>Premiers trajets · {data.performance.period}</h3><p className={shared.mutedText}>Ce mois, parmi les conducteurs suivis par l’équipe.</p></div>
      <strong>{formatNumber(data.performance.firstTrips)}{data.performance.targetGoal !== null && <span> / {formatNumber(data.performance.targetGoal)}</span>}</strong>
    </div>
    {data.performance.targetGoal !== null && data.performance.targetsDefined < data.performance.agents && <p className={shared.mutedText}>Objectif partiel : {data.performance.targetsDefined} membre{data.performance.targetsDefined > 1 ? "s" : ""} sur {data.performance.agents} a un objectif défini.</p>}
    {data.performance.targetGoal === null && <p className={shared.mutedText}>Aucun objectif mensuel défini pour cette équipe.</p>}
  </div>;
}
