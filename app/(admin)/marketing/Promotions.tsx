import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { createRequestIntent } from "@/lib/features/mobileOperations/mobilePresentation";
import { momentFr, numberFr as n, type Decision, type Promotion } from "@/lib/features/marketing/marketing";
import {
  useMarketingPromotionsQuery,
  useProposePromotionMutation,
  useReviewPromotionMutation,
  useWithdrawPromotionMutation,
} from "@/lib/features/marketing/marketingApi";
import { Pager, pageSize, QueryState } from "./Shared";
import s from "./marketing.module.css";

function NewOffer({ done }: { done: () => void }) {
  const [submit, status] = useProposePromotionMutation();
  const intent = useRef(createRequestIntent());
  const [error, setError] = useState("");
  return (
    <form
      className={s.block}
      onSubmit={async (e) => {
        e.preventDefault();
        if (status.isLoading) return;
        const form = new FormData(e.currentTarget);
        const field = (key: string) => String(form.get(key) ?? "").trim();
        const startsAt = field("startsAt") + "+01:00",
          endsAt = field("endsAt") + "+01:00";
        if (!field("title") || !(Date.parse(endsAt) > Math.max(Date.now(), Date.parse(startsAt)))) {
          setError("Saisissez un titre et une fin postérieure au début et à l’heure actuelle.");
          return;
        }
        const offer = {
          code: field("code").toUpperCase(),
          title: field("title"),
          maxUses: Number(field("maxUses")),
          discountPercent: Number(field("discountPercent")),
          startsAt,
          endsAt,
        };
        setError("");
        try {
          await submit({ ...offer, requestId: intent.current.id(JSON.stringify(offer)) }).unwrap();
          notify("Proposition enregistrée.", "success");
          done();
        } catch (err) {
          setError(getApiErrorMessage(err, "Enregistrement impossible."));
        }
      }}
    >
      <h2>Nouvelle proposition</h2>
      <div className={s.formGrid}>
        <label>
          Nom de l’offre
          <input name="title" maxLength={100} required />
        </label>
        <label>
          Code
          <input
            name="code"
            minLength={3}
            maxLength={32}
            pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{2,31}"
            required
            placeholder="Ex. RENTREE10"
          />
        </label>
        <label>
          Remise en %<input type="number" name="discountPercent" required min={1} max={100} />
        </label>
        <label>
          Utilisations maximum
          <input type="number" name="maxUses" required min={1} max={10000000} />
        </label>
        <label>
          Début à Kinshasa
          <input type="datetime-local" name="startsAt" required />
        </label>
        <label>
          Fin à Kinshasa
          <input type="datetime-local" name="endsAt" required />
        </label>
      </div>
      {error && (
        <p role="alert" className={s.notice}>
          {error}
        </p>
      )}
      <div>
        <button className={s.primary} disabled={status.isLoading}>
          Soumettre pour validation
        </button>
      </div>
    </form>
  );
}

const states = { pending: "En attente", withdrawn: "Retirée", approved: "Approuvée", rejected: "Refusée" };
function OfferRow({ item, actor, superAdmin }: { item: Promotion; actor: string; superAdmin: boolean }) {
  const [review, reviewing] = useReviewPromotionMutation();
  const [withdraw, withdrawing] = useWithdrawPromotionMutation();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const mine = item.createdBy === actor;
  const busy = reviewing.isLoading || withdrawing.isLoading;
  async function act(choice: Decision | "withdrawn") {
    const label = choice === "withdrawn" ? "Retirer" : choice === "approved" ? "Approuver" : "Refuser";
    if (
      busy ||
      !(await confirmAction({
        title: `${label} la proposition ${item.code} ?`,
        message: `${item.title} · ${item.discountPercent} % · ${n(item.maxUses)} utilisations maximum.`,
        confirmLabel: label,
      }))
    )
      return;
    setError("");
    const ref = { id: item.id, revision: item.revision };
    try {
      if (choice === "withdrawn") await withdraw(ref).unwrap();
      else await review({ ...ref, decision: choice, reason: reason.trim() }).unwrap();
      notify("Décision enregistrée.", "success");
    } catch (err) {
      setError(getApiErrorMessage(err, "Impossible de modifier cette proposition."));
    }
  }
  return (
    <article className={s.offer}>
      <div className={s.row}>
        <h3>
          {item.code} · {item.title}
        </h3>
        <b>{states[item.state]}</b>
      </div>
      <p>
        {item.discountPercent} % · {n(item.maxUses)} utilisations maximum{mine ? " · Votre proposition" : ""}
      </p>
      <p className={s.muted}>
        Du {momentFr(item.startsAt)} au {momentFr(item.endsAt)} à Kinshasa
      </p>
      {item.reason && <p>Motif de la décision · {item.reason}</p>}
      {item.state === "pending" &&
        (mine ? (
          <div>
            <button className={s.button} disabled={busy} onClick={() => void act("withdrawn")}>
              Retirer la proposition
            </button>
          </div>
        ) : (
          superAdmin && (
            <div className={s.actions}>
              <label>
                Motif de la décision
                <input value={reason} maxLength={250} onChange={(e) => setReason(e.target.value)} />
              </label>
              <button
                className={s.primary}
                disabled={!reason.trim() || busy || Date.parse(item.endsAt) <= Date.now()}
                onClick={() => void act("approved")}
              >
                Approuver
              </button>
              <button
                className={s.button}
                disabled={!reason.trim() || busy}
                onClick={() => void act("rejected")}
              >
                Refuser
              </button>
            </div>
          )
        ))}
      {error && (
        <p className={s.notice} role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

export function Promotions({ actor, superAdmin }: { actor: string; superAdmin: boolean }) {
  const [page, setPage] = useState(1);
  const [adding, toggle] = useState(false);
  const q = useMarketingPromotionsQuery({ page, limit: pageSize }, { refetchOnMountOrArgChange: true });
  return (
    <div className={s.stack}>
      <div className={s.row}>
        <h2>Propositions de promotion</h2>
        <button className={adding ? s.button : s.primary} onClick={() => toggle(!adding)}>
          {adding ? (
            "Fermer"
          ) : (
            <>
              <Plus size={16} />
              Proposer une offre
            </>
          )}
        </button>
      </div>
      <p className={s.muted}>
        Un super administrateur distinct de l’auteur valide l’offre. L’approbation ne déclenche aucune réduction
        au paiement.
      </p>
      {adding && (
        <NewOffer
          done={() => {
            toggle(false);
            setPage(1);
          }}
        />
      )}
      {q.error || !q.currentData ? (
        <QueryState query={q} />
      ) : (
        <>
          <div className={s.board}>
            {q.currentData.items.length ? (
              q.currentData.items.map((item) => (
                <OfferRow key={item.id} actor={actor} superAdmin={superAdmin} item={item} />
              ))
            ) : (
              <p className={s.blank}>Aucune offre proposée.</p>
            )}
          </div>
          <Pager total={q.currentData.total} page={page} change={setPage} />
        </>
      )}
    </div>
  );
}
