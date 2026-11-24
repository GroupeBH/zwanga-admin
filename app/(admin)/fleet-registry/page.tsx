"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Copy, RefreshCw, Search, ShieldCheck, TriangleAlert, Truck, XCircle } from "lucide-react";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";
import { QueueEmptyDetail, QueueItem, QueueLayout } from "@/app/components/ui/WorkQueue";
import { isAdminRole } from "@/lib/features/auth/adminRoles";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { useGetAdminVehiclesQuery, type AdminVehicle } from "@/lib/features/vehicles/vehiclesApi";
import { normalizePlate, useGetFleetReviewQueueQuery, useReviewFleetVehicleMutation, type FleetReviewItem } from "@/lib/features/fleet/fleetRegistryApi";
import { getApiErrorMessage, isMissingRouteError } from "@/lib/utils/apiErrors";
import shared from "../styles/page.module.css";
import layout from "../espaces-partenaires/partner-spaces.module.css";
import styles from "./fleet-registry.module.css";

const SERVER_PENDING = "Le serveur Zwanga ne propose pas encore le registre des flottes : la mise à jour « flottes » du backend doit d’abord être déployée.";
const CHECKS = [
  "Carte rose du véhicule, ou contrat de mise à disposition, au nom de l’entreprise ou du propriétaire",
  "Assurance en cours de validité couvrant le transport de passagers",
  "Contrôle technique et vignette de l’année",
  "Pièce d’identité du responsable de la flotte",
];

const sameText = (a?: string | null, b?: string | null) => (a ?? "").trim().toLocaleLowerCase("fr-FR") === (b ?? "").trim().toLocaleLowerCase("fr-FR");
const ownerName = (vehicle: AdminVehicle) => [vehicle.owner?.firstName, vehicle.owner?.lastName].filter(Boolean).join(" ") || "Propriétaire inconnu";
const days = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

type Reviewed = { plate: string; organizationName: string; driverId: string; driverName: string; driverPhone: string | null };

function Candidate({ vehicle, item, selected, onSelect }: { vehicle: AdminVehicle; item: FleetReviewItem; selected: boolean; onSelect: () => void }) {
  const plateMatches = normalizePlate(vehicle.licensePlate) === item.plate;
  const checks = [
    { label: "Plaque", ok: plateMatches },
    { label: "Marque", ok: sameText(vehicle.brand, item.brand) },
    { label: "Modèle", ok: sameText(vehicle.model, item.model) },
    { label: "Couleur", ok: sameText(vehicle.color, item.color) },
  ];
  return (
    <label className={`${styles.candidate} ${selected ? styles.candidateSelected : ""} ${plateMatches ? "" : styles.candidateDisabled}`}>
      <input type="radio" name="appVehicle" checked={selected} disabled={!plateMatches} onChange={onSelect} />
      <span className={styles.candidateBody}>
        <span className={styles.candidateHead}><strong>{vehicle.licensePlate}</strong><span>{vehicle.brand} {vehicle.model} · {vehicle.color}</span></span>
        <span className={styles.candidateOwner}>Titulaire dans Zwanga : <strong>{ownerName(vehicle)}</strong>{vehicle.owner?.phone ? ` · ${vehicle.owner.phone}` : ""}</span>
        <span className={styles.checks}>
          {checks.map((check) => (
            <span key={check.label} className={check.ok ? styles.checkOk : styles.checkKo}>
              {check.ok ? <CheckCircle2 size={14} aria-hidden="true" /> : <XCircle size={14} aria-hidden="true" />}{check.label}
            </span>
          ))}
        </span>
        {!plateMatches && <small className={styles.candidateNote}>Plaque différente : le serveur refusera ce rattachement.</small>}
      </span>
    </label>
  );
}

function ReviewPanel({ item, onReviewed }: { item: FleetReviewItem; onReviewed: (reviewed: Reviewed) => void }) {
  const [term, setTerm] = useState(item.plate.slice(0, 4));
  const [draft, setDraft] = useState(item.plate.slice(0, 4));
  const [appVehicleId, setAppVehicleId] = useState("");
  const [reference, setReference] = useState("");
  const [review, { isLoading }] = useReviewFleetVehicleMutation();
  const lock = useRef(false);
  const { data, isFetching, error } = useGetAdminVehiclesQuery({ search: term, isActive: "true", limit: 20 }, { skip: term.trim().length < 2 });
  const candidates = [...(data?.vehicles ?? [])].sort((a, b) => Number(normalizePlate(b.licensePlate) === item.plate) - Number(normalizePlate(a.licensePlate) === item.plate));
  const chosen = candidates.find((vehicle) => vehicle.id === appVehicleId);
  const exact = candidates.filter((vehicle) => normalizePlate(vehicle.licensePlate) === item.plate);

  useEffect(() => {
    if (!appVehicleId && exact.length === 1) setAppVehicleId(exact[0].id);
  }, [appVehicleId, exact]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!chosen || reference.trim().length < 3 || lock.current) return;
    const accepted = await confirmAction({
      title: `Valider ${item.plate} ?`,
      message: `Le véhicule de « ${item.organizationName} » sera rattaché au véhicule Zwanga ${chosen.licensePlate} de ${ownerName(chosen)}. La flotte pourra lui proposer un contrat. La propriété du véhicule et les règles de course ne changent pas.`,
      confirmLabel: "Valider et rattacher",
    });
    if (!accepted) return;
    lock.current = true;
    try {
      await review({ id: item.id, appVehicleId: chosen.id, verificationReference: reference.trim() }).unwrap();
      onReviewed({ plate: item.plate, organizationName: item.organizationName, driverId: chosen.owner?.id ?? chosen.ownerId, driverName: ownerName(chosen), driverPhone: chosen.owner?.phone ?? null });
    } catch (failure) {
      notify(isMissingRouteError(failure) ? SERVER_PENDING : getApiErrorMessage(failure, "Validation impossible. Actualisez la file."), "error");
    } finally {
      lock.current = false;
    }
  }

  return (
    <form className={styles.panel} onSubmit={submit}>
      <div className={layout.detailsHeader}>
        <div><small>Véhicule à contrôler</small><h3 className={styles.plate}>{item.plate}</h3></div>
        <span className={`${shared.badge} ${days(item.createdAt) > 2 ? shared.badgeDanger : shared.badgeWarning}`}>{days(item.createdAt) ? `En attente depuis ${days(item.createdAt)} j` : "Reçu aujourd’hui"}</span>
      </div>
      <dl className={layout.facts}>
        <div><dt>Flotte</dt><dd>{item.organizationName}</dd></div>
        <div><dt>Véhicule déclaré</dt><dd>{item.brand} {item.model} · {item.color}</dd></div>
        <div><dt>Places</dt><dd>{item.seats}</dd></div>
        <div><dt>Enregistré le</dt><dd>{new Date(item.createdAt).toLocaleString("fr-FR")}</dd></div>
      </dl>

      <div className={layout.block}>
        <h4>1. Contrôler les pièces, hors logiciel</h4>
        <ul className={styles.checklist}>{CHECKS.map((check) => <li key={check}><ShieldCheck size={15} aria-hidden="true" />{check}</li>)}</ul>
      </div>

      <div className={layout.block}>
        <h4>2. Rattacher au véhicule actif de même plaque</h4>
        <p className={layout.note}>Le conducteur titulaire de ce véhicule dans Zwanga sera le seul à pouvoir accepter un contrat de la flotte. Il devra avoir une identité vérifiée.</p>
        <div className={styles.searchRow}>
          <label className={styles.searchField}>
            <span className="sr-only">Rechercher un véhicule actif</span>
            <Search size={16} aria-hidden="true" />
            <input type="search" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Plaque, titulaire ou téléphone"
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setTerm(draft.trim()); } }} />
          </label>
          <button type="button" className={shared.secondaryButton} onClick={() => setTerm(draft.trim())} disabled={draft.trim().length < 2}>Chercher</button>
        </div>
        {isFetching && <Skeleton height={72} radius="12px" />}
        {error && <p role="alert" className={layout.error}>{getApiErrorMessage(error, "Recherche des véhicules impossible.")}</p>}
        {!isFetching && data && !candidates.length && <p className={layout.note}>Aucun véhicule actif trouvé pour « {term} ». Le conducteur doit d’abord enregistrer ce véhicule dans l’application, ou le réactiver.</p>}
        {!isFetching && candidates.length > 0 && (
          <div className={styles.candidates} role="radiogroup" aria-label="Véhicule Zwanga à rattacher">
            {candidates.map((vehicle) => <Candidate key={vehicle.id} vehicle={vehicle} item={item} selected={vehicle.id === appVehicleId} onSelect={() => setAppVehicleId(vehicle.id)} />)}
          </div>
        )}
      </div>

      <div className={layout.block}>
        <h4>3. Référence du contrôle</h4>
        <label className={styles.field}>
          <span>Pièces vues, numéro de dossier, contrôleur</span>
          <input value={reference} onChange={(event) => setReference(event.target.value)} minLength={3} maxLength={200} required
            placeholder="Carte rose n° 0042, assurance SONAS vue le 14/11 par E. B." />
          <small>Conservée avec la validation. Elle ne remplace pas l’archivage des pièces.</small>
        </label>
      </div>

      <button type="submit" className={shared.primaryButton} disabled={!chosen || reference.trim().length < 3 || isLoading}>
        <CheckCircle2 size={16} aria-hidden="true" />{isLoading ? "Validation…" : "Valider et rattacher"}
      </button>
    </form>
  );
}

export default function FleetRegistryReviewPage() {
  const { data: profile, isLoading: profileLoading } = useGetCurrentUserProfileQuery();
  const canReview = isAdminRole(profile?.user.role) && !profile?.user.passwordChangeRequired;
  const { data, isLoading, isFetching, error, refetch } = useGetFleetReviewQueueQuery(undefined, { skip: !canReview, pollingInterval: 60_000, refetchOnFocus: true });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [reviewed, setReviewed] = useState<Reviewed | null>(null);
  const items = data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? (reviewed ? undefined : items[0]);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Identifiant copié.", "success");
    } catch {
      notify("Copie impossible : sélectionnez l’identifiant à la main.", "error");
    }
  }

  if (profileLoading) return <div className={shared.page}><Skeleton height={32} width={260} /><Skeleton height={240} radius="var(--radius-lg)" /></div>;
  if (!canReview) return <div className={shared.page}><h1>Contrôle des flottes</h1><section className={shared.section}>
    <ShieldCheck size={24} aria-hidden="true" /><h2>Accès réservé</h2>
    <p className={shared.mutedText}>{profile?.user.passwordChangeRequired ? "Changez d’abord votre mot de passe." : "Cette page est réservée aux administrateurs Zwanga."}</p>
  </section></div>;

  const detail = reviewed && !selectedId ? (
    <div className={styles.panel}>
      <div className={styles.success}>
        <CheckCircle2 size={22} aria-hidden="true" />
        <div><strong>{reviewed.plate} est vérifié</strong><p>« {reviewed.organizationName} » peut maintenant proposer un contrat au conducteur titulaire.</p></div>
      </div>
      <dl className={layout.facts}>
        <div><dt>Conducteur autorisé</dt><dd>{reviewed.driverName}</dd></div>
        <div><dt>Téléphone</dt><dd>{reviewed.driverPhone ?? "—"}</dd></div>
        <div><dt>Identifiant Zwanga</dt><dd className={layout.identifier}><code>{reviewed.driverId}</code></dd></div>
      </dl>
      <p className={layout.note}>Le portail partenaire demande cet identifiant pour proposer le contrat : transmettez-le au responsable de la flotte.</p>
      <div className={styles.actions}>
        <button type="button" className={shared.secondaryButton} onClick={() => void copy(reviewed.driverId)}><Copy size={16} aria-hidden="true" />Copier l’identifiant</button>
        {items.length > 0 && <button type="button" className={shared.primaryButton} onClick={() => { setReviewed(null); setSelectedId(items[0].id); }}>Véhicule suivant</button>}
      </div>
    </div>
  ) : selected ? (
    <ReviewPanel key={selected.id} item={selected} onReviewed={(result) => { setReviewed(result); setSelectedId(null); setMobileDetail(true); notify(`${result.plate} est vérifié.`, "success"); }} />
  ) : (
    <QueueEmptyDetail><CheckCircle2 size={28} aria-hidden="true" /><p>Aucun véhicule en attente de contrôle.</p></QueueEmptyDetail>
  );

  const list = isLoading ? <Skeleton height={220} radius="var(--radius-lg)" /> : items.length ? items.map((item) => (
    <QueueItem key={item.id} active={item.id === selected?.id} onSelect={() => { setReviewed(null); setSelectedId(item.id); setMobileDetail(true); }}
      title={item.plate} subtitle={`${item.brand} ${item.model} · ${item.color} · ${item.seats} places`}
      meta={`${item.organizationName} · ${new Date(item.createdAt).toLocaleDateString("fr-FR")}`}
      badge={days(item.createdAt) > 2 ? <span className={`${shared.badge} ${shared.badgeDanger}`}>{days(item.createdAt)} j</span> : undefined} />
  )) : <p className={layout.empty}>File vide.</p>;

  return (
    <div className={shared.page}>
      <header className={layout.header}>
        <div><h1>Contrôle des flottes</h1><p className={shared.mutedText}>Véhicules enregistrés par les flottes partenaires. Contrôlez les pièces, puis rattachez chacun au véhicule actif de même plaque dans Zwanga : la flotte pourra ensuite proposer un contrat à son conducteur.</p></div>
        <button type="button" className={shared.secondaryButton} onClick={() => refetch()} disabled={isFetching || !data}><RefreshCw size={16} aria-hidden="true" />Actualiser</button>
      </header>
      <div className={layout.summary}>
        <div><span>En attente</span><strong>{items.length}</strong></div>
        <div><span>Depuis plus de 2 jours</span><strong>{items.filter((item) => days(item.createdAt) > 2).length}</strong></div>
        <div><span>Plus ancien</span><strong>{items.length ? `${days(items[0].createdAt)} j` : "—"}</strong></div>
      </div>
      {error && <p role="alert" className={layout.error}>{isMissingRouteError(error) ? SERVER_PENDING : getApiErrorMessage(error, "Chargement de la file impossible.")}</p>}
      {data && items.length >= 100 && <p className={layout.note}><TriangleAlert size={14} aria-hidden="true" /> Les 100 plus anciens sont affichés : traitez-les pour voir les suivants.</p>}
      <section className={shared.section}>
        <div className={shared.sectionHeader}><div><h2>Véhicules à contrôler</h2><p className={shared.mutedText}>Les plus anciens d’abord.</p></div><Truck size={24} aria-hidden="true" /></div>
        <QueueLayout list={list} detail={detail} showDetailOnMobile={mobileDetail && Boolean(selected || reviewed)} onBack={() => setMobileDetail(false)} />
      </section>
    </div>
  );
}
