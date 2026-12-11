"use client";
import { useEffect, useMemo, useState } from "react";
import {
  useProCatalogueQuery,
  useProCasesQuery,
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
import { ServiceConfiguration } from "./ServiceConfiguration";
import { ServicesTabs } from "./ServicesTabs";
import { statusBadge } from "./statusBadge";
import { Download, Info, RotateCcw } from "lucide-react";
import shared from "../styles/page.module.css";
import s from "./services.module.css";

const day = (value: string) => value.slice(0, 10);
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
  const list = useProCasesQuery({
    cursor,
    status: status || undefined,
  });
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

  // Le serveur filtre déjà ; on re-filtre la page chargée pour rester
  // cohérent si certains critères ne sont pas encore pris en charge.
  const rows = useMemo(() => {
    const needle = search.toLowerCase();
    return (list.currentData?.items ?? []).filter((row) => {
      if (from && day(row.createdAt) < from) return false;
      if (to && day(row.createdAt) > to) return false;
      if (documentCode && row.documentCodes && !row.documentCodes.includes(documentCode))
        return false;
      if (
        needle &&
        !`${row.fullName} ${row.phone ?? ""}`.toLowerCase().includes(needle)
      )
        return false;
      return true;
    });
  }, [list.currentData, from, to, documentCode, search]);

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

  // L'API ne filtre que par statut : recherche, dates et type de document
  // s'appliquent aux demandes chargées, et l'export reprend ce qui est affiché.
  const handleExport = () => {
    const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const header = ["Demandeur", "Téléphone", "Service", "Documents", "Soumise le", "Statut"];
    const lines = rows.map((row) =>
      [
        row.fullName,
        row.phone ?? "",
        serviceName(row.serviceCode),
        (row.documentCodes ?? [])
          .map((code) => documentLabel(row.serviceCode, code))
          .join(", "),
        new Date(row.createdAt).toLocaleDateString("fr-FR"),
        labels[row.status] ?? row.status,
      ]
        .map(cell)
        .join(";"),
    );
    const bom = String.fromCharCode(0xfeff);
    const eol = String.fromCharCode(13, 10);
    const csv = bom + [header.map(cell).join(";"), ...lines].join(eol);
    downloadBlob(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      datedExportName("demandes-documents-zwanga").replace(/\.xls$/, ".csv"),
    );
  };

  const waiting = rows.filter((row) => caseTurn(row.status) === "team").length;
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
            onClick={handleExport}
            disabled={!rows.length}
            title="Exporte les demandes affichées (CSV)"
          >
            <Download size={16} aria-hidden="true" />
            Exporter
          </button>
        </div>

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
              id="svc-search"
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
                  const turn = caseTurn(row.status);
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
                          {labels[row.status] ?? row.status}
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
                            {caseHints[row.status]}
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
            originaux. La recherche, les dates et le type de document filtrent
            la page chargée ; l’export reprend les demandes affichées.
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
