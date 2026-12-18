"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, HandCoins, RefreshCw, ShieldCheck } from "lucide-react";

import {
  ASSET_KIND_LABEL,
  CREDIT_STATUS_LABEL,
  formatFc,
  remainingMinor,
  useGetAssetCreditAccessQuery,
  useGetAssetCreditsQuery,
  type AssetCredit,
} from "@/lib/features/assetCredits/assetCreditApi";
import {
  useGetProAccessQuery,
  useGetProApplicationsQuery,
  useGetProContractsQuery,
  useGetProOverviewQuery,
  type ProOverview,
} from "@/lib/features/assetCredits/proCreditApi";
import {
  RECOVERY_STAGES,
  catalogueLateContract,
  daysSince,
  groupDebtors,
  stageFor,
  teamLateContract,
  type Debtor,
  type LateContract,
  type RecoveryStageId,
} from "@/lib/features/credit/recovery";
import { getApiErrorMessage, isMissingRouteError } from "@/lib/utils/apiErrors";
import { useUrlState } from "@/lib/utils/useUrlState";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../../styles/page.module.css";
import layout from "../../espaces-partenaires/partner-spaces.module.css";
import assetStyles from "../../asset-credits/asset-credits.module.css";
import styles from "./credits.module.css";
import { DriverName } from "../../asset-credits/AssetCreditsWorkspace";
import { CreditPanel, type ProAccess } from "./CreditPanels";
import { ApplicationDialog, statuses as PRO_STATUS } from "./ProDialogs";

const TABS = [
  { id: "debiteurs", label: "Débiteurs en retard" },
  { id: "contrats", label: "Tous les contrats" },
  { id: "demandes", label: "Demandes de financement" },
  { id: "supervision", label: "Supervision comptable" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const NO_ACCESS: ProAccess = { overview: false, review: false, activate: false };

export default function CreditManagement() {
  const [rawTab, setTab] = useUrlState<string>("vue", "debiteurs");
  const tab: TabId = TABS.some((item) => item.id === rawTab) ? (rawTab as TabId) : "debiteurs";

  const teamAccess = useGetAssetCreditAccessQuery();
  const proAccessQuery = useGetProAccessQuery(undefined, { refetchOnMountOrArgChange: true });
  const access = proAccessQuery.currentData ?? NO_ACCESS;
  const canTeam = Boolean(teamAccess.data?.canRead);
  const team = useGetAssetCreditsQuery(undefined, { skip: !canTeam, pollingInterval: 120_000, refetchOnFocus: true });
  const overview = useGetProOverviewQuery(undefined, { skip: !access.overview });

  if (teamAccess.isLoading || proAccessQuery.isLoading) {
    return (
      <div className={shared.page}>
        <Skeleton height={32} width={280} />
        <Skeleton height={260} radius="var(--radius-lg)" />
      </div>
    );
  }

  if (!canTeam && !access.overview && !access.review) {
    const pending = isMissingRouteError(teamAccess.error);
    return (
      <div className={shared.page}>
        <h1>Gestion du crédit</h1>
        <section className={shared.section}>
          <ShieldCheck size={24} aria-hidden="true" />
          <h2>{pending ? "Fonction pas encore disponible" : "Accès réservé"}</h2>
          <p className={shared.mutedText}>
            {pending
              ? "Le serveur Zwanga ne propose pas encore le crédit : la mise à jour du backend doit d’abord être déployée."
              : "Cette page est réservée aux administrateurs Zwanga et aux agents habilités au crédit."}
          </p>
        </section>
      </div>
    );
  }

  const teamItems = team.data?.items ?? [];
  const late: LateContract[] = [
    ...teamItems.map((credit) => teamLateContract(credit)).filter((item): item is LateContract => item !== null),
    ...(overview.currentData?.overdue ?? []).map(catalogueLateContract),
  ];
  const debtors = groupDebtors(late);
  const knownLate = debtors.reduce((sum, debtor) => sum + (debtor.lateMinor ?? 0), 0);
  const teamRemaining = teamItems.filter((credit) => credit.status === "active").reduce((sum, credit) => sum + remainingMinor(credit), 0);
  const catalogueRemaining = (overview.currentData?.totals ?? [])
    .filter((row) => row.status === "active")
    .reduce((sum, row) => sum + Number(row.remainingMinor), 0);
  const visibleTabs = TABS.filter((item) => item.id !== "supervision" || access.overview);
  const refreshing = team.isFetching || overview.isFetching;

  return (
    <div className={shared.page}>
      <header className={layout.header}>
        <div>
          <h1>Gestion du crédit</h1>
          <p className={shared.mutedText}>
            Échéanciers de tous les biens financés, débiteurs en retard et démarche à suivre pour chacun.
          </p>
        </div>
        <div className={assetStyles.headerActions}>
          {access.refundRead ? <Link href="/zwanga-pro/refund-reviews" className={shared.secondaryButton}>Retours et revue financière</Link> : null}
          <button
            type="button"
            className={shared.secondaryButton}
            disabled={refreshing}
            onClick={() => {
              if (canTeam) void team.refetch();
              if (access.overview) void overview.refetch();
            }}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Actualiser
          </button>
        </div>
      </header>

      <div className={assetStyles.summary}>
        <div>
          <span>Débiteurs en retard</span>
          <strong>{debtors.length}</strong>
        </div>
        <div>
          <span>Dont plus de 30 jours</span>
          <strong>{debtors.filter((debtor) => debtor.daysLate > 30).length}</strong>
        </div>
        <div>
          <span>Montant en retard{overview.currentData?.overdue.length ? " (offres de l’équipe)" : ""}</span>
          <strong>{formatFc(knownLate)}</strong>
        </div>
        <div>
          <span>Restant à rembourser</span>
          <strong>{formatFc(teamRemaining + catalogueRemaining)}</strong>
        </div>
      </div>

      {team.error ? <p role="alert" className={layout.error}>{getApiErrorMessage(team.error, "Offres de l’équipe indisponibles.")}</p> : null}
      {overview.error ? <p role="alert" className={layout.error}>{getApiErrorMessage(overview.error, "Achats du catalogue indisponibles.")}</p> : null}
      {!access.overview ? (
        <p className={layout.note}>
          Les achats du catalogue en retard ne s’affichent qu’avec une habilitation Zwanga Pro (recouvrement, gestion, comptabilité ou audit).
        </p>
      ) : null}

      <div className={shared.subTabs} role="tablist" aria-label="Gestion du crédit">
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? shared.subTabActive : shared.subTab}
            onClick={() => setTab(item.id)}
          >
            {item.label}
            {item.id === "debiteurs" && debtors.length ? ` (${debtors.length})` : ""}
          </button>
        ))}
      </div>

      {tab === "debiteurs" ? (
        <DebtorsTab debtors={debtors} loading={team.isLoading || overview.isLoading} access={access} />
      ) : null}
      {tab === "contrats" ? (
        <ContractsTab teamItems={teamItems} canTeam={canTeam} access={access} overdue={late} loading={team.isLoading} />
      ) : null}
      {tab === "demandes" ? <ApplicationsTab access={access} /> : null}
      {tab === "supervision" && access.overview ? <SupervisionTab overview={overview.currentData} /> : null}
    </div>
  );
}

/* --- Débiteurs en retard -------------------------------------------------- */

function DebtorsTab({ debtors, loading, access }: { debtors: Debtor[]; loading: boolean; access: ProAccess }) {
  const [stage, setStage] = useState<RecoveryStageId | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visible = debtors.filter((debtor) => stage === "all" || debtor.stage.id === stage);
  const selected = visible.find((debtor) => debtor.driverId === selectedId) ?? visible[0];

  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2>Débiteurs en retard</h2>
          <p className={shared.mutedText}>
            Du retard le plus ancien au plus récent. Choisissez une personne pour voir ses échéances et la démarche conseillée.
          </p>
        </div>
        <AlertTriangle size={24} aria-hidden="true" />
      </div>

      <div className={styles.stageFilters} role="group" aria-label="Filtrer par palier de relance">
        <button type="button" className={styles.stageFilter} aria-pressed={stage === "all"} onClick={() => setStage("all")}>
          Tous <span>{debtors.length}</span>
        </button>
        {RECOVERY_STAGES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.stageFilter}
            aria-pressed={stage === item.id}
            onClick={() => setStage(item.id)}
            title={item.summary}
          >
            {item.title} <small>{item.range}</small> <span>{debtors.filter((debtor) => debtor.stage.id === item.id).length}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <Skeleton height={220} radius="var(--radius-lg)" />
      ) : !visible.length ? (
        <p className={layout.empty}>
          {debtors.length ? "Aucun débiteur à ce palier." : "Aucun retard de paiement. Toutes les échéances dépassées sont couvertes."}
        </p>
      ) : (
        <div className={layout.content}>
          <div className={shared.tableWrapper}>
            <table className={`${shared.table} ${assetStyles.table}`}>
              <thead>
                <tr>
                  <th>Débiteur</th>
                  <th>Retard</th>
                  <th>Montant en retard</th>
                  <th>Étape</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((debtor) => (
                  <tr key={debtor.driverId} className={selected?.driverId === debtor.driverId ? layout.selectedRow : undefined}>
                    <td>
                      <button
                        type="button"
                        className={layout.nameButton}
                        aria-pressed={selected?.driverId === debtor.driverId}
                        onClick={() => setSelectedId(debtor.driverId)}
                      >
                        <DriverName id={debtor.driverId} withLink={false} />
                      </button>
                      <small className={layout.legalType}>
                        {debtor.contracts.length} contrat{debtor.contracts.length > 1 ? "s" : ""} en retard
                        {debtor.contracts[0]?.label ? ` · ${debtor.contracts[0].label}` : ""}
                      </small>
                    </td>
                    <td>{debtor.daysLate ? `${debtor.daysLate} jour${debtor.daysLate > 1 ? "s" : ""}` : "Aujourd’hui"}</td>
                    <td>{debtor.lateMinor !== null ? formatFc(debtor.lateMinor) : <span className={shared.mutedText}>Voir le contrat</span>}</td>
                    <td>
                      <span className={`${shared.badge} ${debtor.stage.tone === "danger" ? shared.badgeDanger : shared.badgeWarning}`}>
                        {debtor.stage.title}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selected ? (
            <CreditPanel
              key={selected.driverId}
              driverId={selected.driverId}
              contracts={selected.contracts}
              late={{ daysLate: selected.daysLate, lateMinor: selected.lateMinor, stage: selected.stage }}
              access={access}
            />
          ) : null}
        </div>
      )}
      <details className={styles.stagesHelp}>
        <summary>Comment sont fixés les paliers de relance ?</summary>
        <p className={layout.note}>
          Le palier dépend du nombre de jours de retard de la plus ancienne échéance impayée. Ce sont des paliers proposés par défaut, à adapter à la politique de recouvrement de Zwanga.
        </p>
        <ul>
          {RECOVERY_STAGES.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong> ({item.range}) : {item.summary}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/* --- Tous les contrats ---------------------------------------------------- */

function ContractsTab({
  teamItems,
  canTeam,
  access,
  overdue,
  loading,
}: {
  teamItems: AssetCredit[];
  canTeam: boolean;
  access: ProAccess;
  overdue: LateContract[];
  loading: boolean;
}) {
  const [source, setSource] = useState<"team" | "catalogue">(canTeam ? "team" : "catalogue");
  const [selected, setSelected] = useState<{ source: "team" | "catalogue"; id: string } | null>(null);
  const [after, setAfter] = useState<string>();
  const catalogue = useGetProContractsQuery(after, { skip: source !== "catalogue" });
  const lateById = new Map(overdue.map((item) => [item.id, item]));

  const panelFor = (choice: { source: "team" | "catalogue"; id: string }) => {
    const lateContract = lateById.get(choice.id) ?? null;
    const team = choice.source === "team" ? teamItems.find((credit) => credit.id === choice.id) : null;
    return (
      <CreditPanel
        key={choice.id}
        driverId={team?.driverId ?? lateContract?.driverId ?? null}
        contracts={[{ source: choice.source, id: choice.id, label: team?.label ?? null }]}
        late={
          lateContract
            ? { daysLate: lateContract.daysLate, lateMinor: lateContract.lateMinor, stage: stageFor(lateContract.daysLate) }
            : null
        }
        access={access}
      />
    );
  };

  const teamSelected = selected?.source === "team" ? selected : teamItems[0] ? { source: "team" as const, id: teamItems[0].id } : null;
  const catalogueItems = catalogue.currentData?.items ?? [];
  const catalogueSelected =
    selected?.source === "catalogue" ? selected : catalogueItems[0] ? { source: "catalogue" as const, id: catalogueItems[0].id } : null;

  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2>Tous les contrats</h2>
          <p className={shared.mutedText}>Choisissez un contrat pour voir son échéancier complet.</p>
        </div>
        <HandCoins size={24} aria-hidden="true" />
      </div>
      <div className={styles.stageFilters} role="group" aria-label="Type de contrat">
        {canTeam ? (
          <button type="button" className={styles.stageFilter} aria-pressed={source === "team"} onClick={() => setSource("team")}>
            Offres de l’équipe <span>{teamItems.length}</span>
          </button>
        ) : null}
        <button type="button" className={styles.stageFilter} aria-pressed={source === "catalogue"} onClick={() => setSource("catalogue")}>
          Achats du catalogue
        </button>
      </div>
      <p className={layout.note}>
        {source === "team"
          ? "Biens proposés directement par l’équipe à un conducteur (téléphones, équipements, véhicules), remboursés par retenue sur ses trajets."
          : "Biens achetés à crédit par les conducteurs depuis le catalogue de l’application, avec acompte et mandat de prélèvement."}
      </p>

      {source === "team" ? (
        loading ? (
          <Skeleton height={220} radius="var(--radius-lg)" />
        ) : !teamItems.length ? (
          <p className={layout.empty}>Aucun contrat pour le moment.</p>
        ) : (
          <div className={layout.content}>
            <div className={shared.tableWrapper}>
              <table className={`${shared.table} ${assetStyles.table}`}>
                <thead>
                  <tr>
                    <th>Bien</th>
                    <th>Débiteur</th>
                    <th>Reste</th>
                    <th>Prochaine échéance</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {teamItems.map((credit) => {
                    const lateContract = lateById.get(credit.id);
                    const next = credit.nextInstallment;
                    return (
                      <tr key={credit.id} className={teamSelected?.id === credit.id ? layout.selectedRow : undefined}>
                        <td>
                          <button
                            type="button"
                            className={layout.nameButton}
                            aria-pressed={teamSelected?.id === credit.id}
                            onClick={() => setSelected({ source: "team", id: credit.id })}
                          >
                            {credit.label}
                          </button>
                          <small className={layout.legalType}>{ASSET_KIND_LABEL[credit.assetKind] ?? credit.assetKind}</small>
                        </td>
                        <td>
                          <DriverName id={credit.driverId} />
                        </td>
                        <td>{formatFc(remainingMinor(credit))}</td>
                        <td>
                          {lateContract ? (
                            <span className={`${shared.badge} ${shared.badgeDanger}`}>
                              En retard{lateContract.daysLate ? ` · ${lateContract.daysLate} j` : ""}
                            </span>
                          ) : next?.dueAt ? (
                            <>
                              {new Date(next.dueAt).toLocaleDateString("fr-FR")}
                              <small className={layout.legalType}>{formatFc(next.remainingMinor)}</small>
                            </>
                          ) : (
                            <span className={shared.mutedText}>{credit.installmentCount ? "Fixée à la remise" : "Sans échéance fixe"}</span>
                          )}
                        </td>
                        <td>
                          <span className={shared.badge}>{CREDIT_STATUS_LABEL[credit.status] ?? credit.status}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {teamSelected ? panelFor(teamSelected) : null}
          </div>
        )
      ) : catalogue.error ? (
        <p role="alert" className={layout.error}>
          {getApiErrorMessage(catalogue.error, "Achats du catalogue indisponibles : une habilitation Zwanga Pro est nécessaire.")}
        </p>
      ) : catalogue.isFetching && !catalogue.currentData ? (
        <Skeleton height={220} radius="var(--radius-lg)" />
      ) : !catalogueItems.length ? (
        <p className={layout.empty}>Aucun achat à crédit sur cette page.</p>
      ) : (
        <>
          <div className={layout.content}>
            <div className={shared.tableWrapper}>
              <table className={`${shared.table} ${assetStyles.table}`}>
                <thead>
                  <tr>
                    <th>Produit</th>
                    <th>Financé</th>
                    <th>Reste</th>
                    <th>État</th>
                  </tr>
                </thead>
                <tbody>
                  {catalogueItems.map((contract) => {
                    const lateContract = lateById.get(contract.id);
                    return (
                      <tr key={contract.id} className={catalogueSelected?.id === contract.id ? layout.selectedRow : undefined}>
                        <td>
                          <button
                            type="button"
                            className={layout.nameButton}
                            aria-pressed={catalogueSelected?.id === contract.id}
                            onClick={() => setSelected({ source: "catalogue", id: contract.id })}
                          >
                            {contract.label}
                          </button>
                          <small className={layout.legalType}>Livraison : {PRO_STATUS[contract.deliveryState] ?? contract.deliveryState}</small>
                        </td>
                        <td>{formatFc(contract.principalMinor)}</td>
                        <td>{formatFc(Math.max(0, Number(contract.principalMinor) - Number(contract.paidMinor)))}</td>
                        <td>
                          {lateContract ? (
                            <span className={`${shared.badge} ${shared.badgeDanger}`}>En retard · {lateContract.daysLate} j</span>
                          ) : (
                            <span className={shared.badge}>{PRO_STATUS[contract.status] ?? contract.status}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {catalogueSelected ? panelFor(catalogueSelected) : null}
          </div>
          <div className={shared.pagination}>
            <button type="button" className={shared.secondaryButton} disabled={!after || catalogue.isFetching} onClick={() => setAfter(undefined)}>
              Première page
            </button>
            <button
              type="button"
              className={shared.secondaryButton}
              disabled={!catalogue.currentData?.nextCursor || catalogue.isFetching}
              onClick={() => setAfter(catalogue.currentData?.nextCursor ?? undefined)}
            >
              Page suivante
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/* --- Demandes de financement --------------------------------------------- */

function ApplicationsTab({ access }: { access: ProAccess }) {
  const [after, setAfter] = useState<string>();
  const [selected, setSelected] = useState<string | null>(null);
  const applications = useGetProApplicationsQuery(after);
  const items = applications.currentData?.items ?? [];
  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2>Demandes de financement</h2>
          <p className={shared.mutedText}>
            Demandes d’achat à crédit envoyées depuis le catalogue de l’application. Les candidatures aux offres de l’équipe se traitent dans{" "}
            <Link href="/zwanga-services/equipements" className={shared.textLink}>Équipements</Link> et{" "}
            <Link href="/zwanga-services/vehicules" className={shared.textLink}>Véhicules à crédit</Link>.
          </p>
        </div>
      </div>
      {applications.error ? (
        <p role="alert" className={layout.error}>
          {getApiErrorMessage(applications.error, "Demandes indisponibles : une habilitation Zwanga Pro est nécessaire.")}
        </p>
      ) : applications.isFetching && !applications.currentData ? (
        <Skeleton height={200} radius="var(--radius-lg)" />
      ) : !items.length ? (
        <p className={layout.empty}>Aucune demande sur cette page.</p>
      ) : (
        <div className={shared.tableWrapper}>
          <table className={`${shared.table} ${assetStyles.table}`}>
            <thead>
              <tr>
                <th>Demandeur</th>
                <th>Reçue</th>
                <th>État</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((application) => (
                <tr key={application.id}>
                  <td>
                    <DriverName id={application.driverId} />
                  </td>
                  <td>
                    {new Date(application.createdAt).toLocaleDateString("fr-FR")}
                    <small className={layout.legalType}>il y a {daysSince(application.createdAt)} j</small>
                  </td>
                  <td>
                    <span className={`${shared.badge} ${application.status === "submitted" ? shared.badgeWarning : ""}`}>
                      {PRO_STATUS[application.status] ?? application.status}
                    </span>
                  </td>
                  <td>
                    <button type="button" className={shared.secondaryButton} onClick={() => setSelected(application.id)}>
                      {application.status === "submitted" && access.review ? "Examiner" : "Consulter"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className={shared.pagination}>
        <button type="button" className={shared.secondaryButton} disabled={!after || applications.isFetching} onClick={() => setAfter(undefined)}>
          Première page
        </button>
        <button
          type="button"
          className={shared.secondaryButton}
          disabled={!applications.currentData?.nextCursor || applications.isFetching}
          onClick={() => setAfter(applications.currentData?.nextCursor ?? undefined)}
        >
          Page suivante
        </button>
      </div>
      {selected ? (
        <ApplicationDialog key={selected} id={selected} canReview={access.review} onClose={() => setSelected(null)} />
      ) : null}
    </section>
  );
}

/* --- Supervision comptable ------------------------------------------------ */

function SupervisionTab({ overview }: { overview: ProOverview | undefined }) {
  if (!overview) return <Skeleton height={220} radius="var(--radius-lg)" />;
  return (
    <section className={shared.section}>
      <div>
        <h2>Supervision comptable</h2>
        <p className={shared.mutedText}>État des règlements et des écarts des achats du catalogue, par créancier.</p>
      </div>
      <div className={assetStyles.summary}>
        <div><span>Règlements à traiter</span><strong>{overview.queue.pending}</strong></div>
        <div><span>Règlements en reprise</span><strong>{overview.queue.retrying}</strong></div>
        <div><span>Plus ancienne attente</span><strong>{Math.round(overview.queue.oldestSeconds / 60)} min</strong></div>
        <div><span>Écarts à vérifier</span><strong>{overview.reconciliation.mismatches.length}</strong></div>
      </div>
      {overview.reconciliation.mismatches.length ? (
        <p role="alert" className={assetStyles.lateNotice}>
          {overview.reconciliation.mismatches.length} contrat{overview.reconciliation.mismatches.length > 1 ? "s ont" : " a"} un écart entre remboursements et comptabilité : à signaler à l’équipe technique.
        </p>
      ) : null}
      <div className={shared.tableWrapper}>
        <table className={shared.table}>
          <thead>
            <tr>
              <th>Créancier</th>
              <th>État</th>
              <th>Contrats</th>
              <th>Financé</th>
              <th>Réglé</th>
              <th>Restant</th>
            </tr>
          </thead>
          <tbody>
            {overview.totals.map((row) => (
              <tr key={`${row.creditorId}:${row.status}`}>
                <td className={layout.identifier}>{row.creditorId}</td>
                <td>{PRO_STATUS[row.status] ?? row.status}</td>
                <td>{row.count}</td>
                <td>{formatFc(row.principalMinor)}</td>
                <td>{formatFc(row.paidMinor)}</td>
                <td>{formatFc(row.remainingMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
