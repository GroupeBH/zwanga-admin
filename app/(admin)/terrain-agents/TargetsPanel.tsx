"use client";

import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, CopyPlus, Wand2 } from "lucide-react";
import { useLazyGetFieldMembersQuery, useSetFieldTargetMutation, type FieldAgent } from "@/lib/features/partners/fieldAgentsApi";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";
import { FIELD_ROLES, ROLE_LABEL, currentMonth, formatNumber, initials, monthLabel, parseGoal, shiftMonth } from "./utils";

type Props = {
  organizationId: string;
  teamActive: boolean;
  members: FieldAgent[] | undefined;
  loading: boolean;
  error: unknown;
  period: string;
  onPeriodChange: (period: string) => void;
  onDirtyChange: (dirty: boolean) => void;
};

export default function TargetsPanel({ organizationId, teamActive, members, loading, error, period, onPeriodChange, onDirtyChange }: Props) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** Valeurs tout juste enregistrees, en attendant le rechargement de la liste. */
  const [stored, setStored] = useState<Record<string, number>>({});
  const [bulk, setBulk] = useState("");
  const [saving, setSaving] = useState<{ done: number; total: number } | null>(null);
  const [loadPrevious, { isFetching: copying }] = useLazyGetFieldMembersQuery();
  const [setTarget] = useSetFieldTargetMutation();

  const agents = (members ?? []).filter((member) => FIELD_ROLES.includes(member.role));
  const savedGoal = (member: FieldAgent) => stored[member.userId] ?? member.target;
  const rows = agents.map((member) => {
    const saved = savedGoal(member);
    const draft = drafts[member.userId];
    const value = draft ?? (saved == null ? "" : String(saved));
    const changed = draft !== undefined && draft.trim() !== "" && draft !== String(saved ?? "");
    const invalid = changed && parseGoal(draft) === null;
    return { member, saved, value, changed, invalid };
  });
  const changes = rows.filter((row) => row.changed);
  const invalidCount = changes.filter((row) => row.invalid).length;
  const defined = rows.filter((row) => row.saved != null).length;
  const total = rows.reduce((sum, row) => sum + (parseGoal(row.value) ?? 0), 0);
  const coverage = rows.length ? Math.round((defined / rows.length) * 100) : 0;
  const editable = teamActive && !saving;

  useEffect(() => { onDirtyChange(changes.length > 0); }, [changes.length, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  // La liste rechargee fait foi des qu'elle arrive.
  useEffect(() => { setStored({}); }, [members]);

  async function changePeriod(next: string) {
    if (changes.length && !(await confirmAction({ title: "Abandonner les modifications ?", message: `${changes.length} objectif(s) modifié(s) ne sont pas enregistrés.`, confirmLabel: "Abandonner", tone: "danger" }))) return;
    setDrafts({});
    setStored({});
    onPeriodChange(next);
  }

  function edit(userId: string, value: string) {
    setDrafts((current) => ({ ...current, [userId]: value.replace(/[^\d]/g, "").slice(0, 6) }));
  }

  function applyToAll() {
    const goal = parseGoal(bulk);
    if (!goal) { notify("Saisissez un objectif entier entre 1 et 100 000.", "error"); return; }
    setDrafts(Object.fromEntries(agents.map((member) => [member.userId, String(goal)])));
    notify(`${formatNumber(goal)} appliqué à ${agents.length} membre(s). Pensez à enregistrer.`, "info");
  }

  async function copyPrevious() {
    const previous = shiftMonth(period, -1);
    try {
      const result = await loadPrevious({ organizationId, period: previous }).unwrap();
      const goals = new Map(result.items.filter((item) => item.target != null).map((item) => [item.userId, String(item.target)]));
      if (!agents.some((member) => goals.has(member.userId))) { notify(`Aucun objectif défini en ${monthLabel(previous)}.`, "info"); return; }
      const copied = agents.filter((member) => goals.has(member.userId) && goals.get(member.userId) !== String(savedGoal(member) ?? ""));
      if (!copied.length) { notify(`Les objectifs de ${monthLabel(previous)} sont déjà ceux de ${monthLabel(period)}.`, "info"); return; }
      setDrafts((current) => ({ ...current, ...Object.fromEntries(copied.map((member) => [member.userId, goals.get(member.userId)!])) }));
      notify(`${copied.length} objectif(s) repris de ${monthLabel(previous)}. Vérifiez puis enregistrez.`, "info");
    } catch (failure) {
      notify(getApiErrorMessage(failure, "Lecture du mois précédent impossible."), "error");
    }
  }

  async function saveAll() {
    if (invalidCount) { notify("Corrigez les objectifs en rouge (entier entre 1 et 100 000).", "error"); return; }
    const queue = changes.map((row) => ({ member: row.member, goal: parseGoal(row.value)! }));
    const failed: string[] = [];
    let firstError: unknown;
    setSaving({ done: 0, total: queue.length });
    for (const [index, { member, goal }] of queue.entries()) {
      try {
        await setTarget({ organizationId, agentId: member.userId, period, goal }).unwrap();
        setStored((current) => ({ ...current, [member.userId]: goal }));
        setDrafts((current) => { const next = { ...current }; delete next[member.userId]; return next; });
      } catch (failure) {
        failed.push(member.name || "Agent");
        firstError ??= failure;
      }
      setSaving({ done: index + 1, total: queue.length });
    }
    setSaving(null);
    if (!failed.length) notify(`${queue.length} objectif(s) enregistré(s) pour ${monthLabel(period)}.`, "success");
    else notify(`${failed.length} objectif(s) non enregistré(s) (${failed.join(", ")}) : ${getApiErrorMessage(firstError, "erreur serveur")}`, "error");
  }

  if (error) return <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, "Chargement des objectifs impossible.")}</p>;

  return (
    <div className={styles.panelBody}>
      <div className={styles.panelToolbar}>
        <div className={styles.monthStepper} role="group" aria-label="Mois des objectifs">
          <button type="button" aria-label="Mois précédent" disabled={!!saving} onClick={() => changePeriod(shiftMonth(period, -1))}><ChevronLeft size={16} /></button>
          <span className={styles.monthLabel} aria-live="polite">{monthLabel(period)}</span>
          <button type="button" aria-label="Mois suivant" disabled={!!saving} onClick={() => changePeriod(shiftMonth(period, 1))}><ChevronRight size={16} /></button>
        </div>
        {period !== currentMonth() && <button type="button" className={styles.linkButton} onClick={() => changePeriod(currentMonth())}>Revenir au mois en cours</button>}
        <span className={styles.toolbarSpacer} />
        {teamActive && !!agents.length && <>
          <button type="button" className={shared.secondaryButton} disabled={!editable || copying} onClick={copyPrevious}>
            <CopyPlus size={16} />{copying ? "Lecture…" : `Copier ${monthLabel(shiftMonth(period, -1)).split(" ")[0]}`}
          </button>
          <form className={styles.bulkForm} onSubmit={(event) => { event.preventDefault(); applyToAll(); }}>
            <label className="sr-only" htmlFor="bulk-goal">Objectif commun</label>
            <input id="bulk-goal" inputMode="numeric" placeholder="Ex. 30" value={bulk} disabled={!editable} onChange={(event) => setBulk(event.target.value.replace(/[^\d]/g, "").slice(0, 6))} />
            <button type="submit" className={shared.secondaryButton} disabled={!editable || !bulk}><Wand2 size={16} />Appliquer à tous</button>
          </form>
        </>}
      </div>

      <div className={styles.coverage}>
        <div className={styles.coverageText}>
          <strong>{members ? `${defined} / ${agents.length}` : "–"}</strong>
          <span>membres avec un objectif enregistré</span>
          <span className={styles.coverageTotal}>Total visé : <b>{formatNumber(total)}</b> conducteurs</span>
        </div>
        <div className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={coverage} aria-label="Couverture des objectifs">
          <span style={{ width: `${coverage}%` }} />
        </div>
      </div>

      {!members && loading ? (
        <div className={styles.goalList}>{[0, 1, 2].map((i) => <Skeleton key={i} height={64} radius={12} />)}</div>
      ) : !agents.length ? (
        <p className={styles.inlineNote}>Aucun agent ni superviseur dans cette équipe : ajoutez des membres avant de fixer des objectifs.</p>
      ) : (
        <ul className={styles.goalList}>
          {rows.map(({ member, saved, value, changed, invalid }) => (
            <li key={member.userId} className={`${styles.goalRow} ${changed ? styles.goalRowChanged : ""} ${invalid ? styles.goalRowInvalid : ""}`}>
              <span className={styles.avatar} aria-hidden="true">{initials(member.name)}</span>
              <span className={styles.agentName}>
                <strong>{member.name || "Sans nom"}</strong>
                <small>{ROLE_LABEL[member.role]}</small>
              </span>
              <span className={styles.goalState}>
                {invalid ? <span className={styles.stateInvalid}>Entre 1 et 100 000</span>
                  : changed ? <span className={styles.stateChanged}>{saved == null ? "Nouveau" : `Avant : ${formatNumber(saved)}`}</span>
                    : saved != null ? <span className={styles.stateSaved}><Check size={13} />Enregistré</span>
                      : <span className={styles.stateMissing}>À définir</span>}
              </span>
              <label className={styles.goalInput}>
                <span className="sr-only">Objectif de {member.name} pour {monthLabel(period)}</span>
                <input inputMode="numeric" value={value} placeholder="—" disabled={!editable} aria-invalid={invalid || undefined}
                  onChange={(event) => edit(member.userId, event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (changes.length) saveAll(); } }} />
                <span aria-hidden="true">conducteurs</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {(changes.length > 0 || saving) && (
        <div className={styles.saveBar} role="region" aria-label="Modifications en attente">
          <span>
            {saving ? `Enregistrement… ${saving.done}/${saving.total}` : <><b>{changes.length}</b> modification{changes.length > 1 ? "s" : ""} non enregistrée{changes.length > 1 ? "s" : ""}{invalidCount ? ` · ${invalidCount} invalide${invalidCount > 1 ? "s" : ""}` : ""}</>}
          </span>
          <div>
            <button type="button" className={shared.secondaryButton} disabled={!!saving} onClick={() => setDrafts({})}>Annuler</button>
            <button type="button" className={shared.primaryButton} disabled={!!saving || invalidCount > 0} onClick={saveAll}>Enregistrer</button>
          </div>
        </div>
      )}
    </div>
  );
}
