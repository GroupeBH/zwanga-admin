import { useState } from "react";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { dateFr, momentFr, numberFr as n, type Budget } from "@/lib/features/marketing/marketing";
import {
  useMarketingAuditQuery,
  useMarketingBudgetQuery,
  useSetMarketingBudgetMutation,
} from "@/lib/features/marketing/marketingApi";
import { Pager, pageSize, QueryState } from "./Shared";
import s from "./marketing.module.css";

function BudgetForm({ budget }: { budget: Budget }) {
  const [save, q] = useSetMarketingBudgetMutation();
  const [error, setError] = useState("");
  return (
    <form
      className={s.actions}
      onSubmit={async (e) => {
        e.preventDefault();
        const dailyCredits = Number(new FormData(e.currentTarget).get("credits"));
        if (q.isLoading || dailyCredits === budget.dailyCredits) return;
        if (
          !(await confirmAction({
            title: "Modifier le plafond SMS ?",
            message: `Le plafond partagé passera de ${n(budget.dailyCredits)} à ${n(dailyCredits)} crédits par jour. Les crédits déjà consommés restent comptés.`,
            confirmLabel: "Modifier le plafond",
          }))
        )
          return;
        setError("");
        try {
          await save({ revision: budget.revision, dailyCredits }).unwrap();
          notify("Plafond SMS modifié.", "success");
        } catch (err) {
          setError(getApiErrorMessage(err, "Modification impossible. Vérifiez le plafond actuel."));
        }
      }}
    >
      <label>
        Plafond quotidien en crédits
        <input
          type="number"
          min={0}
          max={1000000000}
          name="credits"
          required
          step={1}
          defaultValue={budget.dailyCredits}
        />
      </label>
      <button disabled={q.isLoading} className={s.primary}>
        Modifier le plafond
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

const events: Record<string, string> = {
  "report.export": "Rapport exporté",
  "promotion.proposed": "Promotion proposée",
  "promotion.withdrawn": "Proposition retirée",
  "promotion.approved": "Promotion approuvée",
  "promotion.rejected": "Promotion refusée",
  "budget.change": "Plafond SMS modifié",
  "field.target": "Objectif terrain fixé",
  "field.zones": "Zones d’un agent modifiées",
  "mobile.campaign.save": "Brouillon push enregistré",
  "mobile.campaign.approve": "Push approuvé",
  "mobile.campaign.launch": "Push lancé",
  "mobile.campaign.cancel": "Push annulé",
  "sms.launch": "Campagne SMS lancée",
  "sms.create": "Brouillon SMS créé",
  "sms.update": "Brouillon SMS modifié",
  "sms.test_started": "Test SMS lancé",
  "sms.test_sent": "Test SMS envoyé",
  "sms.cancel": "Campagne SMS annulée",
  "sms.resume": "Campagne SMS reprise",
  "sms.manager_budget_exhausted": "Plafond SMS atteint",
  "sms.scheduled_paused": "Envoi programmé suspendu",
  "sms.scheduled_started": "Envoi programmé lancé",
};
export function Activity({ superAdmin }: { superAdmin: boolean }) {
  const [page, setPage] = useState(1);
  const history = useMarketingAuditQuery({ page, limit: pageSize }, { refetchOnMountOrArgChange: true });
  const q = useMarketingBudgetQuery(undefined, { refetchOnMountOrArgChange: true });
  const b = q.currentData;
  return (
    <div className={s.stack}>
      <section className={s.block}>
        <h2>Budget SMS des responsables marketing</h2>
        {q.error || !b ? (
          <QueryState query={q} />
        ) : (
          <>
            <p>
              <strong className={s.big}>{n(b.remaining)}</strong> crédits disponibles le {dateFr(b.day, true)} à
              Kinshasa
            </p>
            <div className={s.track}>
              <div
                style={{ width: `${b.dailyCredits ? Math.min(100, (b.used * 100) / b.dailyCredits) : 0}%` }}
              />
            </div>
            <p className={s.muted}>
              {n(b.used)} crédits consommés sur {n(b.dailyCredits)}. Les tests utilisent aussi le plafond
              partagé.
            </p>
            {!b.remaining && (
              <p className={s.notice}>Les nouveaux envois et tests SMS des responsables sont bloqués.</p>
            )}
            {superAdmin && <BudgetForm key={b.revision} budget={b} />}
          </>
        )}
      </section>
      <section className={s.block}>
        <div className={s.row}>
          <h2>Journal des actions</h2>
          <button
            className={s.button}
            disabled={q.isFetching || history.isFetching}
            onClick={() => {
              void q.refetch();
              void history.refetch();
            }}
          >
            Actualiser
          </button>
        </div>
        {history.error || !history.currentData ? (
          <QueryState query={history} />
        ) : (
          <>
            {!history.currentData.items.length ? (
              <p>Aucune action enregistrée.</p>
            ) : (
              <div className={s.scroll}>
                <table>
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Heure de Kinshasa</th>
                      <th>Compte</th>
                      <th>Référence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.currentData.items.map((row) => (
                      <tr key={row.id}>
                        <th>{events[row.action] ?? row.action}</th>
                        <td>{momentFr(row.createdAt)}</td>
                        <td title={row.actorId ?? undefined}>{row.actorId?.slice(0, 8) ?? "Système"}</td>
                        <td title={row.targetId ?? undefined}>{row.targetId?.slice(0, 8) ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pager total={history.currentData.total} page={page} change={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
