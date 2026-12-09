"use client";
import { useRef } from "react";
import { useDownloadFieldReportPdfMutation } from "@/lib/features/partners/fieldAgentsApi";
import { downloadBlob } from "@/lib/utils/downloadBlob";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { notify } from "@/app/components/ui/Feedback";
import shared from "../styles/page.module.css";

export default function DownloadReport({ organizationId, reportId }: { organizationId: string; reportId: string }) {
  const [download, { isLoading }] = useDownloadFieldReportPdfMutation();
  const busy = useRef(false);
  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const pdf = await download({ organizationId, reportId }).unwrap();
      downloadBlob(pdf, `rapport-terrain-${reportId}.pdf`);
    } catch (error) {
      notify(getApiErrorMessage(error, "Téléchargement du rapport impossible."), "error");
    } finally { busy.current = false; }
  };
  return <button type="button" className={shared.secondaryButton} disabled={isLoading} onClick={() => void run()}>
    {isLoading ? "Préparation…" : "Télécharger PDF"}
  </button>;
}
