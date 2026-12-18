"use client";

import Link from "next/link";
import { useState } from "react";
import { useGetProAccessQuery } from "@/lib/features/assetCredits/proCreditApi";
import {
  useGetCreditRefundBacklogQuery,
  useGetCreditRefundReviewsQuery,
} from "@/lib/features/creditRefunds/api";
import {
  REVIEW_LABELS,
  refundError,
  validReviewId,
} from "@/lib/features/creditRefunds/policy";
import { useUrlState } from "@/lib/utils/useUrlState";
import { OpenRefundReview } from "./RefundActions";
import { RefundDetail } from "./RefundDetail";
import { RefundPager } from "./RefundHistory";
import shared from "../../styles/page.module.css";
import layout from "../../espaces-partenaires/partner-spaces.module.css";

export default function RefundReviews() {
  const access = useGetProAccessQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const [tab, setTab] = useState<"reviews" | "backlog">("reviews");
  const [selected, setSelected] = useUrlState<string>("review", "");
  const readable =
    !access.isFetching &&
    !access.error &&
    access.currentData?.refundRead === true;
  const writable = readable && access.currentData?.refundWrite === true;
  return (
    <div className={shared.page}>
      <header className={layout.header}>
        <div>
          <h1>Retours et revue financière</h1>
          <p className={shared.mutedText}>
            Propositions motivées et double validation indépendante des retours
            et refus Zwanga Pro.
          </p>
        </div>
        <Link
          href="/zwanga-services/credits"
          className={shared.secondaryButton}
        >
          Gestion du crédit
        </Link>
      </header>
      <p className={layout.note}>
        Approuver ne rembourse pas. Les soldes et la suspension du recouvrement
        restent inchangés.
      </p>
      {access.isFetching ? (
        <p role="status">Vérification des habilitations…</p>
      ) : null}
      {!readable && !access.isFetching ? (
        <section className={shared.section}>
          <p role="alert">
            {access.error
              ? refundError(access.error)
              : "Accès réservé aux responsables financiers globaux et auditeurs habilités. Si le backend n’est pas à jour, cette rubrique reste indisponible."}
          </p>
          <button
            type="button"
            className={shared.secondaryButton}
            onClick={() => access.refetch()}
          >
            Revérifier les droits
          </button>
        </section>
      ) : null}
      {readable ? (
        <>
          {!writable ? (
            <p className={layout.note}>
              Lecture seule : les propositions et décisions exigent une
              habilitation de gestion ou de comptabilité.
            </p>
          ) : null}
          <div
            className={shared.subTabs}
            role="group"
            aria-label="Files de revue"
          >
            <button
              type="button"
              aria-pressed={tab === "reviews"}
              className={
                tab === "reviews" ? shared.subTabActive : shared.subTab
              }
              onClick={() => setTab("reviews")}
            >
              Dossiers de revue
            </button>
            <button
              type="button"
              aria-pressed={tab === "backlog"}
              className={
                tab === "backlog" ? shared.subTabActive : shared.subTab
              }
              onClick={() => setTab("backlog")}
            >
              Anciens retours sans dossier
            </button>
          </div>
          {tab === "reviews" ? (
            <ReviewQueue onSelect={setSelected} />
          ) : (
            <BacklogQueue
              canWrite={writable}
              onSelect={(id) => {
                setSelected(id);
                setTab("reviews");
              }}
            />
          )}
          {selected && !validReviewId(selected) ? (
            <p role="alert">Identifiant de dossier invalide.</p>
          ) : null}
          {validReviewId(selected) ? (
            <RefundDetail key={selected} id={selected} canWrite={writable} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function ReviewQueue({ onSelect }: { onSelect: (id: string) => void }) {
  const [after, setAfter] = useState<string>();
  const query = useGetCreditRefundReviewsQuery(after, {
    refetchOnMountOrArgChange: true,
  });
  const ready = !query.isFetching && !query.error && !!query.currentData;
  return (
    <section
      className={shared.section}
      aria-label="Dossiers de revue"
      aria-busy={query.isFetching}
    >
      <div className={shared.sectionHeader}>
        <h2>Dossiers, y compris les approbations non exécutées</h2>
        <button
          type="button"
          className={shared.secondaryButton}
          disabled={query.isFetching}
          onClick={() => query.refetch()}
        >
          Actualiser la file
        </button>
      </div>
      {query.error ? (
        <p role="alert" className={layout.error}>
          {refundError(query.error)}
        </p>
      ) : null}
      {query.isFetching ? <p role="status">Chargement des dossiers…</p> : null}
      {ready ? (
        query.currentData!.items.length ? (
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Dossier / contrat</th>
                  <th>État</th>
                  <th>Ouverture</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {query.currentData!.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.id}
                      <br />
                      {row.creditId}
                    </td>
                    <td>{REVIEW_LABELS[row.status] ?? "État inconnu"}</td>
                    <td>{new Date(row.createdAt).toLocaleString("fr-FR")}</td>
                    <td>
                      <button
                        type="button"
                        className={shared.secondaryButton}
                        onClick={() => onSelect(row.id)}
                      >
                        Examiner
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Aucun dossier sur cette page.</p>
        )
      ) : null}
      <RefundPager
        after={after}
        next={query.currentData?.nextCursor}
        busy={!ready}
        onPage={setAfter}
      />
    </section>
  );
}

export function BacklogQueue({
  canWrite,
  onSelect,
}: {
  canWrite: boolean;
  onSelect: (id: string) => void;
}) {
  const [after, setAfter] = useState<string>(),
    [selected, setSelected] = useState("");
  const [generation, setGeneration] = useState(0),
    [busy, setBusy] = useState(false);
  const query = useGetCreditRefundBacklogQuery(after, {
    refetchOnMountOrArgChange: true,
  });
  const ready = !query.isFetching && !query.error && !!query.currentData;
  const selectedRow = query.currentData?.items.find(
    (row) => row.id === selected,
  );
  return (
    <section
      className={shared.section}
      aria-label="Retours sans dossier"
      aria-busy={query.isFetching || busy}
    >
      <div className={shared.sectionHeader}>
        <h2>Anciens retours ou refus sans revue</h2>
        <button
          type="button"
          className={shared.secondaryButton}
          disabled={query.isFetching || busy}
          onClick={() => {
            setGeneration((n) => n + 1);
            void query.refetch();
          }}
        >
          Actualiser les anciens retours
        </button>
      </div>
      {query.error ? (
        <p role="alert" className={layout.error}>
          {refundError(query.error)}
        </p>
      ) : null}
      {query.isFetching ? <p role="status">Chargement des contrats…</p> : null}
      {ready ? (
        query.currentData!.items.length ? (
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Contrat</th>
                  <th>Livraison</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {query.currentData!.items.map((row) => (
                  <tr key={row.id}>
                    <td>{row.id}</td>
                    <td>
                      {row.deliveryState === "returned" ? "Retourné" : "Refusé"}
                    </td>
                    <td>
                      {canWrite ? (
                        <button
                          type="button"
                          className={shared.secondaryButton}
                          disabled={busy}
                          onClick={() => setSelected(row.id)}
                        >
                          Préparer la revue
                        </button>
                      ) : (
                        "Lecture seule"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Aucun ancien retour sans dossier sur cette page.</p>
        )
      ) : null}
      {selectedRow && !query.error ? (
        <OpenRefundReview
          key={`${selected}:${generation}`}
          id={selected}
          disabled={!ready || !canWrite}
          onBusy={setBusy}
          onComplete={(result) => onSelect(result.id)}
        />
      ) : null}
      <RefundPager
        after={after}
        next={query.currentData?.nextCursor}
        busy={!ready || busy}
        onPage={(cursor) => {
          setSelected("");
          setAfter(cursor);
        }}
      />
    </section>
  );
}
