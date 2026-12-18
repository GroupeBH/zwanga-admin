"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { notify } from "@/app/components/ui/Feedback";
import {
  CASE_STEPS,
  caseNextStep,
  casePanelLabel,
  caseStepIndex,
  isClosingPanel,
  type CasePanel,
} from "@/lib/features/proServices/caseWorkflow";
import {
  amount,
  documentVehicleLabels,
  labels,
  type Offering,
  type ServiceCase,
} from "@/lib/features/proServices/types";
import {
  CustodyRegister,
  FinanceSummary,
  LedgerForm,
  OwnerForm,
  StatusForm,
} from "./CaseOperations";
import { PackCaseEstimate } from "./DocumentPacks";
import { QuoteForm } from "./QuoteForm";
import { DocumentQuoteSummary } from './DocumentQuoteSummary';
import { DocumentContractPanel } from './DocumentContractPanel';
import { statusBadge } from "./statusBadge";
import shared from "../styles/page.module.css";
import s from "./services.module.css";

const TURN = {
  team: { label: "À faire maintenant", className: s.nextTeam },
  customer: { label: "En attente du demandeur", className: s.nextCustomer },
  closed: { label: "Dossier clos", className: s.nextClosed },
} as const;

const date = (value: string) => new Date(value).toLocaleDateString("fr-FR");

/** A dossier, led by the action it is waiting for. */
export function CaseDetail({ item, offering, documentLabel }: {
  item: ServiceCase;
  offering?: Offering;
  documentLabel: (serviceCode: string, code: string) => string;
}) {
  const [chosen, setChosen] = useState<CasePanel | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const next = caseNextStep(item);
  const allowed = next.primary ? [next.primary, ...next.others] : next.others;
  // A refreshed dossier may no longer allow the action that was being prepared.
  const panel = chosen && allowed.includes(chosen) ? chosen : null;

  useEffect(() => {
    if (panel) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [panel]);

  const close = () => setChosen(null);
  const done = (message: string) => {
    setChosen(null);
    notify(message, "success");
  };
  const stepIndex = caseStepIndex(item.status);
  const regular = next.others.filter((action) => !isClosingPanel(action));
  const closing = next.others.filter(isClosingPanel);
  const turn = TURN[next.turn];
  const modified =
    item.status === "submitted" &&
    item.events.some(
      (event) =>
        event.action === "application_updated" &&
        event.detail?.editMode === "full" &&
        event.detail.invalidatedQuoteVersion != null,
    );
  const documentsAdded = item.events.some(
    (event) =>
      event.action === "application_updated" &&
      event.detail?.editMode === "add_documents",
  );
  const { application, quote } = item;

  return (
    <div className={s.drawerBody}>
      {stepIndex >= 0 && (
        <ol className={s.steps} aria-label="Progression du dossier">
          {CASE_STEPS.map((step, index) => (
            <li
              key={step.status}
              aria-current={index === stepIndex ? "step" : undefined}
              className={`${s.step} ${
                index < stepIndex || item.status === "completed"
                  ? s.stepDone
                  : index === stepIndex
                    ? item.status === "needs_info"
                      ? `${s.stepCurrent} ${s.stepPaused}`
                      : s.stepCurrent
                    : ""
              }`}
            >
              {quote?.intake && step.status === 'quoted' ? 'Rendez-vous' : quote?.intake && step.status === 'accepted' ? 'Entériné' : step.label}
            </li>
          ))}
        </ol>
      )}

      {modified && (
        <p className={`${s.notice} ${s.noticeWarning}`}>
          Le titulaire a modifié sa demande avant d’accepter le devis : l’ancien
          devis ne peut plus être accepté. Étudiez la demande modifiée et
          émettez un nouveau devis.
        </p>
      )}
      {application.relatedDocumentCaseId && <p className={s.notice}>
        Demande liée au dossier {application.relatedDocumentCaseId}. {quote?.intake
          ? 'Le demandeur a signé un contrat distinct. Vérifiez le règlement du dossier initial avant validation.'
          : 'Émettez un devis distinct. Tout engagement ou remboursement en cours doit être clôturé avant un nouvel accord.'}
      </p>}
      {documentsAdded && (
        <p className={`${s.notice} ${s.noticeWarning}`}>
          Des documents complémentaires ont été demandés. Consultez l’historique pour retrouver le dossier lié.
          Les anciens ajouts sans dossier lié nécessitent un examen manuel ; ne modifiez pas le contrat initial.
        </p>
      )}

      <section className={`${s.next} ${turn.className}`} aria-label="Prochaine étape">
        <p className={s.eyebrow}>{turn.label}</p>
        <h3>{next.title}</h3>
        <p className={s.muted}>{next.text}</p>
        {next.primary && (
          <div className={s.actions}>
            <button
              type="button"
              className={s.button}
              aria-pressed={panel === next.primary}
              onClick={() => setChosen(next.primary!)}
            >
              {casePanelLabel(next.primary, item)}
            </button>
          </div>
        )}
        {!!next.others.length && (
          <div className={s.otherActions}>
            <p className={s.eyebrow}>Autres actions</p>
            <div className={s.actions}>
              {regular.map((action) => (
                <button
                  key={action}
                  type="button"
                  className={`${s.button} ${s.secondary} ${s.small}`}
                  aria-pressed={panel === action}
                  onClick={() => setChosen(action)}
                >
                  {casePanelLabel(action, item)}
                </button>
              ))}
              {closing.map((action) => (
                <button
                  key={action}
                  type="button"
                  className={`${s.button} ${s.danger} ${s.small}`}
                  aria-pressed={panel === action}
                  onClick={() => setChosen(action)}
                >
                  {casePanelLabel(action, item)}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {quote?.contract && <DocumentContractPanel key={quote.contract.digest} item={item} onDone={done} />}
      {panel && (
        <section
          ref={panelRef}
          className={s.panel}
          aria-label={casePanelLabel(panel, item)}
        >
          <div className={s.panelHead}>
            <h3>{casePanelLabel(panel, item)}</h3>
            <button
              type="button"
              className={s.iconButton}
              aria-label="Fermer ce formulaire"
              onClick={close}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          {panel === "quote" ? (
            <QuoteForm
              key={`${quote?.version ?? 0}:${item.updatedAt}:${offering?.terms?.version}`}
              item={item}
              offering={offering}
              onDone={done}
              onCancel={close}
            />
          ) : panel === "owner" ? (
            <OwnerForm item={item} onDone={done} onCancel={close} />
          ) : panel === "ledger" ? (
            <LedgerForm item={item} onDone={done} onCancel={close} />
          ) : (
            <StatusForm
              key={panel}
              item={item}
              target={panel.slice("status:".length)}
              onDone={done}
              onCancel={close}
            />
          )}
        </section>
      )}

      <section className={s.block} aria-label="Demande">
        <h3>Demande</h3>
        <dl className={s.facts}>
          <div>
            <dt>Téléphone</dt>
            <dd>
              {application.phone ? (
                <a href={`tel:${application.phone}`}>{application.phone}</a>
              ) : (
                "—"
              )}
            </dd>
          </div>
          <div>
            <dt>Compte titulaire</dt>
            <dd>
              {item.ownerId
                ? "Rattaché"
                : "Non rattaché (demande web)"}
            </dd>
          </div>
          <div>
            <dt>Origine</dt>
            <dd>{item.origin === "web" ? "Site web" : "Application"}</dd>
          </div>
          <div>
            <dt>Soumise le</dt>
            <dd>{date(item.createdAt)}</dd>
          </div>
          <div className={s.factWide}>
            <dt>Véhicule</dt>
            <dd>
              {application.documentVehicleType && (
                <strong>
                  {documentVehicleLabels[application.documentVehicleType]}
                </strong>
              )}
              {application.documentVehicleType &&
                (application.vehicleDescription || application.plate) &&
                " · "}
              {[application.vehicleDescription, application.plate]
                .filter(Boolean)
                .join(" · ") ||
                (application.documentVehicleType ? "" : "—")}
            </dd>
          </div>
          <div className={s.factWide}>
            <dt>Documents demandés</dt>
            <dd>
              {application.documents.length ? (
                <ul className={s.tags}>
                  {application.documents.map((code) => (
                    <li key={code} className={s.tag}>
                      {documentLabel(item.serviceCode, code)}
                    </li>
                  ))}
                </ul>
              ) : (
                "—"
              )}
            </dd>
          </div>
          {application.description && (
            <div className={s.factWide}>
              <dt>Précisions du demandeur</dt>
              <dd>{application.description}</dd>
            </div>
          )}
          {!!item.customerMessage && (
            <div className={s.factWide}>
              <dt>Dernier message affiché au titulaire</dt>
              <dd>{item.customerMessage}</dd>
            </div>
          )}
        </dl>
      </section>

      {application.documentPackEstimate && (
        <PackCaseEstimate pack={application.documentPackEstimate} />
      )}

      {quote && (
        <section className={s.block} aria-label={quote.intake ? "Contrat" : "Devis"}>
          <div className={s.blockHead}>
            <h3>{quote.intake ? 'Contrat' : 'Devis'} v{quote.version}</h3>
            <span
              className={`${shared.badge} ${
                item.acceptedAt
                  ? shared.badgeSuccess
                  : item.canAccept
                    ? ""
                    : shared.badgeWarning
              }`}
            >
              {item.acceptedAt
                ? `Accepté le ${new Date(item.acceptedAt).toLocaleString("fr-FR")}`
                : item.awaitingSignatures ? "Signatures à vérifier" : item.canAccept
                  ? "En attente de l’acceptation du titulaire"
                  : "Acceptation verrouillée"}
            </span>
          </div>
          {!item.acceptedAt && !item.canAccept && !item.awaitingSignatures && (
            <p className={s.muted}>
              {item.blockedByCommitment
                ? 'Contrat signé. Clôturez le dossier en cours et vérifiez son règlement avant de fixer le rendez-vous.'
                : 'Acceptation verrouillée (contrat, ouverture ou validité).'}
            </p>
          )}
          <div className={s.tiles}>
            <div className={`${s.tile} ${s.tileStrong}`}>
              <small>Total</small>
              <strong>{amount(quote.totalMinor, quote.currency)}</strong>
            </div>
            <div className={s.tile}>
              <small>Apport</small>
              <strong>{amount(quote.depositMinor, quote.currency)}</strong>
            </div>
            <div className={s.tile}>
              <small>À échelonner</small>
              <strong>
                {amount(quote.totalMinor - quote.depositMinor, quote.currency)}
              </strong>
            </div>
          </div>
          <p>{quote.description}</p>
          <DocumentQuoteSummary quote={quote} options={offering?.documentOptions} />
          <dl className={s.facts}>
            <div>
              <dt>Prestataire</dt>
              <dd>{quote.providerName}</dd>
            </div>
            {quote.validUntil && (
              <div>
                <dt>Valable jusqu’au</dt>
                <dd>{new Date(quote.validUntil).toLocaleString("fr-FR")}</dd>
              </div>
            )}
          </dl>
          {!!quote.installments?.length && (
            <>
              <h4>Échéancier · {quote.installments.length} échéance{quote.installments.length > 1 ? "s" : ""}</h4>
              <ul className={s.plainList}>
                {quote.installments.map((line, index) => (
                  <li key={`${line.dueDate}-${index}`}>
                    <span>{date(line.dueDate)}</span>
                    <strong>{amount(line.amountMinor, quote.currency)}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!!quote.retainedDocuments?.length && (
            <>
              <h4>Originaux conservés en garantie</h4>
              <ul className={s.tags}>
                {quote.retainedDocuments.map((doc) => (
                  <li key={doc.code} className={s.tag}>
                    {doc.label}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {item.acceptedAt && (
        <FinanceSummary
          item={item}
          badgeClass={`${shared.badge} ${shared.badgeSuccess}`}
          onRecord={() => setChosen("ledger")}
        />
      )}
      {item.acceptedAt && !!item.documents.length && (
        <CustodyRegister item={item} badgeClass={statusBadge} onDone={done} />
      )}

      <section className={s.block} aria-label="Historique">
        <h3>Historique</h3>
        {item.events.length ? (
          <ol className={s.timeline}>
            {item.events.map((event) => (
              <li key={event.id}>
                <span>
                  {labels[event.action] ?? event.action}
                  {event.detail?.resultCaseId && ` · Nouveau dossier lié : ${event.detail.resultCaseId}`}
                  {!!event.detail?.addedDocuments?.length &&
                    ` · Documents ajoutés : ${event.detail.addedDocuments
                      .map((code) => documentLabel(item.serviceCode, code))
                      .join(", ")}`}
                </span>
                <time dateTime={event.createdAt}>
                  {new Date(event.createdAt).toLocaleString("fr-FR")}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className={s.muted}>Aucun événement enregistré.</p>
        )}
      </section>
    </div>
  );
}
