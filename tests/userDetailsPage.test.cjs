const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks) {
  const code = ts.transpileModule(readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => {
    if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}
const nodes = tree => tree == null || typeof tree === 'boolean' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
const text = node => nodes(node.props?.children).filter(child => typeof child === 'string' || typeof child === 'number').join('');

const labels = load('lib/features/users/userLabels.ts', {});
const baseUser = {
  id: 'u1', firstName: 'Awa', lastName: 'Kabila', phone: '+243810000000', email: null,
  role: 'passenger', status: 'active', isPhoneVerified: true, isEmailVerified: false,
  isActive: true, isDriver: false, hasApprovedKyc: false, hasActiveVehicle: false, isQualifiedDriver: false,
  createdAt: '2026-01-10T10:00:00Z', updatedAt: '2026-01-10T10:00:00Z',
};

test('the account journey lists what is done and counts only the decisions waiting for an admin', () => {
  const passenger = labels.accountJourney(baseUser, null);
  assert.deepEqual(passenger.steps.map(step => [step.id, step.state]), [['phone', 'done'], ['identity', 'waiting']]);
  assert.equal(passenger.profile.title, 'Passager');
  assert.equal(passenger.pendingActions, 0);

  const applicant = labels.accountJourney({ ...baseUser, isDriver: true, isPhoneVerified: false }, { status: 'pending' });
  assert.deepEqual(applicant.steps.map(step => [step.id, step.state]), [['phone', 'todo'], ['identity', 'todo'], ['vehicle', 'waiting']]);
  assert.equal(applicant.pendingActions, 2);
  assert.equal(applicant.profile.detail, 'Il manque : identité validée et véhicule actif.');

  const driver = labels.accountJourney({ ...baseUser, role: 'driver', hasApprovedKyc: true, hasActiveVehicle: true, isQualifiedDriver: true }, { status: 'approved' });
  assert.ok(driver.steps.every(step => step.state === 'done'));
  assert.equal(driver.profile.title, 'Conducteur opérationnel');

  const rejected = labels.accountJourney(baseUser, { status: 'rejected' });
  assert.equal(rejected.steps[1].state, 'blocked');
});

test('raw values are translated for non technical admins', () => {
  assert.equal(labels.labelOf(labels.USER_STATUS_LABEL, 'suspended'), 'Compte suspendu');
  assert.equal(labels.labelOf(labels.BOOKING_PAYMENT_LABEL, 'not_required'), 'Sans paiement en ligne');
  assert.equal(labels.labelOf({}, 'some_new_value'), 'some new value');
  assert.equal(labels.statusTone('cancelled'), 'danger');
  assert.equal(labels.statusTone('succeeded'), 'success');
  assert.equal(labels.initials({ firstName: 'awa', lastName: 'kabila' }), 'AK');
  assert.equal(labels.formatRelative('2026-11-22T12:00:00Z', Date.parse('2026-11-25T12:00:00Z')), 'il y a 3 jours');
});

function renderFiche(user, kycDocuments = []) {
  let cursor = 0;
  const slots = [], calls = [], confirms = [], notes = [], url = {};
  const react = { useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; } };
  const mutation = kind => () => [id => ({ unwrap: async () => { calls.push([kind, id]); } }), { isLoading: false }];
  const Page = load('app/(admin)/users/UserDetails.tsx', {
    react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'fragment' },
    'next/link': () => null,
    'lucide-react': new Proxy({}, { get: (_, key) => key === '__esModule' ? false : () => null }),
    '@/lib/features/users/usersApi': {
      useGetUserDetailsQuery: () => ({ currentData: { user, stats: { trips: 0, bookingsAsPassenger: 0, bookingsAsDriver: 0, payments: 0, tripRequests: 0, succeededPaymentsAmount: 0 }, kycDocuments }, isFetching: false }),
      useActivateUserMutation: mutation('activate'),
      useDeactivateUserMutation: mutation('deactivate'),
    },
    '@/lib/features/users/userFinancialApi': { useGetUserFinancialSummaryQuery: () => ({ isLoading: false }) },
    '@/lib/features/admin/types': { DRIVER_CATEGORY_LABEL: {} },
    '@/lib/features/finance/format': { formatTokens: value => `${value} jetons` },
    '@/lib/features/users/userLabels': labels,
    '@/lib/utils/useUrlState': { useUrlState: (key, fallback) => [url[key] ?? fallback, value => { url[key] = value; }] },
    '@/lib/utils/apiErrors': { getApiErrorMessage: (_, fallback) => fallback },
    '@/app/components/ui/Feedback': { confirmAction: async options => { confirms.push(options); return true; }, notify: (message, tone) => notes.push([message, tone]) },
    './UserActivity': { default: () => null, ToneBadge: () => null, isActivityView: value => value === 'trips' },
    './UserFinancialActions': () => null, './UserKycDecision': () => null, './UserPhoneVerification': () => null, './UserReferrals': () => null,
    './UserDriverCard': () => null,
  }).default;
  const render = () => { cursor = 0; return nodes(Page({ userId: user.id })); };
  return { render, calls, confirms, notes, url };
}

test('a deactivated account can be reactivated from its fiche, after a confirmation', async () => {
  for (const status of ['inactive', 'suspended']) {
    const fiche = renderFiche({ ...baseUser, status, isActive: false });
    const tree = fiche.render();
    assert.equal(tree.some(node => node.type === 'button' && text(node) === 'Désactiver le compte'), false);
    await tree.find(node => node.type === 'button' && text(node) === 'Réactiver le compte').props.onClick();
    assert.equal(fiche.confirms.length, 1);
    assert.deepEqual(fiche.calls, [['activate', 'u1']]);
    assert.deepEqual(fiche.notes, [['Compte réactivé.', 'success']]);
  }
});

test('an active account offers deactivation, flagged as dangerous', async () => {
  const fiche = renderFiche(baseUser);
  await fiche.render().find(node => node.type === 'button' && text(node) === 'Désactiver le compte').props.onClick();
  assert.equal(fiche.confirms[0].tone, 'danger');
  assert.deepEqual(fiche.calls, [['deactivate', 'u1']]);
});

test('the verifications tab shows how many decisions wait, and tabs are kept in the URL', () => {
  const fiche = renderFiche({ ...baseUser, isPhoneVerified: false }, [{ id: 'k1', status: 'pending', createdAt: '2026-11-20T10:00:00Z' }]);
  let tree = fiche.render();
  const tab = tree.find(node => node.props?.id === 'user-tab-verifications');
  assert.equal(nodes(tab.props.children).find(node => node.props?.className === 'tabCount').props.children, 2);
  assert.equal(tree.find(node => node.props?.id === 'user-tab-apercu').props['aria-selected'], true);
  tab.props.onClick();
  assert.equal(fiche.url.onglet, 'verifications');
  tree = fiche.render();
  assert.equal(tree.find(node => node.props?.id === 'user-panel-verifications').props.hidden, false);
  assert.equal(tree.find(node => node.props?.id === 'user-panel-apercu').props.hidden, true);
});
