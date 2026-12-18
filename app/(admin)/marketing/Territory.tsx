import dynamic from "next/dynamic";
import Link from "next/link";
import { useMarketingFieldQuery, useMarketingZonesQuery } from "@/lib/features/marketing/marketingApi";
import { numberFr as n, percent, type Period } from "@/lib/features/marketing/marketing";
import { QueryState } from "./Shared";
import s from "./marketing.module.css";

const ZoneMap = dynamic(() => import("./ZoneMap"), { ssr: false });
export function Territory({ period }: { period: Period }) {
  const zones = useMarketingZonesQuery(period, { refetchOnMountOrArgChange: 60 });
  const agents = useMarketingFieldQuery(period, { refetchOnMountOrArgChange: 60 });
  return (
    <div className={s.stack}>
      <section className={s.block}>
        <h2>Activité par zone de départ</h2>
        <p className={s.muted}>
          Les cercles représentent le volume de demandes. Les volumes de moins de cinq comptes distincts restent
          masqués.
        </p>
        {zones.error || !zones.currentData ? (
          <QueryState query={zones} />
        ) : !zones.currentData.items.length ? (
          <p>Aucune zone active.</p>
        ) : (
          <>
            <ZoneMap items={zones.currentData.items} />
            <div className={s.scroll}>
              <table>
                <thead>
                  <tr>
                    <th>Zone</th>
                    <th>Départs publiés</th>
                    <th>Terminés</th>
                    <th>Demandes</th>
                    <th>Expirées</th>
                  </tr>
                </thead>
                <tbody>
                  {zones.currentData.items.map((z) => (
                    <tr key={z.id}>
                      <th>{z.name}</th>
                      {z.suppressed ? (
                        <td colSpan={4}>Volume masqué</td>
                      ) : (
                        <>
                          <td>{n(z.trips)}</td>
                          <td>{n(z.completed)}</td>
                          <td>{n(z.requests)}</td>
                          <td>{n(z.expired)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
      <section className={s.block}>
        <h2>Parrainages des agents terrain</h2>
        <p className={s.muted}>
          Une conversion correspond à un filleul qui termine un trajet après son parrainage, avant la fin de la
          période.{" "}
          <Link href="/terrain-agents" className={s.inlineLink}>
            Gérer les équipes, objectifs et zones
          </Link>
        </p>
        {agents.error || !agents.currentData ? (
          <QueryState query={agents} />
        ) : !agents.currentData.items.length ? (
          <p>Aucun agent actif.</p>
        ) : (
          <div className={s.scroll}>
            <table>
              <thead>
                <tr>
                  <th>Agent et équipe</th>
                  <th>Filleuls</th>
                  <th>Conducteurs</th>
                  <th>Conversions</th>
                  <th>Taux</th>
                </tr>
              </thead>
              <tbody>
                {agents.currentData.items.map((a) => (
                  <tr key={a.agentId}>
                    <th>
                      {a.firstName} · {a.team}
                    </th>
                    <td>{n(a.referred)}</td>
                    <td>{n(a.drivers)}</td>
                    <td>{n(a.converted)}</td>
                    <td>{percent(a.referred ? (a.converted * 100) / a.referred : null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
