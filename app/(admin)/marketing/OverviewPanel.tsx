import { useState } from "react";
import { Download, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import {
  dateFr,
  numberFr as n,
  percent,
  type Filters,
  type Overview,
  type Period,
  type Population,
} from "@/lib/features/marketing/marketing";
import { useMarketingExportMutation, useMarketingOverviewQuery } from "@/lib/features/marketing/marketingApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { downloadBlob } from "@/lib/utils/downloadBlob";
import { QueryState } from "./Shared";
import { Registrations } from "./Registrations";
import s from "./marketing.module.css";

function Change({ current, previous }: { current: number; previous: number }) {
  if (!previous) return <small>{current ? "Aucune auparavant" : "Stable"}</small>;
  const delta = (current / previous - 1) * 100;
  if (!delta) return <small>Stable</small>;
  const Icon = delta > 0 ? TrendingUp : TrendingDown;
  return (
    <small className={delta > 0 ? s.gain : s.loss}>
      <Icon size={15} aria-hidden />
      {delta > 0 ? "+" : ""}
      {percent(delta)}
    </small>
  );
}

function Indicators({ data }: { data: Overview }) {
  const { current: c, previous: p } = data;
  return (
    <dl className={s.strip}>
      {(
        [
          ["registrations", "Inscriptions"],
          ["firstTrips", "Premiers trajets"],
          ["activeRiders", "Comptes actifs en trajet"],
          ["proAtEnd", "Abonnés Pro en fin de période"],
        ] as const
      ).map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>
            {n(c[key])}
            <Change current={c[key]} previous={p[key]} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Conversion({ data }: { data: Overview }) {
  const c = data.current;
  return (
    <section className={s.conversion}>
      <h2>Du compte au premier trajet</h2>
      <strong className={s.big}>{percent(c.verifiedConversionPercent)}</strong>
      <p className={s.muted}>
        des nouveaux inscrits au téléphone vérifié ont terminé un trajet sur la période.
      </p>
      {(
        [
          ["Inscriptions", c.registrations],
          ["Téléphone vérifié", c.verified],
          ["Vérifiés avec trajet", c.verifiedFirstTrips],
        ] as const
      ).map(([label, count]) => (
        <div key={label} className={s.stage}>
          <div className={s.row}>
            <span>{label}</span>
            <b>{n(count)}</b>
          </div>
          <div className={s.track}>
            <div style={{ width: `${c.registrations ? (count / c.registrations) * 100 : 0}%` }} />
          </div>
        </div>
      ))}
      <small>La vérification correspond à l’état actuel du compte.</small>
    </section>
  );
}

function Details({ data }: { data: Overview }) {
  const { current: c, previous: p } = data;
  return (
    <div className={s.split}>
      <section className={s.block}>
        <h2>Retour des inscrits</h2>
        <p className={s.muted}>
          Au moins un trajet terminé dans les sept jours à partir de la date indiquée. Seules les fenêtres
          écoulées comptent.
        </p>
        <div className={s.scroll}>
          <table>
            <thead>
              <tr>
                <th>Délai</th>
                <th>Éligibles</th>
                <th>Retours</th>
                <th>Taux</th>
                <th>Précédent</th>
              </tr>
            </thead>
            <tbody>
              {c.retention.map((r) => (
                <tr key={r.day}>
                  <th>J+{r.day}</th>
                  <td>{n(r.eligible)}</td>
                  <td>{n(r.retained)}</td>
                  <td>{percent(r.percent)}</td>
                  <td>{percent(p.retention.find((old) => old.day === r.day)?.percent ?? null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <small>Un tiret indique qu’aucun compte n’est encore éligible.</small>
      </section>
      <section className={s.block}>
        <h2>Activité et acquisition</h2>
        <div className={s.scroll}>
          <table>
            <thead>
              <tr>
                <th>Indicateur</th>
                <th>Période</th>
                <th>Précédente</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["publishedTrips", "Trajets publiés"],
                  ["completedTrips", "Trajets terminés"],
                  ["requests", "Demandes de trajet"],
                  ["referred", "Inscriptions parrainées"],
                  ["referredFirstTrips", "Filleuls avec trajet"],
                  ["firstPro", "Premiers abonnements Pro"],
                  ["repeatPro", "Abonnements Pro suivants"],
                ] as const
              ).map(([key, label]) => (
                <tr key={key}>
                  <th>{label}</th>
                  <td>{n(c[key])}</td>
                  <td>{n(p[key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function OverviewPanel({ period }: { period: Period }) {
  const [role, setRole] = useState<Population | "">("");
  const [interval, setInterval] = useState<Filters["interval"]>("day");
  const filters = { ...period, interval, ...(role ? { role } : {}) };
  const query = useMarketingOverviewQuery(filters, { refetchOnMountOrArgChange: 60 });
  const data = query.currentData;
  const [exportFile, exporting] = useMarketingExportMutation();
  const [error, setError] = useState("");
  async function download(format: "pdf" | "xls") {
    setError("");
    try {
      const blob = await exportFile({ ...filters, format }).unwrap();
      downloadBlob(blob, `zwanga-marketing-${period.from}-${period.to}.${format}`);
    } catch (e) {
      setError(getApiErrorMessage(e, "Échec du téléchargement du rapport."));
    }
  }
  return (
    <div className={s.stack} aria-busy={query.isFetching}>
      <div className={s.row}>
        <div className={s.actions}>
          <select aria-label="Profil" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="">Tous les profils</option>
            <option value="driver">Conducteurs</option>
            <option value="passenger">Passagers</option>
          </select>
          {data && (
            <small>
              Période précédente · {dateFr(data.window.previousFrom, true)} –{" "}
              {dateFr(data.window.previousTo, true)} · Kinshasa
            </small>
          )}
        </div>
        <div className={s.actions}>
          <button
            className={s.button}
            aria-label="Actualiser les indicateurs"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw size={15} />
          </button>
          {(["xls", "pdf"] as const).map((format) => (
            <button
              className={s.button}
              key={format}
              onClick={() => void download(format)}
              disabled={!data || !!query.error || exporting.isLoading}
            >
              <Download size={15} />
              {format === "xls" ? "Excel" : "PDF"}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className={s.notice}>
          {error}
        </p>
      )}
      {!data || query.error ? (
        <QueryState query={query} />
      ) : (
        <>
          <div className={s.board}>
            <Indicators data={data} />
            <div className={s.graphRow}>
              <Registrations
                key={JSON.stringify(filters)}
                data={data}
                interval={interval}
                change={setInterval}
              />
              <Conversion data={data} />
            </div>
          </div>
          <Details data={data} />
        </>
      )}
    </div>
  );
}
