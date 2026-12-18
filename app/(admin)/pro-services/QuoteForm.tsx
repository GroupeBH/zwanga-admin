"use client";
import { useState } from "react";
import { CircleAlert, CircleCheck, Plus, Trash2 } from "lucide-react";
import { useProCaseActionMutation } from "@/lib/features/proServices/proServicesApi";
import {
  minorInput,
  monthlyInstallments,
  parseMinor,
  scheduleGap,
  type InstallmentDraft,
} from "@/lib/features/proServices/quoteSchedule";
import {
  amount,
  minor,
  type Offering,
  type ServiceCase,
} from "@/lib/features/proServices/types";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import s from "./services.module.css";
import { DocumentQuoteFields } from './DocumentQuoteFields';
import { documentQuoteCosts } from '@/lib/features/proServices/documentQuoteCosts';
import { calculateContractFees } from '@/lib/features/proServices/documentContract';

type Row = InstallmentDraft & { key: number };

export function QuoteForm({
  item,
  offering,
  onDone,
  onCancel,
}: {
  item: ServiceCase;
  offering?: Offering;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [send, state] = useProCaseActionMutation();
  const [error, setError] = useState("");
  const [manualTotal, setTotal] = useState(
    item.quote ? minorInput(item.quote.totalMinor) : "",
  );
  const [deposit, setDeposit] = useState(
    item.quote ? minorInput(item.quote.depositMinor) : "0",
  );
  const [currency, setCurrency] = useState<string>(item.quote?.currency ?? "CDF");
  const [rows, setRows] = useState<Row[]>(() =>
    (item.quote?.installments ?? []).map((line, key) => ({
      key,
      dueDate: line.dueDate.slice(0, 10),
      amount: minorInput(line.amountMinor),
    })),
  );
  const [nextKey, setNextKey] = useState(rows.length);
  const [count, setCount] = useState("12");
  const [firstDate, setFirstDate] = useState("");

  const edit = (key: number, patch: Partial<InstallmentDraft>) => {
    setError("");
    setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };
  const custody = offering?.terms?.custodyCodes ?? [];
  const contract = offering?.terms?.documentContract;
  const [prices, setPrices] = useState(() => item.application.documents.map(code => {
    const line = item.quote?.costBreakdown?.documents.find(row => row.code === code);
    return line ? minorInput(line.amountMinor) : '';
  }));
  const fees = contract && prices.every(price => parseMinor(price) !== null)
    && prices.reduce((sum, price) => sum + minor(price), 0) <= 1_000_000_000
    ? calculateContractFees(contract, prices) : null;
  const total = contract ? (fees ? minorInput(fees.total) : '') : manualTotal;
  const totalMinor = parseMinor(total), depositMinor = parseMinor(deposit);
  const toSchedule =
    totalMinor === null || depositMinor === null ? null : totalMinor - depositMinor;
  const gap = scheduleGap(total, deposit, rows);

  return (
    <form
      className={s.form}
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        const data = new FormData(event.currentTarget);
        try {
          const validUntil = new Date(String(data.get("validUntil")));
          const installments = rows.map((row, index) => {
            if (!row.dueDate) throw new Error(`Échéance ${index + 1} : indiquez la date.`);
            const dueDate = new Date(`${row.dueDate}T12:00:00Z`);
            if (!(dueDate > validUntil))
              throw new Error(`Échéance ${index + 1} : la date doit être postérieure à la date limite d’acceptation.`);
            return { dueDate: dueDate.toISOString(), amountMinor: minor(row.amount) };
          });
          const totalValue = minor(total), depositValue = minor(deposit);
          const planned = installments.reduce((sum, line) => sum + line.amountMinor, 0);
          if (totalValue - depositValue !== planned)
            throw new Error("L’échéancier doit couvrir exactement le total moins l’apport.");
          const retainedDocuments = data.getAll("retained").map((code) => ({
            code: String(code),
            label:
              offering?.documentOptions.find((doc) => doc.code === code)?.label ??
              String(code),
          }));
          await send({
            id: item.id,
            action: "quote",
            body: {
              currency: data.get("currency"),
              totalMinor: totalValue,
              depositMinor: depositValue,
              providerName: data.get("provider"),
              description: data.get("description"),
              validUntil: validUntil.toISOString(),
              installments,
              retainedDocuments,
              ...(contract && { contractOffer: { city: String(data.get('city')).trim(),
                expectedUpdatedAt: item.updatedAt, termsVersion: offering?.terms?.version,
                requiredPieces: String(data.get('pieces')).split(/\r?\n/).map(piece => piece.trim()).filter(Boolean) } }),
              ...(item.serviceCode === 'documents' ? documentQuoteCosts(data, item.application.documents, totalValue) : {}),
            },
          }).unwrap();
          onDone("Devis proposé au titulaire. Son acceptation reste indispensable.");
        } catch (reason) {
          setError(
            reason instanceof Error
              ? reason.message
              : getApiErrorMessage(reason, "Impossible de proposer le devis."),
          );
        }
      }}
    >
      <p className={s.muted}>
        Le total doit comprendre tous les coûts convenus. Aucun intérêt
        automatique ni frais caché.
        {item.quote &&
          ` Ce devis remplacera la version ${item.quote.version} : le titulaire devra accepter la nouvelle.`}
      </p>
      {!offering?.terms && (
        <p className={`${s.notice} ${s.noticeWarning}`}>
          <strong>Contrat non configuré.</strong> Le devis peut être préparé,
          mais ni accepté ni financé.
        </p>
      )}
      <div className={s.columns3}>
        <label>
          {contract ? 'Total calculé' : 'Total'}
          <input
            name="total"
            inputMode="decimal"
            required
            placeholder="0,00"
            value={total}
            readOnly={!!contract}
            onChange={(event) => {
              setError("");
              setTotal(event.target.value);
            }}
          />
        </label>
        <label>
          Apport
          <input
            name="deposit"
            inputMode="decimal"
            required
            value={deposit}
            onChange={(event) => {
              setError("");
              setDeposit(event.target.value);
            }}
          />
        </label>
        <label>
          Devise
          <select
            name="currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            <option>CDF</option>
            <option>USD</option>
          </select>
        </label>
      </div>
      {item.serviceCode === 'documents' && <DocumentQuoteFields item={item} offering={offering} currency={currency}
        fees={fees} onPrice={(index, value) => {
          const changed = prices.map((price, i) => i === index ? value : price);
          setPrices(changed);
        }} />}
      {contract && <fieldset><legend>Contrat personnalisé · {offering?.terms?.version}</legend>
        <div className={s.form}>
          {!item.ownerId && <p className={s.error}>Rattachez le compte du demandeur avant de proposer ce contrat.</p>}
          <label>Ville de signature<input name="city" minLength={2} maxLength={100} required defaultValue={item.quote?.contractOffer?.city} /></label>
          <label>Pièces à fournir · une par ligne<textarea name="pieces" rows={5} required
            defaultValue={item.quote?.contractOffer?.requiredPieces.join('\n') ?? 'Copie de la pièce d’identité\nTitre de propriété du véhicule'} /></label>
          <span className={s.hint}>Adaptez la liste aux documents demandés. Précisez les catégories, références et tarifs dans le détail des prestations.</span>
        </div>
      </fieldset>}
      <label>
        Prestataire payé
        <input
          name="provider"
          minLength={3}
          maxLength={200}
          required
          defaultValue={item.quote?.providerName}
        />
      </label>
      <label>
        Détail des prestations et coûts
        <textarea
          name="description"
          minLength={10}
          maxLength={3000}
          required
          defaultValue={item.quote?.description}
        />
      </label>
      <label>
        {contract ? 'Date limite de vérification des signatures' : 'Date limite d’acceptation'}
        <input name="validUntil" type="datetime-local" required />
        <span className={s.hint}>
          {contract ? 'Prévoyez le temps de relire, signer et vérifier les deux exemplaires avant cette date.' :
            'Passé cette date, le titulaire ne peut plus accepter le devis.'}
        </span>
      </label>

      <fieldset>
        <legend>Échéancier du reste à payer</legend>
        <div className={s.form}>
          <p className={s.hint}>
            Les échéances couvrent exactement le total moins l’apport. Chacune
            doit être postérieure à la date limite d’acceptation.
          </p>
          {!!rows.length && (
            <div className={s.installments}>
              {rows.map((row, index) => (
                <div key={row.key} className={s.installmentRow}>
                  <span>{index + 1}</span>
                  <input
                    type="date"
                    required
                    aria-label={`Date de l’échéance ${index + 1}`}
                    value={row.dueDate}
                    onChange={(event) => edit(row.key, { dueDate: event.target.value })}
                  />
                  <input
                    inputMode="decimal"
                    required
                    placeholder={`Montant en ${currency}`}
                    aria-label={`Montant de l’échéance ${index + 1} en ${currency}`}
                    value={row.amount}
                    onChange={(event) => edit(row.key, { amount: event.target.value })}
                  />
                  <button
                    type="button"
                    className={s.iconButton}
                    aria-label={`Supprimer l’échéance ${index + 1}`}
                    onClick={() => {
                      setError("");
                      setRows((list) => list.filter((line) => line.key !== row.key));
                    }}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className={s.actions}>
            <button
              type="button"
              className={`${s.button} ${s.secondary} ${s.small}`}
              onClick={() => {
                setError("");
                setRows((list) => [
                  ...list,
                  {
                    key: nextKey,
                    dueDate: "",
                    amount: gap !== null && gap > 0 ? minorInput(gap) : "",
                  },
                ]);
                setNextKey((key) => key + 1);
              }}
            >
              <Plus size={15} aria-hidden="true" />
              Ajouter une échéance
            </button>
          </div>
          <div className={s.generator}>
            <label>
              Mensualités
              <input
                type="number"
                min={1}
                max={36}
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </label>
            <label>
              Première échéance
              <input
                type="date"
                value={firstDate}
                onChange={(event) => setFirstDate(event.target.value)}
              />
            </label>
            <button
              type="button"
              className={`${s.button} ${s.secondary}`}
              onClick={() => {
                try {
                  if (toSchedule === null) throw new Error("Renseignez d’abord le total et l’apport.");
                  const generated = monthlyInstallments(toSchedule, Number(count), firstDate);
                  setRows(generated.map((line, index) => ({ ...line, key: nextKey + index })));
                  setNextKey((key) => key + generated.length);
                  setError("");
                } catch (reason) {
                  setError((reason as Error).message);
                }
              }}
            >
              {rows.length ? "Recalculer l’échéancier" : "Répartir en mensualités"}
            </button>
          </div>
          {gap === null ? (
            <p className={s.balance}>
              Renseignez le total, l’apport et chaque montant pour vérifier
              l’échéancier.
            </p>
          ) : gap === 0 ? (
            <p className={`${s.balance} ${s.balanceOk}`} role="status">
              <CircleCheck size={16} aria-hidden="true" />
              {toSchedule === 0
                ? "Rien à échelonner : l’apport couvre le total."
                : `L’échéancier couvre exactement les ${amount(toSchedule ?? 0, currency)} restants.`}
            </p>
          ) : (
            <p className={`${s.balance} ${s.balanceBad}`} role="status">
              <CircleAlert size={16} aria-hidden="true" />
              {gap > 0
                ? `Il reste ${amount(gap, currency)} à répartir.`
                : `L’échéancier dépasse le reste à payer de ${amount(-gap, currency)}.`}
            </p>
          )}
        </div>
      </fieldset>

      {!!custody.length && (
        <fieldset>
          <legend>Originaux conservés en garantie</legend>
          <div className={s.form}>
            <p className={s.hint}>
              Seuls les originaux autorisés par le contrat sont sélectionnables.
            </p>
            {custody.map((code) => (
              <label key={code} className={s.check}>
                <input
                  type="checkbox"
                  name="retained"
                  value={code}
                  defaultChecked={item.quote?.retainedDocuments.some(
                    (doc) => doc.code === code,
                  )}
                />
                {offering?.documentOptions.find((doc) => doc.code === code)
                  ?.label ?? code}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.actions}>
        <button className={s.button} disabled={state.isLoading || (!!contract && (!item.ownerId || !fees || fees.total !== totalMinor || !rows.length))}>
          {state.isLoading ? "Enregistrement…" : "Proposer le devis au titulaire"}
        </button>
        <button
          type="button"
          className={`${s.button} ${s.secondary}`}
          disabled={state.isLoading}
          onClick={onCancel}
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
