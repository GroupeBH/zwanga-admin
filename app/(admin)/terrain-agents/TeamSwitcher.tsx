"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronsUpDown, Plus, Search } from "lucide-react";
import type { FieldOrganization } from "@/lib/features/partners/fieldAgentsApi";
import styles from "./field-agents.module.css";
import { initials, teamStatus } from "./utils";

type Props = {
  teams: FieldOrganization[];
  current: FieldOrganization;
  onSelect: (id: string) => void;
  /** Absent : le compte ne crée pas d'équipe. */
  onCreate?: () => void;
};

export function StatusPill({ status }: { status: string }) {
  const { label, tone } = teamStatus(status);
  return <span className={`${styles.pill} ${styles[`pill_${tone}`]}`}><span className={styles.pillDot} aria-hidden="true" />{label}</span>;
}

export default function TeamSwitcher({ teams, current, onSelect, onCreate }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const needle = query.trim().toLowerCase();
  const list = needle ? teams.filter((team) => team.displayName.toLowerCase().includes(needle)) : teams;

  return (
    <div className={styles.switcher} ref={root}>
      <button type="button" className={styles.switcherButton} aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen(!open); setQuery(""); }}>
        <span className={styles.teamAvatar} aria-hidden="true">{initials(current.displayName)}</span>
        <span className={styles.switcherText}>
          <small>Équipe terrain · {teams.length} au total</small>
          <strong>{current.displayName}</strong>
        </span>
        <ChevronsUpDown size={18} className={styles.switcherChevron} aria-hidden="true" />
      </button>

      {open && (
        <div className={styles.switcherPanel}>
          {teams.length > 5 && (
            <label className={styles.searchBox}>
              <Search size={15} aria-hidden="true" />
              <span className="sr-only">Rechercher une équipe</span>
              <input type="search" value={query} placeholder="Rechercher une équipe" autoFocus onChange={(event) => setQuery(event.target.value)} />
            </label>
          )}
          <ul role="listbox" aria-label="Équipes terrain" className={styles.switcherList}>
            {list.map((team) => {
              const selected = team.id === current.id;
              return (
                <li key={team.id} role="option" aria-selected={selected}>
                  <button type="button" className={selected ? styles.switcherOptionActive : styles.switcherOption} onClick={() => { onSelect(team.id); setOpen(false); }}>
                    <span className={styles.teamAvatarSmall} aria-hidden="true">{initials(team.displayName)}</span>
                    <span className={styles.switcherOptionName}>{team.displayName}</span>
                    {team.status !== "ACTIVE" && <StatusPill status={team.status} />}
                    {selected && <Check size={16} className={styles.switcherCheck} aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
            {!list.length && <li className={styles.switcherEmpty}>Aucune équipe ne correspond.</li>}
          </ul>
          {onCreate && <button type="button" className={styles.switcherCreate} onClick={() => { setOpen(false); onCreate(); }}>
            <Plus size={16} />Nouvelle équipe
          </button>}
        </div>
      )}
    </div>
  );
}
