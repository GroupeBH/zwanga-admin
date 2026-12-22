const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => {
    assert.ok(Object.hasOwn(mocks, name), 'Unexpected dependency: ' + name);
    return mocks[name];
  }, exports);
  return exports;
}

const roles = load('lib/features/auth/adminRoles.ts');
const nav = load('app/components/admin/navigation.ts', { 'lucide-react': {} });
const marketing = load('lib/features/marketing/marketing.ts');
const paths = (role, permissions = []) => nav.withStoreNavigation(nav.workspaceGroups(role), permissions)
  .flatMap(g => g.items.map(i => i.href));
const manager = 'marketing_manager';

test('the marketing workspace and admin menus do not grant each other privileges', () => {
  assert.equal(roles.getAdminRoleLabel(manager), 'Responsable marketing');
  assert.equal(roles.backOfficeHome(manager), '/marketing');
  assert.equal(roles.isAdminRole(manager), false);
  assert.deepEqual(paths(manager), ['/marketing', '/marketing/trajets', '/marketing/rapports', '/terrain-agents', '/sms-marketing', '/settings', '/profile']);
  const granted = paths(manager, ['store.analytics.read', 'mobile.campaigns.read']);
  assert.ok(granted.includes('/stores') && granted.includes('/mobile-operations'));
  for (const url of granted) assert.ok(roles.allowsWorkspace(manager, url), url);
  // Les équipes terrain oui ; la boîte de demandes inter-équipes et les espaces partenaires non.
  for (const url of ['/users', '/users/123', '/kyc', '/payments', '/promotions', '/app-updates', '/dashboard', '/demandes-agents', '/espaces-partenaires', '/terrain-agents/autre']) {
    assert.equal(roles.allowsWorkspace(manager, url), false, url);
  }
  assert.equal(roles.allowsWorkspace(manager, '/marketing/autre'), false);
  for (const role of ['admin', 'marketer', 'driver', undefined]) {
    for (const url of ['/marketing', '/marketing/trajets', '/marketing/rapports']) {
      assert.equal(roles.allowsWorkspace(role, url), false, `${role} ${url}`);
      assert.equal(paths(role).includes(url), false, `${role} ${url}`);
    }
  }
  assert.equal(roles.backOfficeHome('marketer'), '/dashboard');
  assert.equal(paths('marketer').includes('/sms-marketing'), false);
  assert.ok(paths('super_admin').includes('/marketing'));
  assert.ok(roles.allowsWorkspace('super_admin', '/marketing'));
  for (const url of ['/marketing/trajets', '/marketing/rapports']) {
    assert.ok(paths('super_admin').includes(url), url);
    assert.ok(roles.allowsWorkspace('super_admin', url), url);
  }
  const item = href => ({ href, label: '', icon: null });
  assert.equal(nav.isNavItemActive(item('/marketing'), '/marketing/trajets', ''), false);
  assert.equal(nav.isNavItemActive(item('/marketing/trajets'), '/marketing/trajets', ''), true);
  assert.equal(nav.adminLocation('/marketing/rapports', manager).label, 'Rapports');
});

test('marketing dates follow Kinshasa midnight with at most 366 complete calendar dates', () => {
  assert.deepEqual(marketing.recent(7, Date.parse('2024-02-29T23:00:00Z')), { from: '2024-02-24', to: '2024-03-01' });
  assert.equal(marketing.recent(1, Date.parse('2024-02-29T22:59:59Z')).to, '2024-02-29');
  const valid = (from, to) => marketing.validPeriod({ from, to }, '2025-01-01');
  assert.ok(valid('2024-01-01', '2024-12-31'));
  assert.ok(valid('2024-02-29', '2024-02-29'));
  assert.equal(valid('2024-01-01', '2025-01-01'), false);
  assert.equal(valid('2024-02-30', '2024-03-01'), false);
  assert.equal(valid('2024-02-01', '2024-01-31'), false);
  assert.equal(valid('2024-12-31', '2025-01-02'), false);
  assert.equal(marketing.percent(null), '—');
  assert.equal(marketing.percent(0), '0 %');
});

const audience = { role: 'passenger', segment: 'one_booking', zoneId: 'e4ee7d9e-fe4d-4648-b050-b336a7f9d11f' };
for (const channel of ['sms', 'push']) {
  test(channel + ' draft preserves the exact audience without transferring contact details or actions', () => {
    const url = new URL(marketing.campaignLink(channel, { ...audience, phones: ['secret'], launch: true }), 'https://admin.invalid');
    assert.equal(url.pathname, channel === 'sms' ? '/sms-marketing' : '/mobile-operations');
    assert.equal(url.searchParams.get(channel === 'sms' ? 'campagne' : 'nouvelle'), channel === 'sms' ? 'nouvelle' : '1');
    assert.equal(url.searchParams.has('phones') || url.searchParams.has('launch'), false);
    assert.deepEqual(marketing.readTarget(url.search), audience);
  });
}
test('invalid or ambiguous filters fail closed and are never broadened to all accounts', () => {
  for (const input of ['segment=constructor', 'segment=__proto__', 'segment=unknown', 'population=admin',
    'population=passenger&population=driver', 'zoneId=invalid', 'zoneId=']) {
    assert.equal(marketing.readTarget(input), null, input);
  }
  assert.deepEqual(marketing.readTarget(''), {});
});

let endpoints;
load('lib/features/marketing/marketingApi.ts', {
  '../api/baseApi': { baseApi: { injectEndpoints: config => {
    endpoints = config.endpoints({ query: x => x, mutation: x => x });
    return {};
  } } },
});
test('reports include the entire period and active filters, with JSON errors and binary success', async () => {
  const filters = { from: '2026-02-01', to: '2026-03-01', interval: 'week', role: 'driver' };
  assert.deepEqual(endpoints.marketingOverview.query(filters).params, filters);
  for (const format of ['xls', 'pdf']) {
    const req = endpoints.marketingExport.query({ ...filters, format });
    assert.equal(req.url, '/admin/marketing/reports/export');
    assert.deepEqual(req.params, { ...filters, format });
    assert.equal(await req.responseHandler({ ok: true, blob: () => 'file' }), 'file');
    assert.equal(await req.responseHandler({ ok: false, json: () => 'error' }), 'error');
  }
});
test('live trip counts and their report keep the period and download as files', async () => {
  const period = { from: '2026-03-01', to: '2026-03-01' };
  assert.deepEqual(endpoints.marketingTrips.query(period), { url: '/admin/marketing/trips', params: period });
  const req = endpoints.marketingTripsExport.query({ ...period, interval: 'hour', format: 'pdf' });
  assert.equal(req.url, '/admin/marketing/trips/export');
  assert.deepEqual(req.params, { ...period, interval: 'hour', format: 'pdf' });
  assert.equal(await req.responseHandler({ ok: true, blob: () => 'file' }), 'file');
  assert.equal(await req.responseHandler({ ok: false, json: () => 'error' }), 'error');
  assert.ok(endpoints.marketingTripsExport.invalidatesTags.some(t => t.type === 'Marketing' && t.id === 'audit'));
});
test('budget changes and promotion decisions carry server revision and refresh audit history', () => {
  const budget = { revision: 8, dailyCredits: 0 };
  assert.deepEqual(endpoints.setMarketingBudget.query(budget), { url: '/admin/marketing/sms-budget', method: 'PUT', body: budget });
  const review = { revision: 4, decision: 'rejected', reason: 'Dates à corriger' };
  assert.deepEqual(endpoints.reviewPromotion.query({ id: 'a/b', ...review }), {
    url: '/admin/marketing/promotions/a%2Fb/review', method: 'POST', body: review,
  });
  assert.deepEqual(endpoints.withdrawPromotion.query({ id: 'x', revision: 4 }).body, { revision: 4 });
  for (const name of ['setMarketingBudget', 'proposePromotion', 'reviewPromotion', 'withdrawPromotion', 'marketingExport']) {
    assert.ok(endpoints[name].invalidatesTags.some(t => t.type === 'Marketing' && t.id === 'audit'));
  }
});
test('audience and SMS impact use dedicated marketing endpoints', () => {
  assert.deepEqual(endpoints.marketingAudience.query(audience), {
    url: '/admin/marketing/audiences/estimate', method: 'POST', body: audience,
  });
  assert.equal(endpoints.smsPerformance.query('x'), '/admin/marketing/campaigns/sms/x/performance');
});

test('the manager steers field teams in the shared page, without account, card or bonus administration', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const page = read('app/(admin)/terrain-agents/page.tsx');
  assert.match(page, /canManage = \(isAdminRole\(role\) \|\| isMarketingManager\(role\)\) && unlocked/);
  assert.match(page, /canAdminister = isAdminRole\(role\) && unlocked/);
  // Création d'équipe et ajout d'agent restent derrière canAdminister.
  assert.match(page, /\{canAdminister && <button type="button" className=\{`\$\{shared\.primaryButton\} \$\{styles\.addButton\}`\}/);
  assert.match(page, /dialog === "agent" && team && canAdminister/);
  assert.match(page, /<CardsPanel [^>]*readOnly=\{!canAdminister\}/);
  assert.match(page, /<RequestsPanel [^>]*readOnly=\{!canAdminister\}/);
  assert.match(page, /<ReportsPanel [^>]*history=\{canAdminister\}/);
  assert.match(read('app/(admin)/terrain-agents/MembersPanel.tsx'), /isField && canAdminister &&/);
  assert.match(read('app/(admin)/terrain-agents/RequestsPanel.tsx'), /request\.status === 'PENDING' && readOnly \?/);
  // Sans montant, le classement annonce seulement le lauréat.
  assert.match(read('app/(admin)/terrain-agents/RankingPanel.tsx'), /data\.bonus\.amountTokens === undefined/);
  assert.equal(marketing.auditLabel('field.target'), 'Objectif terrain fixé');
  assert.match(read('app/(admin)/marketing/Activity.tsx'), /\{auditLabel\(row\.action\)\}/);
});

test('the stores page opens on growth and keeps the manager to growth and reviews', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'app/(admin)/stores/page.tsx'), 'utf8');
  assert.match(page, /const MANAGER_TABS = \["growth", "reviews"\]/);
  assert.match(page, /\(!manager \|\| MANAGER_TABS\.includes\(id\)\)/);
  assert.match(page, /useState\("growth"\)/);
  // L'alerte technique sur les imports ne s'adresse qu'aux comptes qui les suivent.
  assert.match(page, /!status\.data\?\.scheduled && can\("store\.sync\.read"\)/);
});

test('the manager profile lists only the screens of the menu and shows only their own journal actions', () => {
  const profile = load('app/(admin)/profile/profileModel.ts', {
    '@/app/components/admin/navigation': nav,
    '@/lib/features/marketing/marketing': marketing,
  });
  const hrefs = permissions => profile.managerWorkspaces(manager, permissions).map(w => w.href);
  assert.deepEqual(hrefs([]), ['/marketing', '/marketing/trajets', '/marketing/rapports', '/terrain-agents', '/sms-marketing']);
  // Stores et supervision mobile n'apparaissent qu'avec les permissions renvoyées par l'API.
  assert.deepEqual(hrefs(['store.analytics.read', 'mobile.campaigns.read']).slice(-2), ['/stores', '/mobile-operations']);
  for (const workspace of profile.managerWorkspaces(manager, ['store.analytics.read', 'mobile.campaigns.read'])) {
    assert.ok(workspace.description, workspace.href);
    assert.ok(roles.allowsWorkspace(manager, workspace.href), workspace.href);
  }

  const rows = [
    { id: '1', createdAt: '2026-12-21T10:00:00Z', actorId: 'me', action: 'report.export', targetId: null },
    { id: '2', createdAt: '2026-12-21T09:00:00Z', actorId: 'other', action: 'sms.launch', targetId: null },
    { id: '3', createdAt: '2026-12-21T08:00:00Z', actorId: 'me', action: 'unknown.action', targetId: null },
    { id: '4', createdAt: '2026-12-21T07:00:00Z', actorId: null, action: 'sms.scheduled_started', targetId: null },
  ];
  assert.deepEqual(marketing.actionsBy(rows, 'me').map(r => r.id), ['1', '3']);
  assert.deepEqual(marketing.actionsBy(rows, 'me', 1).map(r => r.id), ['1']);
  assert.equal(marketing.auditLabel('report.export'), 'Rapport exporté');
  assert.equal(marketing.auditLabel('unknown.action'), 'unknown.action');

  assert.deepEqual(profile.budgetGauge({ dailyCredits: 0, used: 0, remaining: 0 }), { usedPercent: 0, tone: 'empty' });
  assert.deepEqual(profile.budgetGauge({ dailyCredits: 100, used: 40, remaining: 60 }), { usedPercent: 40, tone: 'success' });
  assert.deepEqual(profile.budgetGauge({ dailyCredits: 100, used: 85, remaining: 15 }), { usedPercent: 85, tone: 'warning' });
  assert.deepEqual(profile.budgetGauge({ dailyCredits: 100, used: 120, remaining: 0 }), { usedPercent: 100, tone: 'danger' });

  const page = fs.readFileSync(path.join(__dirname, '..', 'app/(admin)/profile/page.tsx'), 'utf8');
  assert.match(page, /if \(isMarketingManager\(user\.role\)\) return <ManagerProfile user=\{user\} \/>;/);
});
