export function validStoreRange(from: string, to: string, today = new Date().toISOString().slice(0, 10)) {
  const validDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  return validDay(from) && validDay(to) && days >= 1 && days <= 93 && to <= today;
}
export interface StoreWorkspaceState {
  tab: string; platform: '' | 'google' | 'apple'; from: string; to: string; page: number;
  country: string; version: string; rating: string; search: string; response: string; reviewStatus: string; metric: string;
}
export function readStoreWorkspace(search: string, from: string, to: string): StoreWorkspaceState {
  const q = new URLSearchParams(search);
  const range = validStoreRange(q.get('from') ?? '', q.get('to') ?? '')
    ? { from: q.get('from')!, to: q.get('to')! } : { from, to };
  const tabs = ['growth', 'monitoring', 'overview', 'metrics', 'reviews', 'versions', 'builds', 'vitals', 'alerts', 'syncs', 'configuration', 'access', 'audit'];
  const value = (key: string, max = 100) => (q.get(key) ?? '').slice(0, max);
  const page = Number(q.get('page'));
  return { ...range, tab: tabs.includes(value('tab')) ? value('tab') : 'growth',
    platform: ['google', 'apple'].includes(value('platform')) ? value('platform') as 'google' | 'apple' : '',
    page: Number.isInteger(page) && page >= 1 && page <= 100000 ? page : 1,
    country: value('country', 32), version: value('version'), search: value('search', 200),
    rating: /^[1-5]$/.test(value('rating')) ? value('rating') : '',
    response: ['yes', 'no'].includes(value('response')) ? value('response') : '',
    reviewStatus: ['new', 'in_progress', 'draft', 'pending_approval', 'approved', 'responded', 'closed'].includes(value('reviewStatus')) ? value('reviewStatus') : '', metric: value('metric'),
  };
}
export function storeWorkspaceQuery(state: StoreWorkspaceState) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(state)) {
    if (value !== '' && !(key === 'page' && value === 1)) q.set(key, String(value));
  }
  return q.toString();
}
export function storeIssueMessage(code: string | null) {
  const messages: Record<string, string> = {
    STORE_PARTIAL_IMPORT: 'Import incomplet. Consultez le détail de la tentative dans Imports et alertes ou les diagnostics dans Versions et stabilité → Plantages et lenteurs.',
    PROVIDER_DUPLICATE_ROW: 'Le store a renvoyé des lignes répétées. La partition incomplète a été ignorée ; les données précédentes sont conservées.',
    STORE_DISABLED: 'Cette intégration est désactivée. Un administrateur peut l’activer dans Configuration.',
    STORE_NOT_CONFIGURED: 'Les accès serveur de cette plateforme sont incomplets.',
    STORE_INTEGRATION_NOT_INITIALIZED: 'Cette intégration n’est pas initialisée en base. Vérifiez les migrations du backend.',
    STORE_INVALID_APP_ID: 'L’identifiant de l’application doit être corrigé sur le serveur.',
    STORE_INVALID_AUTH_MODE: 'Le mode d’authentification Google doit être corrigé sur le serveur.',
    GOOGLE_AUTH_FAILED: 'L’identité Google n’a pas obtenu de jeton. Vérifiez les accès serveur et la fédération AWS si elle est utilisée.',
    GOOGLE_WIF_CONFIGURATION_INVALID: 'La configuration de la fédération AWS vers Google est invalide.',
    GOOGLE_WIF_TEMPORARY_AWS_CREDENTIALS_REQUIRED: 'La fédération Google attend une identité AWS temporaire valide sur le serveur. Utilisez un rôle AWS ou une session temporaire ; relancez ensuite le test de connexion.',
    GOOGLE_REPORTS_BUCKET_NOT_CONFIGURED: 'Le bucket des rapports Google Play manque ou son identifiant est invalide. Les avis et les statistiques utilisent des accès distincts.',
    APPLE_ANALYTICS_REQUEST_REQUIRED: 'Apple n’a pas encore été invité à produire les rapports de statistiques. Un administrateur doit les demander dans Supervision technique › Imports.',
    REPORTS_NOT_YET_AVAILABLE: 'Au moment de cet import, le store n’avait encore publié aucun rapport pour cette période. Les stores publient avec un à trois jours de retard (Apple : 24 à 48 heures après la première demande) : relancez l’import.',
    VITALS_NOT_YET_AVAILABLE: 'Google ne fournit pas encore de mesures de performance pour cette période.',
    CAPABILITY_CHECK_FAILED: 'Certains accès sont refusés ou incomplets. Consultez le détail de chaque source.',
    CONNECTION_FAILED: 'Le test de connexion n’a pas abouti. Consultez la configuration puis relancez le test.',
    PROVIDER_AUTH_FAILED: 'Authentification refusée par le store. Vérifiez l’identité serveur dans Configuration.',
    PROVIDER_PERMISSION_DENIED: 'Le store refuse cet accès. Vérifiez les autorisations de l’application dans sa console officielle.',
    PROVIDER_DATA_UNAVAILABLE: 'Ces données ne sont pas disponibles dans le store pour cette application.',
    PROVIDER_RATE_LIMITED: 'Le store limite temporairement les appels. Attendez avant de relancer.',
    PROVIDER_TEMPORARILY_UNAVAILABLE: 'Le store est temporairement indisponible. Consultez les prochaines tentatives.',
    GOOGLE_CATALOG_TEMPORARY_EDIT_NOT_ALLOWED: 'La lecture des versions Google exige une autorisation serveur dédiée. Consultez Configuration.',
    // Fraîcheur et déroulement des imports.
    STORE_DATA_STALE_OR_MISSING: 'Aucun import réussi pour cette source depuis plus de 36 heures.',
    STORE_REPORTS_NEVER_IMPORTED: 'Aucun import de rapports enregistré pour cette application. Vérifiez les accès et lancez un import de rapports.',
    STORE_SYNC_ALREADY_ACTIVE: 'Un import de ces données est déjà en cours. Attendez qu’il se termine avant d’en relancer un.',
    SYNC_DEADLINE_EXCEEDED: 'L’import a dépassé le temps autorisé. Choisissez une période plus courte puis relancez.',
    SYNC_PROCESSING_FAILED: 'Erreur inattendue pendant l’import. Relancez ; si elle revient, signalez-la à l’équipe technique.',
    WORKER_LEASE_LOST: 'Le serveur a été interrompu pendant l’import, par exemple par un redémarrage. Relancez l’import.',
    CONNECTION_CAPABILITY_FAILED: 'Une partie des accès a été refusée pendant l’import. Consultez le détail dans Réglages › Connexions aux stores.',
    failed: 'Le dernier import a échoué.',
    unavailable: 'Le store n’a pas fourni ces données.',
    unknown: 'Résultat incertain : vérifiez sur la console du store avant de recommencer.',
    // Réponses des stores.
    INVALID_PROVIDER_RESPONSE: 'Le store a renvoyé une réponse illisible. Relancez plus tard.',
    PROVIDER_REQUEST_REJECTED: 'Le store a refusé la demande. Vérifiez les réglages de connexion, puis relancez.',
    PROVIDER_PAGE_LIMIT_REACHED: 'Trop de données pour un seul import. Choisissez une période plus courte puis relancez.',
    PROVIDER_PAGINATION_LOOP: 'Le store a renvoyé les mêmes pages en boucle : l’import a été arrêté par sécurité. Relancez plus tard.',
    PROVIDER_PAGINATION_URL_REJECTED: 'Le store a renvoyé une adresse non autorisée : l’import a été arrêté par sécurité.',
    APPLE_AUTH_CONFIGURATION_INVALID: 'La clé App Store Connect enregistrée sur le serveur est invalide (Issuer ID, Key ID ou clé privée). L’équipe technique doit la corriger.',
    APPLE_VENDOR_REQUIRED: 'Les rapports de ventes Apple demandent le numéro de fournisseur (vendor) sur le serveur.',
    // Fichiers de rapports.
    APPLE_REPORT_HOST_NOT_ALLOWED: 'Un rapport Apple venait d’une adresse non autorisée : il a été ignoré par sécurité.',
    REPORT_URL_REJECTED: 'Un rapport venait d’une adresse non autorisée : il a été ignoré par sécurité.',
    REPORT_ADDRESS_REJECTED: 'Un rapport venait d’une adresse non autorisée : il a été ignoré par sécurité.',
    REPORT_CHECKSUM_MISMATCH: 'Le fichier de rapport reçu est incomplet ou abîmé. Relancez l’import.',
    REPORT_SIZE_MISMATCH: 'Le fichier de rapport reçu est incomplet. Relancez l’import.',
    REPORT_TOO_LARGE: 'Le rapport dépasse la taille lisible. Choisissez une période plus courte puis relancez.',
    REPORT_ENCODING_OR_SIZE_INVALID: 'Le rapport dépasse la taille lisible ou son encodage est inconnu. Choisissez une période plus courte.',
    REPORT_TOO_MANY_COLUMNS: 'Le rapport contient trop de colonnes pour être lu. L’équipe technique doit vérifier l’import.',
    REPORT_CELL_TOO_LARGE: 'Le rapport contient une valeur trop longue pour être lue. L’équipe technique doit vérifier l’import.',
    REPORT_DIMENSION_TOO_LARGE: 'Le rapport contient trop de détails (pays, versions…) pour être lu. Réduisez les dimensions Google sur le serveur.',
    REPORT_MALFORMED: 'Le format du rapport reçu n’est pas reconnu. L’équipe technique doit vérifier l’import.',
    REPORT_SCHEMA_UNSUPPORTED: 'Le store a changé le format de ce rapport. L’équipe technique doit mettre à jour l’import.',
    REPORT_DATE_INVALID: 'Le rapport contient une date illisible. L’équipe technique doit vérifier l’import.',
    REPORT_NUMBER_INVALID: 'Le rapport contient une valeur illisible. L’équipe technique doit vérifier l’import.',
    REPORT_APP_MISMATCH: 'Le rapport reçu concerne une autre application : il a été ignoré.',
    SALES_REPORT_ROW_INVALID: 'Le rapport de ventes Apple contient une ligne illisible. L’équipe technique doit vérifier l’import.',
    SALES_REPORT_SCHEMA_UNSUPPORTED: 'Apple a changé le format du rapport de ventes. L’équipe technique doit mettre à jour l’import.',
    SALES_REPORT_VALUE_INVALID: 'Le rapport de ventes Apple contient une valeur illisible. L’équipe technique doit vérifier l’import.',
    // Réponses aux avis et actions sensibles.
    REVIEW_NOT_FOUND: 'Cet avis n’existe plus dans Zwanga ou sur le store.',
    REPLY_APPROVAL_INVALID: 'La réponse a changé depuis sa validation : elle doit être validée à nouveau.',
    REPLY_PERMISSION_REVOKED: 'La personne qui a demandé la publication n’a plus le droit de répondre aux avis.',
    INTEGRATION_PERMISSION_REVOKED: 'La personne qui a lancé l’action n’a plus le droit de gérer les connexions.',
    STORE_REPLIES_DISABLED: 'La publication des réponses est désactivée sur le serveur.',
    GOOGLE_REPLY_TOO_LONG: 'Google Play accepte 350 caractères au plus par réponse : raccourcissez le texte.',
    GOOGLE_TEMPORARY_EDIT_CLEANUP_FAILED: 'Google n’a pas confirmé la fermeture de la lecture temporaire des versions. Vérifiez la console Google Play.',
  };
  if (!code) return '—';
  return messages[code] ?? `Erreur technique (${code}). Signalez-la à l’équipe technique.`;
}
