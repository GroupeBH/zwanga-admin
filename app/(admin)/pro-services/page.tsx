"use client";
import { useEffect, useMemo, useState } from "react";
import {
  useProCatalogueQuery,
  useProCasesQuery, useExportCasesPageMutation,
} from "@/lib/features/proServices/proServicesApi";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import {
  CASE_STATUSES,
  caseHints,
  caseTurn,
} from "@/lib/features/proServices/caseWorkflow";
import { labels } from "@/lib/features/proServices/types";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { datedExportName, downloadBlob } from "@/lib/utils/downloadBlob";
import { CaseDrawer } from "./CaseDrawer";
import { IntakeConfiguration } from './IntakeConfiguration';
import { ServiceConfiguration } from "./ServiceConfiguration";
import { ServicesTabs } from "./ServicesTabs";
import { statusBadge } from "./statusBadge";
import { Download, Info, RotateCcw } from "lucide-react";
import shared from "../styles/page.module.css";
import s from "./services.module.css";

function dayBoundary(value: string, next = false) {
  if (!value) return undefined;
  const date = new Date(value + "T00:00:00");
  if (next) date.setDate(date.getDate() + 1);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}
const DOTS = { team: s.dotTeam, customer: s.dotCustomer, closed: s.dotClosed };
const AVAILABILITY = {
  open: { label: "Demandes ouvertes", className: shared.badgeSuccess },
  paused: { label: "Service en pause", className: shared.badgeWarning },
  coming_soon: { label: "Ouverture à venir", className: "" },
};

/** « aujourd’hui », « hier », « il y a 4 jours » : how long a request has been waiting. */
function age(value: string) {
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  return days <= 0 ? "aujourd’hui" : days === 1 ? "hier" : `il y a ${days} jours`;
}

export default function ProServicesPage() {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors[cursors.length - 1];
  const [status, setStatus] = useState("");
  const [documentCode, setDocumentCode] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [id, setId] = useState("");

  const catalogue = useProCatalogueQuery();
  const filters = {
    status: status || undefined,
    search: search || undefined,
    documentCode: documentCode || undefined,
    from: dayBoundary(from),
    toExclusive: dayBoundary(to, true),
  };
  const list = useProCasesQuery({ ...filters, cursor }, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
    pollingInterval: 30000,
    skipPollingIfUnfocused: true,
  });
  const [loadExportPage] = useExportCasesPageMutation();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const profile = useGetCurrentUserProfileQuery();

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchDraft.trim());
      setCursors([]);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchDraft]);

  const documents = useMemo(
    () => catalogue.data?.find((service) => service.code === "documents"),
    [catalogue.data],
  );
  const documentOptions = documents?.documentOptions ?? [];
  const serviceName = (code: string) =>
    catalogue.data?.find((service) => service.code === code)?.name ?? code;
  const documentLabel = (serviceCode: string, code: string) =>
    catalogue.data
      ?.find((service) => service.code === serviceCode)
      ?.documentOptions.find((doc) => doc.code === code)?.label ?? code;

  const rows = list.currentData?.items ?? [];

  const hasFilters = !!(status || documentCode || from || to || searchDraft);
  const resetPaging = () => setCursors([]);
  const reset = () => {
    setStatus("");
    setDocumentCode("");
    setFrom("");
    setTo("");
    setSearchDraft("");
    setSearch("");
    resetPaging();
  };

  const handleExport = async () => {
    if (exporting || search !== searchDraft.trim()) return;
    setExporting(true);
    setExportError("");
    const cell = (value: string) => {
      const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
      return '"' + safe.replace(/"/g, '""') + '"';
    };
    try {
      const ids = new Set<string>();
      const cursorsSeen = new Set<string>();
      const lines: string[] = [];
      let next: string | undefined;
      do {
        const request = loadExportPage({ ...filters, cursor: next });
        const page = await request.unwrap().finally(() => request.reset());
        for (const row of page.items) {
          if (ids.has(row.id)) continue;
          ids.add(row.id);
          lines.push([
            row.fullName,
            row.phone ?? "",
            serviceName(row.serviceCode),
            (row.documentCodes ?? []).map((code) => documentLabel(row.serviceCode, code)).join(", "),
            new Date(row.createdAt).toLocaleDateString("fr-FR"),
            labels[row.status] ?? row.status,
          ].map(cell).join(";"));
        }
        next = page.nextCursor ?? undefined;
        if (next) {
          if (cursorsSeen.has(next)) throw new Error("Pagination interrompue");
          cursorsSeen.add(next);
        }
      } while (next);
      const header = ["Demandeur", "Téléphone", "Service", "Documents", "Soumise le", "Statut"];
      const csv = "\ufeff" + [header.map(cell).join(";"), ...lines].join("\r\n");
      downloadBlob(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
        datedExportName("demandes-documents-zwanga").replace(/\.xls$/, ".csv"),
      );
    } catch {
      setExportError("Export interrompu. Aucun fichier créé. Réessayez.");
    } finally {
      setExporting(false);
    }
  };

  const waiting = rows.filter((row) => ((row.awaitingSignatures || row.appointmentState === 'unavailable') && row.appointmentState !== 'proposed') || caseTurn(row.status) === "team").length;
  const availability = documents && AVAILABILITY[documents.availability];

  return (
    <div className={shared.page}>
      <section className={shared.section}>
        <div className={s.pageHead}>
          <div>
            <div className={s.titleLine}>
              <h1>Démarches et documents</h1>
              {availability && (
                <span className={`${shared.badge} ${availability.className}`}>
                  {availability.label}
                </span>
              )}
            </div>
            <p className={shared.filterSummary}>
              {rows.length} demande{rows.length > 1 ? "s" : ""} affichée
              {rows.length > 1 ? "s" : ""}
              {waiting ? ` · ${waiting} à traiter par l’équipe` : ""}
              {status ? ` · ${labels[status]}` : ""}
              {documentCode
                ? ` · ${documentOptions.find((doc) => doc.code === documentCode)?.label ?? documentCode}`
                : ""}
              {from ? ` · soumises du ${from.split("-").reverse().join("/")}` : ""}
              {to ? ` · jusqu'au ${to.split("-").reverse().join("/")}` : ""}
            </p>
          </div>
          <button
            type="button"
            className={shared.secondaryButton}
            onClick={() => list.refetch()} disabled={list.isFetching}>Actualiser</button>
          <button type="button" className={shared.secondaryButton} onClick={handleExport}
            disabled={!rows.length || list.isFetching || list.isError || exporting || searchDraft.trim() !== search}
            title="Exporter toutes les demandes filtrées (CSV)"
          >
            <Download size={16} aria-hidden="true" />
            {exporting ? "Export en cours…" : "Exporter"}
          </button>
        </div>

        {exportError && <p role="alert" className={s.error}>{exportError}</p>}
        <ServicesTabs active="cases" />

        <div className={s.chips} role="group" aria-label="Filtrer par statut">
          <button
            type="button"
            className={status ? s.chip : `${s.chip} ${s.chipActive}`}
            aria-pressed={!status}
            onClick={() => {
              setStatus("");
              resetPaging();
            }}
          >
            Toutes
          </button>
          {CASE_STATUSES.map((key) => (
            <button
              type="button"
              key={key}
              className={status === key ? `${s.chip} ${s.chipActive}` : s.chip}
              aria-pressed={status === key}
              onClick={() => {
                setStatus(status === key ? "" : key);
                resetPaging();
              }}
            >
              <span className={`${s.dot} ${DOTS[caseTurn(key)]}`} aria-hidden="true" />
              {labels[key]}
            </button>
          ))}
        </div>
        <p className={s.legend}>
          <span>
            <span className={`${s.dot} ${s.dotTeam}`} aria-hidden="true" />À traiter
            par l’équipe
          </span>
          <span>
            <span className={`${s.dot} ${s.dotCustomer}`} aria-hidden="true" />
            En attente du demandeur
          </span>
          <span>
            <span className={`${s.dot} ${s.dotClosed}`} aria-hidden="true" />
            Dossier clos
          </span>
        </p>

        <div className={`${shared.toolbar} ${s.filters}`}>
          <div className={shared.filterField}>
            <label className={shared.filterLabel} htmlFor="svc-search">
              Rechercher un demandeur
            </label>
            <input
              id="svc-search" maxLength={180}
              className={shared.filterSearch}
              placeholder="Nom ou téléphone"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
          </div>
          <div className={shared.filterField}>
            <label className={shared.filterLabel} htmlFor="svc-doc">
              Type de document
            </label>
            <select
              id="svc-doc"
              value={documentCode}
              onChange={(event) => {
                setDocumentCode(event.target.value);
                resetPaging();
              }}
            >
              <option value="">Tous les documents</option>
              {documentOptions.map((doc) => (
                <option key={doc.code} value={doc.code}>
                  {doc.label}
                </option>
              ))}
            </select>
          </div>
          <div className={shared.filterField}>
            <label className={shared.filterLabel} htmlFor="svc-from">
              Soumise du
            </label>
            <input
              id="svc-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => {
                setFrom(event.target.value);
                resetPaging();
              }}
            />
          </div>
          <div className={shared.filterField}>
            <label className={shared.filterLabel} htmlFor="svc-to">
              au
            </label>
            <input
              id="svc-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => {
                setTo(event.target.value);
                resetPaging();
              }}
            />
          </div>
          {hasFilters ? (
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={reset}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Réinitialiser
            </button>
          ) : null}
        </div>

        {catalogue.isError ? (
          <p className={shared.errorText} role="alert">
            Catalogue indisponible.{" "}
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={() => catalogue.refetch()}
            >
              Réessayer
            </button>
          </p>
        ) : null}
        {list.isError ? (
          <p className={shared.errorText} role="alert">
            {getApiErrorMessage(list.error, "Dossiers indisponibles.")}{" "}
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={() => list.refetch()}
            >
              Réessayer
            </button>
          </p>
        ) : null}

        <div className={shared.tableWrapper}>
          <table className={shared.table}>
            <thead>
              <tr>
                <th>Demandeur</th>
                <th>Demande</th>
                <th>Soumise le</th>
                <th>État et prochaine action</th>
                <th>
                  <span className="sr-only">Ouvrir le dossier</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <p className={s.empty}>
                      {list.isFetching
                        ? "Chargement des demandes..."
                        : hasFilters
                          ? "Aucune demande ne correspond à ces filtres."
                          : "Aucune demande."}
                    </p>
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const turn = (row.awaitingSignatures || row.appointmentState === 'unavailable') && row.appointmentState !== 'proposed' ? "team" : caseTurn(row.status);
                  return (
                    <tr
                      key={row.id}
                      className={row.id === id ? `${s.row} ${s.rowActive}` : s.row}
                      onClick={() => setId(row.id)}
                    >
                      <td>
                        <strong>{row.fullName}</strong>
                        {row.phone ? (
                          <span className={s.cellSub}>{row.phone}</span>
                        ) : null}
                      </td>
                      <td>
                        {serviceName(row.serviceCode)}
                        {row.documentCodes?.length ? (
                          <span className={s.cellSub}>
                            {row.documentCodes
                              .map((code) => documentLabel(row.serviceCode, code))
                              .join(", ")}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {new Date(row.createdAt).toLocaleDateString("fr-FR")}
                        {turn === "closed" ? null : (
                          <span className={s.cellSub}>{age(row.createdAt)}</span>
                        )}
                      </td>
                      <td>
                        <span className={statusBadge(row.status)}>
                          {row.appointmentState === 'ratified' ? 'Contrat entériné' : row.appointmentState ? 'Contrat signé' : labels[row.status] ?? row.status}
                        </span>
                        {caseHints[row.status] ? (
                          <span
                            className={
                              turn === "team"
                                ? `${s.cellHint} ${s.cellHintTeam}`
                                : s.cellHint
                            }
                          >
                            <span className={`${s.dot} ${DOTS[turn]}`} aria-hidden="true" />
                            {row.appointmentState === 'unavailable' ? 'Contrat à vérifier' : row.appointmentState === 'proposed' ? 'Réponse au rendez-vous attendue' :
                                row.appointmentState === 'reschedule' ? 'Report demandé' : row.appointmentState === 'waiting' ? 'Rendez-vous à proposer' :
                                row.appointmentState === 'confirmed' ? 'Rendez-vous confirmé' : row.awaitingSignatures ? "Signatures à vérifier" : caseHints[row.status]}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <div className={shared.rowActions}>
                          <button
                            type="button"
                            className={
                              turn === "team"
                                ? shared.primaryButton
                                : shared.secondaryButton
                            }
                            aria-label={`${turn === "team" ? "Traiter" : "Ouvrir"} le dossier de ${row.fullName}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setId(row.id);
                            }}
                          >
                            {turn === "team" ? "Traiter" : "Ouvrir"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className={shared.pagination}>
          <p className={shared.paginationInfo}>
            Page {cursors.length + 1} · {rows.length} résultat
            {rows.length > 1 ? "s" : ""}
          </p>
          <div className={shared.paginationButtons}>
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={() => setCursors((stack) => stack.slice(0, -1))}
              disabled={!cursors.length || list.isFetching}
            >
              Page précédente
            </button>
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={() => {
                const next = list.currentData?.nextCursor;
                if (next) setCursors((stack) => [...stack, next]);
              }}
              disabled={!list.currentData?.nextCursor || list.isFetching}
            >
              Page suivante
            </button>
          </div>
        </div>

        <p className={shared.helpText}>
          <Info size={16} aria-hidden="true" />
          <span>
            Le financement reste verrouillé sans contrat validé. Une demande
            n’est ni un crédit accordé ni une autorisation de conserver des
            originaux. La recherche et l’export couvrent tous les dossiers correspondant aux filtres.
          </span>
        </p>
      </section>

      {id && (
        <CaseDrawer
          key={id}
          id={id}
          row={list.currentData?.items.find((row) => row.id === id)}
          catalogue={catalogue.data}
          onClose={() => setId("")}
        />
      )}

      {profile.data?.user.role === "super_admin" && (
        <section className={`${shared.section} ${s.config}`}>
          <div>
            <h2>Activation et validation juridique</h2>
            <p className={s.muted}>
              Ouvrez ou suspendez les demandes de chaque service et enregistrez
              le contrat validé. Réservé au super-administrateur.
            </p>
          </div>
          {documents && <IntakeConfiguration key={documents.publication?.version ?? 'initial'} item={documents} />}
          <h3>Demandes classiques et ouverture du service</h3>
          {catalogue.data?.map((service) => (
            <ServiceConfiguration
              key={`${service.code}-${service.availability}-${service.terms?.version}`}
              item={service}
            />
          ))}
        </section>
      )}
    </div>
  );
}
