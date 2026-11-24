"use client";

import { useState, type FormEvent } from "react";
import { useSetFieldZonesMutation, type FieldAgent } from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { notify } from "@/app/components/ui/Feedback";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";

function ZoneRow({ organizationId, member, editable }: { organizationId: string; member: FieldAgent; editable: boolean }) {
  const [text, setText] = useState((member.zones ?? []).join(", "));
  const [error, setError] = useState("");
  const [setZones, { isLoading }] = useSetFieldZonesMutation();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const zones = text.split(",").map((value) => value.trim()).filter(Boolean);
    if (zones.length > 20 || zones.some((value) => value.length < 2 || value.length > 100) || new Set(zones.map((value) => value.toLocaleLowerCase("fr-FR"))).size !== zones.length) {
      setError("Saisissez au plus 20 zones distinctes, de 2 à 100 caractères chacune.");
      return;
    }
    setError("");
    try {
      await setZones({ organizationId, agentId: member.userId, zones }).unwrap();
      notify(`Zones de ${member.name || member.phone || "l’agent"} enregistrées.`, "success");
    } catch (failure) {
      setError(getApiErrorMessage(failure, "Enregistrement des zones impossible."));
    }
  }

  return <form className={styles.zoneRow} onSubmit={save}>
    <div><strong>{member.name || member.phone || member.userId}</strong><small>{member.role === "FIELD_SUPERVISOR" ? "Superviseur" : "Agent"}</small></div>
    <label>Zones à couvrir<input value={text} onChange={(event) => setText(event.target.value)} placeholder="Ex. Gombe, Lingwala" disabled={!editable || isLoading} /></label>
    <button type="submit" className={shared.secondaryButton} disabled={!editable || isLoading}>{isLoading ? "Enregistrement…" : "Enregistrer"}</button>
    {error && <p role="alert" className={styles.inlineAlert}>{error}</p>}
  </form>;
}

export default function ZonesPanel({ organizationId, members, editable }: { organizationId: string; members: FieldAgent[]; editable: boolean }) {
  const agents = members.filter((member) => member.role === "FIELD_AGENT" || member.role === "FIELD_SUPERVISOR");
  return <div className={styles.panelBody}>
    <h3>Zones affectées aux agents</h3>
    <p className={shared.mutedText}>Séparez les communes ou quartiers par une virgule. Chaque agent voit ses zones dans son espace terrain.</p>
    {!agents.length ? <p className={shared.mutedText}>Ajoutez un agent à l’équipe pour affecter des zones.</p> : <div>{agents.map((member) => <ZoneRow key={member.userId} organizationId={organizationId} member={member} editable={editable} />)}</div>}
  </div>;
}
