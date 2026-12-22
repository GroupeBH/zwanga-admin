const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { configureStore } = require('@reduxjs/toolkit');
const root = path.resolve(__dirname, '..');

// Execute the actual API slices and components, substituting only HTTP and
// browser hooks. These fixtures are test-only; no live ticket/report is changed.
function loader(overrides = {}) {
  const cache = new Map();
  function load(filename) {
    const absolute = path.resolve(root, filename);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const module = { exports: {} };
    cache.set(absolute, module);
    const localRequire = createRequire(absolute);
    const customRequire = name => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
      if (name.startsWith('@/') || name.startsWith('.')) {
        const resolved = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.resolve(path.dirname(absolute), name);
        for (const ext of ['.ts', '.tsx']) if (fs.existsSync(resolved + ext)) return load(resolved + ext);
      }
      return localRequire(name);
    };
    const code = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    new Function('require', 'module', 'exports', code)(customRequire, module, module.exports);
    return module.exports;
  }
  return load;
}

const report = { id: 'report-1', reporterId: 'user-1', reportedUserId: 'user-2', reporter: null, reportedUser: null,
  reason: 'safety_concern', description: 'Signalement API', status: 'pending', createdAt: '2026-11-10T10:00:00Z' };
const ticket = { id: 'ticket-1', userId: 'user-1', subject: 'Ticket API', priority: 'high', status: 'open', category: 'payment',
  assignedAdminId: null, user: null, assignedAdmin: null, createdAt: '2026-11-10T10:00:00Z', lastMessageAt: '2026-11-10T10:00:00Z',
  messages: [{ id: 'message-1', content: 'Message reçu du backend', sender: null, isInternal: false, createdAt: '2026-11-10T10:00:00Z' }] };
const reportPage = { reports: [report], total: 123, page: 1, limit: 20 };
const ticketPage = { data: [ticket], total: 87, page: 1, limit: 20, meta: { total: 87, page: 1, limit: 20 } };

test('a rescue notice opens its local support ticket and ignores malformed or unrelated targets', () => {
  const { rescueSupportHref } = loader()('lib/features/notifications/rescueSupport.ts');
  const id = '3a77946b-0bfb-49b3-bcc7-a3740bf6c181';
  assert.equal(rescueSupportHref({ type: 'rescue_support_alert', ticketId: id }), '/support?ticket=' + id);
  assert.equal(rescueSupportHref({ type: 'rescue_support_alert', ticketId: '../private' }), '/support');
  assert.equal(rescueSupportHref({ type: 'field_request_created', ticketId: id }), null);
});

function httpHarness(t) {
  const oldFetch = global.fetch, oldBase = process.env.NEXT_PUBLIC_API_PUBLIC_URL;
  process.env.NEXT_PUBLIC_API_PUBLIC_URL = 'https://backend.invalid/api/v1';
  const calls = [];
  let handle = () => Response.json({});
  global.fetch = async request => {
    const call = { url: new URL(request.url), method: request.method, authorization: request.headers.get('authorization'), credentials: request.credentials };
    if (request.method !== 'GET') call.body = JSON.parse(await request.clone().text());
    calls.push(call);
    return handle(call);
  };
  const load = loader({ '@/lib/utils/cookies': {
    getAccessToken: () => 'test-access', getRefreshToken: () => undefined,
    getAuthSessionId: () => 'test-session', clearAuthTokens() {}, setAuthTokens() {},
  } });
  const { reportsApi: api } = load('lib/features/reports/reportsApi.ts');
  load('lib/features/support/supportApi.ts');
  const store = configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: get => get().concat(api.middleware) });
  t.after(() => {
    store.dispatch(api.util.resetApiState()); global.fetch = oldFetch;
    if (oldBase === undefined) delete process.env.NEXT_PUBLIC_API_PUBLIC_URL; else process.env.NEXT_PUBLIC_API_PUBLIC_URL = oldBase;
  });
  return { api, store, calls, respond: next => { handle = next; },
    run: (name, args) => store.dispatch(api.endpoints[name].initiate(args, { subscribe: false, forceRefetch: true })).unwrap() };
}

test('reports use the authenticated admin endpoint with server filters, pagination and total', async t => {
  const h = httpHarness(t); h.respond(() => Response.json(reportPage));
  assert.deepEqual(await h.run('getReports', { page: 3, limit: 20, status: 'pending', reason: 'fraud', search: 'Test +000' }), reportPage);
  const c = h.calls[0];
  assert.equal(c.url.pathname, '/api/v1/safety/admin/reports');
  assert.deepEqual(Object.fromEntries(c.url.searchParams), { page: '3', limit: '20', status: 'pending', reason: 'fraud', search: 'Test +000' });
  assert.equal(c.authorization, 'Bearer test-access'); assert.equal(c.credentials, 'include');
});

test('report decisions and batches use the existing PUT and POST contracts', async t => {
  const h = httpHarness(t);
  h.respond(() => Response.json({ ...report, status: 'resolved' }));
  await h.run('updateReportStatus', { reportId: report.id, body: { status: 'resolved', adminNotes: 'Vérifié' } });
  const batch = { results: [{ id: report.id, success: true }, { id: 'missing', success: false, statusCode: 404 }], total: 2, succeeded: 1, failed: 1 };
  h.respond(() => Response.json(batch));
  assert.deepEqual(await h.run('bulkUpdateReportStatus', { ids: [report.id, 'missing'], status: 'under_review' }), batch);
  assert.equal(h.calls[0].method, 'PUT'); assert.equal(h.calls[0].url.pathname, '/api/v1/safety/reports/report-1/status');
  assert.deepEqual(h.calls[0].body, { status: 'resolved', adminNotes: 'Vérifié' });
  assert.equal(h.calls[1].method, 'POST'); assert.equal(h.calls[1].url.pathname, '/api/v1/safety/admin/reports/bulk-status');
  assert.deepEqual(h.calls[1].body, { ids: [report.id, 'missing'], status: 'under_review' });
});

test('support reads all admin tickets and actual conversation messages, never the current user list', async t => {
  const h = httpHarness(t); h.respond(() => Response.json(ticketPage));
  assert.deepEqual(await h.run('listAdminTickets', { page: 2, limit: 20, status: 'open', priority: 'urgent', search: 'paiement' }), ticketPage);
  h.respond(() => Response.json(ticket));
  assert.deepEqual(await h.run('getAdminTicket', ticket.id), ticket);
  assert.equal(h.calls[0].url.pathname, '/api/v1/support/admin/tickets');
  assert.equal(h.calls[0].url.searchParams.get('priority'), 'urgent');
  assert.equal(h.calls[0].url.searchParams.get('page'), '2');
  assert.equal(h.calls[1].url.pathname, '/api/v1/support/admin/tickets/ticket-1');
});

test('support replies, internal notes, assignment and status are real authenticated mutations', async t => {
  const h = httpHarness(t); h.respond(() => Response.json(ticket));
  for (const isInternal of [false, true]) await h.run('addAdminTicketMessage', { ticketId: ticket.id, body: { content: 'Réponse', isInternal } });
  await h.run('assignAdminTicket', { ticketId: ticket.id, body: {} });
  await h.run('updateAdminTicketStatus', { ticketId: ticket.id, body: { status: 'resolved' } });
  assert.deepEqual(h.calls.map(c => [c.method, c.url.pathname, c.body]), [
    ['POST', '/api/v1/support/admin/tickets/ticket-1/messages', { content: 'Réponse', isInternal: false }],
    ['POST', '/api/v1/support/admin/tickets/ticket-1/messages', { content: 'Réponse', isInternal: true }],
    ['PATCH', '/api/v1/support/admin/tickets/ticket-1/assign', {}],
    ['PATCH', '/api/v1/support/admin/tickets/ticket-1/status', { status: 'resolved' }],
  ]);
  assert.ok(h.calls.every(c => c.authorization === 'Bearer test-access'));
});

for (const endpoint of ['getReports', 'listAdminTickets']) {
  for (const status of [401, 403, 500]) test(`${endpoint}: HTTP ${status} is an error, never mock data or a successful empty list`, async t => {
    const h = httpHarness(t); h.respond(() => Response.json({ message: 'Accès indisponible' }, { status }));
    await assert.rejects(h.run(endpoint, { page: 1, limit: 20 }), error => error.status === status);
    assert.equal(h.calls.length, 1);
  });
  test(`${endpoint}: network failure has no data fallback`, async t => {
    const h = httpHarness(t); h.respond(() => { throw new Error('offline'); });
    await assert.rejects(h.run(endpoint), error => error.status === 'FETCH_ERROR');
    assert.equal(h.calls.length, 1);
  });
}

test('mutation failure propagates without a simulated success', async t => {
  const h = httpHarness(t); h.respond(() => Response.json({ message: 'Refusé' }, { status: 403 }));
  await assert.rejects(h.run('addAdminTicketMessage', { ticketId: ticket.id, body: { content: 'Test' } }), e => e.status === 403);
  await assert.rejects(h.run('bulkUpdateReportStatus', { ids: [report.id], status: 'resolved' }), e => e.status === 403);
});

test('successful mutations invalidate list and conversation caches', async t => {
  const h = httpHarness(t);
  h.respond(c => Response.json(c.url.pathname.endsWith('/reports') ? reportPage : c.url.pathname.endsWith('/tickets') ? ticketPage : ticket));
  await h.run('getReports', {}); await h.run('listAdminTickets', {}); await h.run('getAdminTicket', ticket.id);
  await h.run('updateReportStatus', { reportId: report.id, body: { status: 'resolved' } });
  await h.run('addAdminTicketMessage', { ticketId: ticket.id, body: { content: 'Réponse' } });
  assert.equal(h.api.endpoints.getReports.select({})(h.store.getState()).status, 'uninitialized');
  assert.equal(h.api.endpoints.listAdminTickets.select({})(h.store.getState()).status, 'uninitialized');
  assert.equal(h.api.endpoints.getAdminTicket.select(ticket.id)(h.store.getState()).status, 'uninitialized');
});

function pageHarness(kind, { list = {}, detail = {}, url = {}, mutations = {} } = {}) {
  let cursor = 0; const slots = [], queries = [], writes = [], notices = [];
  const hooks = { ...React, useEffect() {}, useMemo: fn => fn(),
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; },
    useRef: initial => { const i = cursor++; return slots[i] ??= { current: initial }; },
  };
  const mutation = name => [args => ({ unwrap: async () => { writes.push({ name, args }); return mutations[name]?.(args) ?? ticket; } }), { isLoading: false }];
  const state = { isFetching: false, isLoading: false, isError: false, refetch() {}, ...list };
  const load = loader({ react: hooks,
    '@/lib/utils/useUrlState': { useUrlState: (key, fallback) => hooks.useState(url[key] ?? fallback) },
    '@/lib/features/profile/profileApi': { useGetCurrentUserProfileQuery: () => ({ data: { user: { id: 'admin' } } }) },
    '@/lib/features/reports/reportsApi': {
      useGetReportsQuery: (args, options) => { queries.push({ args, options }); return state; },
      useUpdateReportStatusMutation: () => mutation('decision'), useBulkUpdateReportStatusMutation: () => mutation('bulk'),
    },
    '@/lib/features/support/supportApi': {
      useListAdminTicketsQuery: (args, options) => { queries.push({ args, options }); return state; },
      useGetAdminTicketQuery: (args, options) => { queries.push({ args, options }); return { refetch() {}, ...detail }; },
      useAssignAdminTicketMutation: () => mutation('assign'), useUpdateAdminTicketStatusMutation: () => mutation('status'), useAddAdminTicketMessageMutation: () => mutation('message'),
    },
    '@/app/components/ui/Feedback': { notify: (...args) => notices.push(args), promptText: async () => 'Note vérifiée', confirmAction: async () => true },
  });
  const Page = load(`app/(admin)/${kind}/page.tsx`).default;
  const render = () => { cursor = 0; return Page(); };
  function flatten(node) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(flatten);
    return [node, ...flatten(node.props?.children), ...flatten(node.props?.list), ...flatten(node.props?.detail)];
  }
  return { queries, writes, notices, state, render: () => flatten(render()), html: () => renderToStaticMarkup(render()) };
}

for (const kind of ['reports', 'support']) {
  const payload = kind === 'reports' ? reportPage : ticketPage;
  test(`${kind}: shows server data and exact total, with live refresh enabled`, () => {
    const h = pageHarness(kind, { list: { currentData: payload } });
    const html = h.html();
    assert.match(html, kind === 'reports' ? /123 signalements/ : /87 tickets/);
    assert.match(html, /API/);
    assert.equal(h.queries[0].args.limit, 20);
    assert.deepEqual(h.queries[0].options, { pollingInterval: 30000, skipPollingIfUnfocused: true, refetchOnFocus: true, refetchOnReconnect: true, refetchOnMountOrArgChange: true });
  });
  test(`${kind}: failed initial load cannot be mistaken for zero records`, () => {
    const h = pageHarness(kind, { list: { isError: true, error: { status: 500, data: { message: 'Serveur indisponible' } } } });
    const html = h.html();
    assert.match(html, /Serveur indisponible/); assert.match(html, /Réessayer/);
    assert.doesNotMatch(html, /0 (tickets?|signalements?)|Aucun (ticket|signalement)/);
  });
  test(`${kind}: an actually empty backend list is shown as empty`, () => {
    const empty = kind === 'reports' ? { ...payload, reports: [], total: 0 } : { data: [], meta: { total: 0, page: 1, limit: 20 } };
    const html = pageHarness(kind, { list: { currentData: empty } }).html();
    assert.match(html, /Aucun (ticket|signalement)/);
  });
  test(`${kind}: changing a filter does not show records cached for the previous filter`, () => {
    const h = pageHarness(kind, { list: { data: payload, currentData: undefined, isFetching: true }, url: { statut: 'resolved' } });
    assert.doesNotMatch(h.html(), /Ticket API|Signalement API/);
    assert.equal(h.queries[0].args.status, 'resolved');
  });
}

test('support displays backend messages and keeps internal notes distinct', () => {
  const h = pageHarness('support', { list: { currentData: ticketPage }, detail: { currentData: { ...ticket, messages: [...ticket.messages, { ...ticket.messages[0], id: 'note', content: 'Interne API', isInternal: true }] } }, url: { ticket: ticket.id } });
  const html = h.html();
  assert.match(html, /Message reçu du backend/); assert.match(html, /Interne API/); assert.match(html, /note interne/);
  assert.equal(h.queries[1].options.pollingInterval, 15000);
});

const settle = () => new Promise(resolve => setImmediate(resolve));
const button = (h, label) => h.render().find(e => e.type === 'button' && JSON.stringify(e.props.children)?.includes(label));
test('support awaits server confirmation, sends once on double click and preserves failed drafts', async () => {
  let reject;
  const h = pageHarness('support', { list: { currentData: ticketPage }, detail: { currentData: ticket }, url: { ticket: ticket.id },
    mutations: { message: () => new Promise((_, fail) => { reject = fail; }) } });
  h.render().find(e => e.type === 'textarea').props.onChange({ target: { value: 'Réponse admin' } });
  const send = button(h, 'Envoyer la réponse').props.onClick;
  send(); send(); await settle();
  assert.equal(h.writes.length, 1); assert.equal(h.notices.length, 0);
  assert.deepEqual(h.writes[0].args, { ticketId: ticket.id, body: { content: 'Réponse admin', isInternal: false } });
  reject({ status: 403, data: { message: 'Action refusée' } }); await settle();
  assert.equal(h.render().find(e => e.type === 'textarea').props.value, 'Réponse admin');
  assert.match(h.html(), /Action refusée/); assert.equal(h.notices.length, 0);
});

test('support refuses writes when the conversation cannot be refreshed', () => {
  const h = pageHarness('support', { list: { currentData: ticketPage }, detail: { currentData: ticket, isError: true }, url: { ticket: ticket.id } });
  h.render().find(e => e.type === 'textarea').props.onChange({ target: { value: 'Test' } });
  const send = button(h, 'Envoyer la réponse');
  assert.equal(send.props.disabled, true); send.props.onClick(); assert.equal(h.writes.length, 0);
});

test('support clears a sent draft only after backend confirmation', async () => {
  const h = pageHarness('support', { list: { currentData: ticketPage }, detail: { currentData: ticket }, url: { ticket: ticket.id } });
  h.render().find(e => e.type === 'textarea').props.onChange({ target: { value: 'Réponse confirmée' } });
  button(h, 'Envoyer la réponse').props.onClick(); await settle();
  assert.equal(h.render().find(e => e.type === 'textarea').props.value, '');
  assert.deepEqual(h.notices, [['Réponse envoyée.', 'success']]);
});

test('a late support reply cannot erase the draft of another ticket', async () => {
  let resolve;
  const other = { ...ticket, id: 'ticket-2' }, detail = { currentData: ticket };
  const h = pageHarness('support', { list: { currentData: { ...ticketPage, data: [ticket, other] } }, detail, url: { ticket: ticket.id },
    mutations: { message: () => new Promise(done => { resolve = done; }) } });
  h.render().find(e => e.type === 'textarea').props.onChange({ target: { value: 'Première réponse' } });
  button(h, 'Envoyer la réponse').props.onClick();
  h.render().find(e => e.key === other.id && e.props?.onSelect).props.onSelect();
  detail.currentData = other;
  h.render().find(e => e.type === 'textarea').props.onChange({ target: { value: 'Brouillon suivant' } });
  h.render(); resolve(ticket); await settle();
  assert.equal(h.render().find(e => e.type === 'textarea').props.value, 'Brouillon suivant');
  assert.equal(h.writes[0].args.ticketId, ticket.id);
});

test('report bulk decisions use one server request and retain only failed selections', async () => {
  const h = pageHarness('reports', { list: { currentData: { ...reportPage, reports: [report, { ...report, id: 'report-2' }] } }, mutations: {
    bulk: async () => ({ results: [{ id: report.id, success: true }, { id: 'report-2', success: false }], total: 2, succeeded: 1, failed: 1 }),
  } });
  h.render().find(e => e.type === 'input' && e.props.type === 'checkbox').props.onChange();
  button(h, 'Marquer résolus').props.onClick(); await settle();
  assert.deepEqual(h.writes, [{ name: 'bulk', args: { ids: [report.id, 'report-2'], status: 'resolved', adminNotes: 'Note vérifiée' } }]);
  assert.deepEqual(h.notices, [['1 signalement mis à jour, 1 en échec : réessayez ces éléments.', 'error']]);
  assert.deepEqual(h.render().filter(e => e.props?.onCheck).map(e => [e.props.checked, e.key]), [[false, report.id], [true, 'report-2']]);
});

test('failed report batch never displays success or clears the selection', async () => {
  const h = pageHarness('reports', { list: { currentData: reportPage }, mutations: { bulk: async () => { throw { status: 500 }; } } });
  h.render().find(e => e.type === 'input' && e.props.type === 'checkbox').props.onChange();
  button(h, 'Marquer résolus').props.onClick(); await settle();
  assert.equal(h.notices[0][1], 'error');
  assert.equal(h.render().find(e => e.props?.onCheck).props.checked, true);
});
