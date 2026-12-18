import { useState } from "react";
import { dateFr, numberFr as n, type Overview, type Filters } from "@/lib/features/marketing/marketing";
import s from "./marketing.module.css";

type Interval = Filters["interval"];
export function Registrations({
  data,
  interval,
  change,
}: {
  data: Overview;
  interval: Interval;
  change: (value: Interval) => void;
}) {
  const { series: rows, current } = data;
  const [index, select] = useState<number | null>(null);
  const active = index === null ? null : rows[index];
  const max = Math.max(...rows.map((r) => r.registrations), 1);
  const unit = Math.max(1, 10 ** Math.floor(Math.log10(max / 4)) / 2);
  const ceiling = 4 * unit * Math.ceil(max / (4 * unit));
  const x = (i: number) => (rows.length === 1 ? 50 : (100 * i) / (rows.length - 1));
  const y = (value: number) => 100 - (value * 100) / ceiling;
  const line = rows.map((r, i) => `${x(i)},${y(r.registrations)}`).join(" ");
  const ticks = [...new Set(Array.from({ length: 5 }, (_, i) => Math.round(((rows.length - 1) * i) / 4)))];
  return (
    <section className={s.chart}>
      <div className={s.row}>
        <h2>Inscriptions</h2>
        <div className={s.toggle}>
          {(
            [
              ["day", "Jour"],
              ["week", "Semaine"],
              ["month", "Mois"],
            ] as const
          ).map(([key, label]) => (
            <button type="button" key={key} aria-pressed={key === interval} onClick={() => change(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className={s.muted} aria-live="polite">
        {active ? (
          <>
            <b>{dateFr(active.from, true)}</b> · {n(active.registrations)} au total ·{" "}
          </>
        ) : null}
        {n((active ?? current).passengers)} passagers · {n((active ?? current).drivers)} conducteurs
      </p>
      {!current.registrations || !rows.length ? (
        <div className={s.blank}>Aucune inscription pour cette sélection.</div>
      ) : (
        <div className={s.plot} onPointerLeave={() => select(null)}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div className={s.guide} key={i} style={{ top: `${i * 25}%` }}>
              <span>{n((ceiling * (4 - i)) / 4)}</span>
            </div>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="registrationArea" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--chart-orange)" stopOpacity=".28" />
                <stop offset="1" stopColor="var(--chart-orange)" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {rows.length > 1 && (
              <>
                <polygon points={`0,100 ${line} 100,100`} fill="url(#registrationArea)" />
                <polyline
                  points={line}
                  fill="none"
                  stroke="var(--chart-orange)"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </svg>
          {ticks.map((i, j) => (
            <span
              key={i}
              className={s.tick}
              data-compact-hidden={(ticks.length > 3 && j % 2 === 1 && j < ticks.length - 1) || undefined}
              style={{
                left: `${x(i)}%`,
                transform: `translateX(${rows.length === 1 ? -50 : j === 0 ? 0 : j === ticks.length - 1 ? -100 : -50}%)`,
              }}
            >
              {dateFr(rows[i].from)}
            </span>
          ))}
          {active && index !== null && <div className={s.cursor} style={{ left: `${x(index)}%` }} />}
          <span
            className={s.dot}
            style={{
              top: `${y((active ?? rows[rows.length - 1]).registrations)}%`,
              left: `${x(index ?? rows.length - 1)}%`,
            }}
          />
          <input
            type="range"
            min={0}
            max={rows.length - 1}
            value={index ?? rows.length - 1}
            aria-label="Consulter les inscriptions par période"
            aria-valuetext={`${dateFr((active ?? rows[rows.length - 1]).from, true)} · ${n((active ?? rows[rows.length - 1]).registrations)} inscriptions`}
            onChange={(e) => select(Number(e.target.value))}
            onBlur={() => select(null)}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              select(
                Math.max(
                  0,
                  Math.min(
                    rows.length - 1,
                    Math.round(((e.clientX - box.left) * (rows.length - 1)) / box.width)
                  )
                )
              );
            }}
          />
        </div>
      )}
      <details>
        <summary>Voir les chiffres par période</summary>
        <div className={s.scroll}>
          <table>
            <thead>
              <tr>
                <th>Début</th>
                <th>Passagers</th>
                <th>Conducteurs</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.from}>
                  <th>{dateFr(r.from, true)}</th>
                  <td>{n(r.passengers)}</td>
                  <td>{n(r.drivers)}</td>
                  <td>{n(r.registrations)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
