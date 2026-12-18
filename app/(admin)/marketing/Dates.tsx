"use client";

import { useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";
import { recent, validPeriod, type Period } from "@/lib/features/marketing/marketing";
import s from "./marketing.module.css";

/* Raccourcis de période en dates de Kinshasa ; 1 jour se lit « Aujourd’hui ». */
export function Dates({
  value,
  change,
  presets = [7, 30, 90],
}: {
  value: Period;
  change: (p: Period) => void;
  presets?: readonly number[];
}) {
  const [draft, setDraft] = useState(value);
  const today = recent(1).to;
  const valid = validPeriod(draft, today);
  const changed = draft.from !== value.from || draft.to !== value.to;
  return (
    <form
      className={s.dates}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) change(draft);
      }}
    >
      <div className={s.toggle}>
        {presets.map((days) => {
          const p = recent(days);
          return (
            <button
              type="button"
              key={days}
              aria-pressed={p.from === value.from && p.to === value.to && !changed}
              onClick={() => {
                change(p);
                setDraft(p);
              }}
            >
              {days === 1 ? "Aujourd’hui" : `${days} j`}
            </button>
          );
        })}
      </div>
      <div className={s.datePair}>
        <CalendarDays size={16} aria-hidden />
        <input
          aria-label="Date de début"
          type="date"
          required
          min="2000-01-01"
          max={today}
          value={draft.from}
          onChange={(e) => setDraft({ ...draft, from: e.target.value })}
        />
        <ArrowRight size={14} aria-hidden />
        <input
          aria-label="Date de fin"
          type="date"
          required
          min={draft.from}
          max={today}
          value={draft.to}
          onChange={(e) => setDraft({ ...draft, to: e.target.value })}
        />
      </div>
      {changed && (
        <button className={s.primary} disabled={!valid}>
          Appliquer
        </button>
      )}
      {!valid && <small role="alert">Choisissez de 1 à 366 jours jusqu’à aujourd’hui.</small>}
    </form>
  );
}
