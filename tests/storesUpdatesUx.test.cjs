const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const root = path.join(__dirname, '..');
const icons = new Proxy({}, { get: () => () => null });

/** Charge un module TS/TSX : dépendances réelles sauf celles fournies en mocks. */
function load(file, mocks = {}) {
  const filename = path.isAbsolute(file) ? file : path.join(root, file);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const resolve = (base) => ['.tsx', '.ts'].map((ext) => base + ext).find(fs.existsSync);
  new Function('require', 'exports', 'module', code)((name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    if (name === 'lucide-react') return icons;
    if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
    const target = name.startsWith('@/') ? resolve(path.join(root, name.slice(2))) : name.startsWith('.') ? resolve(path.resolve(path.dirname(filename), name)) : null;
    if (target) return load(target, mocks);
    throw new Error('Unexpected dependency: ' + name);
  }, module.exports, module);
  return module.exports;
}

const labels = load('lib/features/stores/storeLabels.ts');
const performance = load('lib/features/stores/storePerformance.ts');
const releases = load('lib/features/appUpdates/releaseState.ts');

const powerData = [{ platform: 'iOS', metricCategories: [{ identifier: 'LAUNCH', metrics: [{ identifier: 'launchTime', unit: { displayName: 'ms' }, datasets: [{ filterCriteria: { device: 'all_iphones', percentile: 'percentile.fifty' }, points: [{ version: '1.0', value: 0 }, { version: '2.0', value: 25 }, { version: '3.0', value: null }] }, { filterCriteria: { device: 'all_iphones', percentile: 'percentile.ninety' }, points: [{ version: '2.0', value: 50 }] }] }] }] }];
test('Apple performance counts versions, not platforms, retaining units and percentiles', () => {
  const points = performance.applePerformancePoints(powerData);
  assert.equal(points.length, 3);
  assert.equal(points[0].value, 0);
  assert.equal(points[2].percentile, 'percentile.ninety');
  assert.equal(points[1].unit, 'ms');
  const view = labels.describeVital({ platform: 'apple', externalId: 'apple.power_performance', content: { state: 'available', productData: powerData } });
  assert.equal(view.facts.find(f => f.label === 'Versions mesurées').value, '2');
  assert.deepEqual(performance.applePerformancePoints(null), []);
});
test('Apple feedback is not confused with Power metrics or a complete crash counter', () => {
  const view = labels.describeVital({ platform: 'apple', content: { category: 'beta_crash', version: '182', deviceModel: 'iPhone', osVersion: '18.5', createdDate: '2026-11-02T10:00:00Z' } });
  assert.equal(view.title, 'Retour de crash TestFlight');
  assert.ok(view.facts.some(f => f.label === 'Build' && f.value === '182'));
  assert.match(view.notes, /App Store Connect/);
  const error = labels.describeVital({ platform: 'apple', externalId: 'apple.beta_crashes.capability', content: { errorCode: 'PROVIDER_PERMISSION_DENIED' } });
  assert.equal(error.status.label, 'Source indisponible');
});
test('Apple performance table renders all measurements without summing percentiles', () => {
  const { StorePerformanceDetails } = load('app/(admin)/stores/StorePerformanceDetails.tsx');
  const html = renderToStaticMarkup(React.createElement(StorePerformanceDetails, { data: powerData }));
  assert.match(html, /Temps de lancement/);
  assert.match(html, /P50 \(médiane\)/);
  assert.match(html, /P90/);
  assert.match(html, /25/);
  assert.match(html, /50/);
  assert.doesNotMatch(html, />75</);
});
test('country view forwards filters, distinguishes stores and handles missing/error states', () => {
  const filters = { from: '2026-11-01', to: '2026-11-02', platform: 'apple', country: 'COD' };
  let received;
  let result = { currentData: { items: [{ platform: 'apple', metric: 'apple.first_time_downloads', country: 'COD', value: '12' }], hasMore: true } };
  const { StoreCountries } = load('app/(admin)/stores/StoreCountries.tsx', {
    '@/lib/features/stores/storesApi': { useGetStoreCountriesQuery: params => { received = params; return result; } },
    '@/lib/utils/apiErrors': { getApiErrorMessage: (_, fallback) => fallback },
  });
  let html = renderToStaticMarkup(React.createElement(StoreCountries, { filters }));
  assert.deepEqual(received, { ...filters, page: 1, limit: 25 });
  assert.match(html, /App Store · Premiers téléchargements/);
  assert.match(html, /COD/);
  result = { currentData: { items: [], hasMore: false } };
  html = renderToStaticMarkup(React.createElement(StoreCountries, { filters }));
  assert.match(html, /Aucun rapport/);
  result = { error: {} };
  html = renderToStaticMarkup(React.createElement(StoreCountries, { filters }));
  assert.match(html, /role="alert"/);
  assert.doesNotMatch(html, /Aucun rapport/);
});

/* ------------------------------------------------------------- libellés */

test('store metrics are named in French, never shown as bare technical ids', () => {
  assert.equal(labels.metricLabel('google.device_installs'), 'Google Play · Installations (appareils)');
  assert.equal(labels.metricLabel('apple.first_time_downloads'), 'App Store · Premiers téléchargements');
  assert.equal(labels.metricLabel('google.new_metric'), 'Google Play · New metric');
});

test('Google tracks and Apple versions become readable cards with status tones', () => {
  const track = labels.describeRelease({
    platform: 'google', externalId: 'production',
    content: { track: 'production', releases: [{ name: '1.5.0', status: 'inProgress', versionCodes: ['42'], userFraction: 0.2, releaseNotes: [{ language: 'en-US', text: 'Fixes' }, { language: 'fr-FR', text: 'Corrections' }] }] },
  });
  assert.equal(track.title, 'Piste Production');
  assert.equal(track.items[0].status.label, 'Déploiement progressif');
  assert.equal(track.items[0].status.tone, 'warning');
  assert.deepEqual(track.items[0].facts.map((fact) => fact.value), ['42', '20 % des utilisateurs']);
  assert.equal(track.items[0].notes, 'Corrections');

  const apple = labels.describeRelease({ platform: 'apple', externalId: 'v1', content: { versionString: '1.5.0', appStoreState: 'REJECTED', buildVersion: '12', releaseType: 'MANUAL' } });
  assert.equal(apple.title, 'Version 1.5.0');
  assert.deepEqual(apple.status, { label: 'Refusée par Apple', tone: 'critical' });
  assert.ok(apple.facts.some((fact) => fact.label === 'Build' && fact.value === '12'));
});

test('builds, TestFlight groups and stability records are described without raw JSON', () => {
  assert.equal(labels.describeBuild({ platform: 'apple', externalId: 'b', content: { version: '12', processingState: 'VALID', expired: true } }).status.label, 'Expiré');
  assert.match(labels.describeBuild({ platform: 'apple', externalId: 'betaGroup:1', content: { category: 'beta_group', name: 'Chauffeurs', publicLinkEnabled: true } }).title, /TestFlight « Chauffeurs »/);
  const issue = labels.describeVital({ platform: 'google', externalId: 'apps/x/errorIssues/1', content: { category: 'error_issue', type: 'CRASH', cause: 'NullPointerException', errorReportCount: '17', issueUri: 'javascript:alert(1)' } });
  assert.equal(issue.title, 'Plantage');
  assert.equal(issue.status.label, '17 rapport(s)');
  assert.equal(issue.link, undefined, 'only https links are offered');
  assert.equal(labels.describeVital({ platform: 'google', externalId: 'crashRateMetricSet', content: { state: 'available' } }).title, 'Taux de plantage');
});

test('review steps, alert rule checks and cadences match the server rules', () => {
  assert.equal(labels.stars(2), '★★☆☆☆');
  assert.equal(labels.reviewStep('new'), 0);
  assert.equal(labels.reviewStep('pending_approval'), 1);
  assert.equal(labels.reviewStep('responded'), 3);
  const rule = { name: 'Avis négatif', type: 'negative_review', platform: '', metric: '', threshold: '2' };
  assert.equal(labels.alertRuleProblem(rule), null);
  assert.match(labels.alertRuleProblem({ ...rule, threshold: '6' }), /1 à 5/);
  assert.match(labels.alertRuleProblem({ ...rule, type: 'metric_above', threshold: '10' }), /indicateur/);
  assert.match(labels.alertRuleProblem({ ...rule, type: 'mobile_registration_drop_percent', platform: 'google', threshold: '20' }), /toutes les plateformes/);
  assert.equal(labels.cadenceLabel(1440), 'une fois par jour');
  assert.equal(labels.cadenceLabel(180), 'toutes les 3 heures');
  assert.equal(labels.cadenceLabel(15), 'toutes les 15 minutes');
});

/* ------------------------------------------------------- mises à jour */

const release = (id, platform, version, build, available, extra = {}) =>
  ({ id, platform, version, build, notes: '', available, publishedAt: '2026-11-20T10:00:00Z', ...extra });

test('a new announcement is checked like the server: duplicates, older versions and invalid numbers', () => {
  const list = [release('3', 'android', '1.4.0', '41.0.0', true), release('2', 'android', '1.3.0', '40.0.0', false), release('1', 'ios', '1.4.0', '12.0.0', true)];
  assert.equal(releases.normalizeVersion('1.5'), '1.5.0');
  assert.equal(releases.normalizeVersion('1.5.0.1'), null);
  assert.equal(releases.checkNewRelease({ platform: 'android', version: '1.4', build: '41' }, list).kind, 'duplicate');
  assert.equal(releases.checkNewRelease({ platform: 'android', version: '1.3.5', build: '45' }, list).kind, 'older');
  assert.equal(releases.checkNewRelease({ platform: 'android', version: '1.4.0', build: '41.1' }, list).kind, 'ok');
  assert.equal(releases.checkNewRelease({ platform: 'android', version: '1.5.0', build: '42' }, list).kind, 'ok');
  assert.deepEqual(releases.checkNewRelease({ platform: 'android', version: 'v1.5', build: '42' }, list), { kind: 'invalid', field: 'version' });
  // Android peut comparer sur le seul numéro de build natif.
  const native = [release('9', 'android', '2.0.0', '50.0.0', true, { comparison: 'native_build' })];
  assert.equal(releases.checkNewRelease({ platform: 'android', version: '3.0.0', build: '49' }, native).kind, 'older');
  assert.equal(releases.displayBuild('41.0.0'), '41');
  assert.equal(releases.displayBuild('41.2.0'), '41.2');
});

test('an inactive announcement says whether it was replaced or withdrawn, and reminders expire after 7 days', () => {
  const list = [release('3', 'android', '1.4.0', '41.0.0', true), release('2', 'android', '1.3.0', '40.0.0', false), release('1', 'ios', '1.4.0', '12.0.0', false)];
  assert.equal(releases.releaseStatus(list[0], list).label, 'Annonce active');
  assert.equal(releases.releaseStatus(list[1], list).label, 'Remplacée par la 1.4.0');
  assert.equal(releases.releaseStatus(list[2], list).label, 'Retirée');
  const now = Date.parse('2026-11-25T10:00:00Z');
  assert.equal(releases.campaignState({ active: true, createdAt: '2026-11-24T10:00:00Z', releaseId: '3' }, list, now).running, true);
  assert.match(releases.campaignState({ active: true, createdAt: '2026-11-10T10:00:00Z', releaseId: '3' }, list, now).label, /7 jours/);
  assert.match(releases.campaignState({ active: true, createdAt: '2026-11-24T10:00:00Z', releaseId: '2' }, list, now).label, /remplacée/);
  assert.equal(releases.campaignState({ active: false }, list, now).label, 'Arrêté');
});

const feedback = { confirmAction: async () => true, notify() {}, promptText: async () => null };
const skeleton = { Skeleton: () => null, SkeletonCards: () => null };
const mutation = () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }];

test('the updates page shows the live announcement per platform and a readable history', () => {
  const list = [release('3', 'android', '1.4.0', '41.0.0', true), release('2', 'android', '1.3.0', '40.0.0', false)];
  const api = {
    useGetAppUpdateStatusQuery: () => ({ data: { enabled: true, automaticFromStores: false }, isLoading: false }),
    useGetAppReleasesQuery: () => ({ data: list, isFetching: false, isLoading: false }),
    useDispatchAppReleaseMutation: mutation,
    usePublishAppReleaseMutation: mutation,
    useWithdrawAppReleaseMutation: mutation,
    usePreviewUpdateCampaignQuery: () => ({ currentData: { eligibleInstallations: 1234 }, isFetching: false }),
    useGetUpdateCampaignsQuery: () => ({ data: [{ id: 'c1', title: 'Rappel', body: 'Mettez à jour', active: true, createdAt: new Date().toISOString(), releaseId: '3', queued: '10', sent: '8' }], isFetching: false }),
    useCreateUpdateCampaignMutation: mutation,
    useWithdrawUpdateCampaignMutation: mutation,
  };
  const Page = load('app/(admin)/app-updates/page.tsx', {
    'next/link': ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
    '@/lib/features/appUpdates/appUpdatesApi': api,
    '@/lib/utils/apiErrors': { getApiErrorMessage: (_error, fallback) => fallback },
    '@/app/components/ui/Feedback': feedback,
    '@/app/components/ui/Skeleton': skeleton,
  }).default;
  const html = renderToStaticMarkup(React.createElement(Page));
  for (const text of ['1.4.0', 'build 41', 'Aucune annonce active', 'Remplacée par la 1.4.0', 'Annonce active', 'Envoyer à 1', 'En cours d’envoi', 'Android 1.4.0 (build 41)'])
    assert.ok(html.includes(text), text);
  assert.match(html, /disabled=""[^>]*type="submit"|type="submit"[^>]*disabled=""/, 'the announcement stays disabled until the numbers are valid and confirmed');
});

/* -------------------------------------------------------------- stores */

const storeMocks = (overrides = {}) => ({
  '@/lib/features/stores/storesApi': {
    useGetStoreRecordsQuery: () => ({ currentData: { items: [], total: 0 } }),
    useGetStoreResourceQuery: () => ({}),
    useGetStoreDashboardQuery: () => ({}),
    useStoreActionMutation: mutation,
    useGetStoreReviewQuery: () => ({}),
    useReplyStoreReviewMutation: mutation,
    useGetStoreDiagnosticsQuery: () => ({}),
    ...overrides,
  },
  '@/lib/features/users/usersApi': { useGetAdminAccountsQuery: () => ({ data: { accounts: [{ id: 'u1', firstName: 'Awa', lastName: 'Mbuyi', isActive: true }] } }) },
  '@/lib/utils/apiErrors': { getApiErrorMessage: (_error, fallback) => fallback },
  '@/app/components/ui/Feedback': feedback,
  '@/app/components/ui/Skeleton': skeleton,
});

test('history shows the real executor and source issues even with API scheduling enabled', () => {
  const job = { id: 'sample', platform: 'apple', task: 'vitals', attempts: 1, processed: 12,
    createdAt: '2026-12-18T16:36:58Z', state: 'failed', errorCode: 'STORE_PARTIAL_IMPORT',
    execution: { executor: 'bullmq', issues: [{ source: 'apple.crash_analytics.capability', code: 'REPORTS_NOT_YET_AVAILABLE' }] } };
  const { StoreSyncs } = load('app/(admin)/stores/StoreSyncs.tsx', storeMocks({
    useGetStoreJobsQuery: () => ({ currentData: { items: [job, { ...job, id: 'legacy', execution: undefined }], total: 2 } }),
    useRetryStoreSyncMutation: mutation,
    useRequestAppleAnalyticsMutation: mutation,
  }));
  const html = renderToStaticMarkup(React.createElement(StoreSyncs, {
    permissions: ['store.sync.execute'], status: { platforms: [], executor: 'api_cron', scheduled: false },
    platform: 'apple', period: { from: '2026-12-01', to: '2026-12-18', valid: true }, page: 1,
  }));
  assert.match(html, /planificateur API est actif/);
  assert.match(html, /Import incomplet/);
  assert.match(html, /apple.crash_analytics.capability/);
  assert.match(html, /REPORTS_NOT_YET_AVAILABLE/);
  assert.equal((html.match(/Worker BullMQ/g) ?? []).length, 1);
});

test('versions are listed as readable cards with a collapsed technical detail', () => {
  const items = [
    { id: 'r1', platform: 'google', kind: 'release', externalId: 'production', syncedAt: '2026-11-24T08:00:00Z', isCurrent: true, content: { track: 'production', releases: [{ name: '1.5.0', status: 'completed', versionCodes: ['42'] }] } },
    { id: 'r2', platform: 'apple', kind: 'release', externalId: 'a1', syncedAt: '2026-11-24T08:00:00Z', isCurrent: true, content: { versionString: '1.5.0', appStoreState: 'READY_FOR_SALE' } },
  ];
  const { StoreRecordList } = load('app/(admin)/stores/StoreVersions.tsx', storeMocks({ useGetStoreRecordsQuery: () => ({ currentData: { items, total: 2 } }) }));
  const html = renderToStaticMarkup(React.createElement(StoreRecordList, { kind: 'release', page: 1, setPage() {}, editable: true, canManageTeam: true }));
  for (const text of ['Piste Production', 'Publiée', 'Version 1.5.0', 'Disponible sur l’App Store', 'Suivi interne', 'Détails techniques'])
    assert.ok(html.includes(text), text);
  assert.match(html, /<details[^>]*><summary>Détails techniques<\/summary>/, 'raw data stays folded');
});

test('a review card shows stars, a clear reply state and the reply action', () => {
  const { StoreReview } = load('app/(admin)/stores/StoreReview.tsx', storeMocks());
  const record = { id: 'v1', platform: 'google', kind: 'review', externalId: 'x', syncedAt: '', isCurrent: true, content: { rating: 2, author: 'Jean', text: 'Le paiement a échoué', modifiedAt: '2026-11-20T10:00:00Z', response: null } };
  const html = renderToStaticMarkup(React.createElement(StoreReview, { record, permissions: ['store.reviews.draft'], team: { options: [], available: false, name: () => '' } }));
  for (const text of ['★★☆☆☆', 'Jean', 'Le paiement a échoué', 'Sans réponse', 'Répondre']) assert.ok(html.includes(text), text);
});

test('source availability is a single folded banner that counts what needs attention', () => {
  const recent = new Date(Date.now() - 3600000).toISOString();
  const diagnostics = { platforms: [{ platform: 'google', appId: 'com.zwanga', checkedAt: null, sources: [
    { task: 'reviews', state: 'ready', reasonCode: null, missingVariables: [], lastJob: { id: 'j', state: 'succeeded', processed: 3, errorCode: null, createdAt: recent, completedAt: recent } },
    { task: 'reports', state: 'unchecked', reasonCode: null, missingVariables: [], lastJob: null },
  ] }] };
  const { StoreAvailability } = load('app/(admin)/stores/StoreAvailability.tsx', storeMocks({ useGetStoreDiagnosticsQuery: () => ({ currentData: diagnostics }) }));
  const status = { enabled: true, scheduled: true, permissions: ['store.sync.execute'], platforms: [] };
  const html = renderToStaticMarkup(React.createElement(StoreAvailability, { status, openTab() {}, start() {}, importing: false, validRange: true }));
  assert.match(html, /1 source de données à vérifier/);
  assert.ok(!/<details[^>]* open/.test(html), 'the detail is folded by default');
  assert.ok(html.includes('Importer maintenant'));
});
