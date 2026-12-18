import type { ServiceCase } from './types';

/** Transitions the back office may request for each status. */
export const nextStates: Record<string, string[]> = {
  submitted: ['reviewing', 'needs_info', 'rejected', 'cancelled'],
  reviewing: ['needs_info', 'rejected', 'cancelled'],
  needs_info: ['reviewing', 'rejected', 'cancelled'],
  quoted: ['reviewing', 'rejected', 'cancelled'],
  accepted: ['processing'],
  processing: ['ready'],
  ready: ['completed'],
};

export const CASE_STATUSES = ['submitted', 'reviewing', 'needs_info', 'quoted', 'accepted', 'processing', 'ready',
  'completed', 'rejected', 'cancelled'] as const;

/** The path of a dossier, shown as a progress line. « À compléter » is a pause inside the study step. */
export const CASE_STEPS = [
  { status: 'submitted', label: 'Reçue' }, { status: 'reviewing', label: 'Étude' }, { status: 'quoted', label: 'Devis' },
  { status: 'accepted', label: 'Accepté' }, { status: 'processing', label: 'Traitement' },
  { status: 'ready', label: 'Remise' }, { status: 'completed', label: 'Terminé' },
] as const;

/** -1 for a dossier that left the path (refused or cancelled). */
export const caseStepIndex = (status: string) =>
  CASE_STEPS.findIndex(step => step.status === (status === 'needs_info' ? 'reviewing' : status));

export type CaseTurn = 'team' | 'customer' | 'closed';

/** Who has to act next: the back office, the applicant, or nobody. */
export const caseTurn = (status: string): CaseTurn =>
  ['completed', 'rejected', 'cancelled'].includes(status) ? 'closed'
    : ['needs_info', 'quoted'].includes(status) ? 'customer' : 'team';

/** One line telling an operator what a dossier is waiting for. */
export const caseHints: Record<string, string> = {
  submitted: 'À étudier, puis devis à préparer',
  reviewing: 'Devis à préparer',
  needs_info: 'En attente des compléments du demandeur',
  quoted: 'En attente de l’acceptation du titulaire',
  accepted: 'Traitement à démarrer',
  processing: 'Démarches en cours, à marquer « À remettre »',
  ready: 'Documents à remettre, puis dossier à clôturer',
  completed: 'Dossier clos',
  rejected: 'Dossier clos',
  cancelled: 'Dossier clos',
};

export type CasePanel = 'quote' | 'owner' | 'ledger' | `status:${string}`;
type CaseState = Pick<ServiceCase, 'status' | 'serviceCode' | 'acceptedAt' | 'ownerId' | 'quote' | 'canAccept' | 'awaitingSignatures' | 'blockedByCommitment'> & Partial<Pick<ServiceCase, 'finances'>>;

export const canQuote = (item: Pick<ServiceCase, 'status' | 'serviceCode' | 'acceptedAt'>) =>
  !item.acceptedAt && item.serviceCode === 'documents' &&
  ['submitted', 'reviewing', 'needs_info', 'quoted'].includes(item.status);

export function casePanelLabel(panel: CasePanel, item: Pick<ServiceCase, 'status' | 'quote'>) {
  if (panel === 'quote') return item.quote ? 'Remplacer le devis' : 'Préparer le devis';
  if (panel === 'owner') return 'Rattacher le titulaire';
  if (panel === 'ledger') return 'Enregistrer un versement';
  return ({
    reviewing: item.status === 'submitted' ? 'Prendre en étude' : 'Reprendre l’étude',
    needs_info: 'Demander des compléments',
    rejected: 'Refuser la demande',
    cancelled: 'Annuler le dossier',
    processing: 'Démarrer le traitement',
    ready: 'Marquer « À remettre »',
    completed: 'Clôturer le dossier',
  } as Record<string, string>)[panel.slice('status:'.length)] ?? panel;
}

export const isClosingPanel = (panel: CasePanel) => panel === 'status:rejected' || panel === 'status:cancelled';

export interface CaseNextStep {
  turn: CaseTurn; title: string; text: string;
  /** The action to put forward; absent when the dossier waits for the applicant or is closed. */
  primary?: CasePanel;
  others: CasePanel[];
}

/** What an operator should do now, and every other action still allowed on the dossier. */
export function caseNextStep(item: CaseState): CaseNextStep {
  const quotable = !item.quote?.intake && canQuote(item);
  const needsFunding = item.quote?.intake && item.status === 'accepted' && !item.finances?.fundedMinor;
  const allowed: CasePanel[] = [
    ...(quotable ? ['quote' as const] : []),
    ...(nextStates[item.status] ?? []).filter(status => !(item.quote?.intake && status === 'reviewing') &&
      !(needsFunding && status === 'processing')).map((status): CasePanel => `status:${status}`),
    ...(item.ownerId ? [] : ['owner' as const]),
    ...(item.acceptedAt ? ['ledger' as const] : []),
  ];
  const step = (title: string, text: string, primary?: CasePanel, turn = caseTurn(item.status)): CaseNextStep => {
    const main = primary && allowed.includes(primary) ? primary : undefined;
    return { turn, title, text, primary: main, others: allowed.filter(panel => panel !== main) };
  };
  switch (item.status) {
    case 'submitted':
      return step('Étudier la demande', quotable
        ? 'Vérifiez la demande, puis proposez un devis. S’il manque une information, demandez des compléments au demandeur.'
        : 'Vérifiez la demande, puis prenez-la en étude ou demandez des compléments au demandeur.',
      quotable ? 'quote' : 'status:reviewing');
    case 'reviewing':
      return step(quotable ? 'Préparer le devis' : 'Étude en cours', quotable
        ? 'Le dossier est en étude. Proposez le devis au titulaire dès que les coûts sont confirmés.'
        : 'Le dossier est en étude.', 'quote');
    case 'needs_info':
      return step('En attente des compléments du demandeur',
        'Reprenez l’étude dès que le demandeur a fourni les informations demandées.', 'status:reviewing');
    case 'quoted':
      if (item.quote?.intake) {
        if (item.blockedByCommitment) return step('Contrat signé · dossier initial en cours',
          'Vérifiez la clôture et le règlement du dossier initial avant de proposer un rendez-vous.', undefined, 'team');
        const slot = item.quote.intake.appointment;
        if (!item.awaitingSignatures) return step('Contrat indisponible', 'Vérifiez la validité et l’ouverture du service.', undefined, 'team');
        if (slot?.state === 'proposed') return step('Réponse au rendez-vous attendue', 'Le demandeur peut confirmer ou demander un autre créneau.');
        if (slot?.state === 'confirmed') return step('Rendez-vous confirmé', 'Contrôlez les originaux et entérinez le contrat au rendez-vous.', undefined, 'team');
        return step(slot ? 'Nouveau créneau demandé' : 'Proposer un rendez-vous', 'Vérifiez les pièces jointes et fixez le rendez-vous ci-dessous.', undefined, 'team');
      }
      if (item.awaitingSignatures) return step('Faire signer les deux exemplaires',
        'Imprimez la version approuvée ci-dessous. Vérifiez les originaux signés avant de confirmer.', undefined, 'team');
      if (!item.ownerId) return step('Rattacher le titulaire', 'Cette demande web n’est liée à aucun compte : le titulaire ne peut pas accepter le devis dans l’application tant qu’il n’est pas rattaché.', 'owner', 'team');
      return item.canAccept
        ? step('En attente de l’acceptation du titulaire', 'Le devis est proposé. Le titulaire doit l’accepter lui-même dans l’application.')
        : step('Acceptation verrouillée', 'Le titulaire ne peut pas accepter ce devis (contrat, ouverture du service ou validité dépassée). Vérifiez le contrat ou remplacez le devis.', 'quote', 'team');
    case 'accepted':
      if (needsFunding) return step('Préparer les démarches',
        'Contrat entériné. Enregistrez le justificatif de l’avance au prestataire avant de lancer les démarches.', 'ledger');
      if (item.quote?.intake) return step('Démarrer le traitement', 'Avance enregistrée. Lancez les démarches pour les documents signés.', 'status:processing');
      return step('Démarrer le traitement', 'Le devis est accepté. Lancez les démarches, puis enregistrez chaque versement vérifié.', 'status:processing');
    case 'processing':
      return step('Démarches en cours', 'Dès que les documents sont prêts, passez le dossier à « À remettre ».', 'status:ready');
    case 'ready':
      return step('Remettre les documents', 'Remettez les documents au titulaire, puis clôturez le dossier.', 'status:completed');
    case 'completed':
      return step('Dossier terminé', item.acceptedAt ? 'Les versements restent enregistrables tant que le solde n’est pas réglé.' : 'Aucune action attendue.');
    default:
      return step('Dossier clos', 'Aucune action attendue sur ce dossier.');
  }
}
