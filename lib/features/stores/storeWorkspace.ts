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
  const tabs = ['monitoring', 'overview', 'metrics', 'reviews', 'versions', 'builds', 'vitals', 'alerts', 'syncs', 'configuration', 'access', 'audit'];
  const value = (key: string, max = 100) => (q.get(key) ?? '').slice(0, max);
  const page = Number(q.get('page'));
  return { ...range, tab: tabs.includes(value('tab')) ? value('tab') : 'monitoring',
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
    STORE_DISABLED: 'Cette intégration est désactivée. Un administrateur peut l’activer dans Configuration.',
    STORE_NOT_CONFIGURED: 'Les accès serveur de cette plateforme sont incomplets.',
    STORE_INTEGRATION_NOT_INITIALIZED: 'Cette intégration n’est pas initialisée en base. Vérifiez les migrations du backend.',
    STORE_INVALID_APP_ID: 'L’identifiant de l’application doit être corrigé sur le serveur.',
    STORE_INVALID_AUTH_MODE: 'Le mode d’authentification Google doit être corrigé sur le serveur.',
    GOOGLE_AUTH_FAILED: 'L’identité Google n’a pas obtenu de jeton. Vérifiez les accès serveur et la fédération AWS si elle est utilisée.',
    GOOGLE_WIF_CONFIGURATION_INVALID: 'La configuration de la fédération AWS vers Google est invalide.',
    GOOGLE_WIF_TEMPORARY_AWS_CREDENTIALS_REQUIRED: 'La fédération Google attend une identité AWS temporaire valide sur le serveur. Utilisez un rôle AWS ou une session temporaire ; relancez ensuite le test de connexion.',
    GOOGLE_REPORTS_BUCKET_NOT_CONFIGURED: 'Le bucket des rapports Google Play manque ou son identifiant est invalide. Les avis et les statistiques utilisent des accès distincts.',
    APPLE_ANALYTICS_REQUEST_REQUIRED: 'La génération des rapports Apple Analytics n’a pas été demandée. Un administrateur doit la demander dans Synchronisations.',
    REPORTS_NOT_YET_AVAILABLE: 'Aucun rapport exploitable n’a encore été publié pour cette période. Vérifiez la génération et les délais du store.',
    VITALS_NOT_YET_AVAILABLE: 'Google ne fournit pas encore de mesures de performance pour cette période.',
    CAPABILITY_CHECK_FAILED: 'Certains accès sont refusés ou incomplets. Consultez le détail de chaque source.',
    CONNECTION_FAILED: 'Le test de connexion n’a pas abouti. Consultez la configuration puis relancez le test.',
    PROVIDER_AUTH_FAILED: 'Authentification refusée par le store. Vérifiez l’identité serveur dans Configuration.',
    PROVIDER_PERMISSION_DENIED: 'Le store refuse cet accès. Vérifiez les autorisations de l’application dans sa console officielle.',
    PROVIDER_DATA_UNAVAILABLE: 'Ces données ne sont pas disponibles dans le store pour cette application.',
    PROVIDER_RATE_LIMITED: 'Le store limite temporairement les appels. Attendez avant de relancer.',
    PROVIDER_TEMPORARILY_UNAVAILABLE: 'Le store est temporairement indisponible. Consultez les prochaines tentatives.',
    GOOGLE_CATALOG_TEMPORARY_EDIT_NOT_ALLOWED: 'La lecture des versions Google exige une autorisation serveur dédiée. Consultez Configuration.',
  };
  return code ? messages[code] ?? code : '—';
}
