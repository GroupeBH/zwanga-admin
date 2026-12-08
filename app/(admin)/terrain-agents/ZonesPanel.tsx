"use client";

import dynamic from "next/dynamic";
import { useState, type FormEvent } from "react";
import { useSetFieldZonesMutation, type FieldAgent } from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { notify } from "@/app/components/ui/Feedback";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";

const Map = dynamic(() => import("./FieldZoneMap"), { ssr: false, loading: () => <p>Chargement de la carte…</p> });

function ZoneEditor({ organizationId, member, editable, close }: { organizationId: string; member: FieldAgent; editable: boolean; close: () => void }) {
  const [name, setName] = useState(member.zones?.[0] ?? "");
  const [point, setPoint] = useState<{ latitude: number; longitude: number } | null>(member.coverage ?? null);
  const [latitude, setLatitude] = useState(member.coverage?.latitude.toString() ?? "");
  const [longitude, setLongitude] = useState(member.coverage?.longitude.toString() ?? "");
  const [error, setError] = useState("");
  const [setZones, { isLoading }] = useSetFieldZonesMutation();
  function select(value: { latitude: number; longitude: number }) {
    setPoint(value); setLatitude(value.latitude.toFixed(6)); setLongitude(value.longitude.toFixed(6)); setError("");
  }
  function coordinates() {
    const lat = Number(latitude), lng = Number(longitude);
    if (!latitude.trim() || !longitude.trim() || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
      setError("Saisissez une latitude entre −90 et 90 et une longitude entre −180 et 180."); return;
    }
    select({ latitude: lat, longitude: lng });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (point && (name.trim().length < 2 || name.trim().length > 100)) { setError("Nommez la zone (2 à 100 caractères)."); return; }
    if (!point && !member.coverage) { setError("Choisissez un point sur la carte."); return; }
    setError("");
    try {
      await setZones({ organizationId, agentId: member.userId, zones: point ? [name.trim()] : [], coverage: point }).unwrap();
      notify(`Zone de ${member.name || "l’agent"} enregistrée.`, "success");
      close();
    } catch (failure) { setError(getApiErrorMessage(failure, "Enregistrement de la zone impossible.")); }
  }
  return <form onSubmit={save} style={{ display: "grid", gap: 16, marginTop: 16 }}>
    <h4>{member.name || member.phone || "Agent"} · rayon fixe de 5 km</h4>
    <fieldset disabled={!editable || isLoading} style={{ border: 0, padding: 0, display: "grid", gap: 12 }}>
      <label>Nom de la zone <input value={name} maxLength={100} onChange={event => setName(event.target.value)} placeholder="Ex. Gombe" /></label>
      <p className={shared.mutedText}>Cliquez sur le point central. L’agent couvrira les 5 kilomètres autour de ce point.</p>
      <Map center={point} onSelect={editable && !isLoading ? select : undefined} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <label>Latitude <input type="number" step="any" min="-90" max="90" value={latitude} onChange={event => setLatitude(event.target.value)} /></label>
        <label>Longitude <input type="number" step="any" min="-180" max="180" value={longitude} onChange={event => setLongitude(event.target.value)} /></label>
        <button type="button" onClick={coordinates} className={shared.secondaryButton}>Placer ces coordonnées</button>
      </div>
      <p>{point ? `Centre sélectionné : ${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)} · rayon de 5 km` : "Aucun point sélectionné"}</p>
      {member.coverage && <button type="button" className={shared.secondaryButton} onClick={() => { setPoint(null); setLatitude(""); setLongitude(""); }}>Retirer l’affectation</button>}
    </fieldset>
    {error && <p role="alert" className={styles.inlineAlert}>{error}</p>}
    <div style={{ display: "flex", gap: 12 }}>
      <button type="submit" className={shared.secondaryButton} disabled={!editable || isLoading}>{isLoading ? "Enregistrement…" : !point && member.coverage ? "Confirmer le retrait" : "Enregistrer la zone"}</button>
      <button type="button" className={shared.secondaryButton} disabled={isLoading} onClick={close}>Fermer</button>
    </div>
  </form>;
}

export default function ZonesPanel({ organizationId, members, editable }: { organizationId: string; members: FieldAgent[]; editable: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  const agents = members.filter(member => member.role === "FIELD_AGENT" || member.role === "FIELD_SUPERVISOR");
  const member = agents.find(agent => agent.userId === selected);
  return <div className={styles.panelBody}>
    <h3>Zones affectées aux agents</h3>
    <p className={shared.mutedText}>Choisissez un point sur la carte pour affecter une zone de 5 km à un agent. Il pourra y voir ses conducteurs avec une position récente.</p>
    {!agents.length && <p className={shared.mutedText}>Ajoutez un agent à l’équipe pour affecter une zone.</p>}
    {agents.map(agent => <div key={agent.userId} className={styles.zoneRow}>
      <div><strong>{agent.name || agent.phone || agent.userId}</strong><small>{agent.role === "FIELD_SUPERVISOR" ? "Superviseur" : "Agent"}</small></div>
      <span>{agent.coverage ? `${agent.zones?.join(", ")} · 5 km` : agent.zones?.length ? `${agent.zones.join(", ")} · point à définir` : "Aucune zone affectée"}</span>
      <button type="button" className={shared.secondaryButton} disabled={Boolean(member)} onClick={() => setSelected(agent.userId)}>{editable ? "Attribuer sur la carte" : "Voir la zone"}</button>
    </div>)}
    {member && <ZoneEditor key={`${organizationId}:${member.userId}`} organizationId={organizationId} member={member} editable={editable} close={() => setSelected(null)} />}
  </div>;
}
