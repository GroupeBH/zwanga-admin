const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const dir = path.join(__dirname, '../app/(admin)/terrain-agents');
const user = { id: 'user-1', firstName: 'Alice', lastName: 'Ilunga', phone: '+243812345678', role: 'passenger', status: 'active', isActive: true };
const flatten = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(flatten) : [node, ...flatten(node.props?.children)];
const text = node => typeof node === 'string' || typeof node === 'number' ? String(node) : !node || typeof node !== 'object' ? '' : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const compile = file => ts.transpileModule(fs.readFileSync(path.join(dir, file), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const load = (file, resolve) => { const exports = {}; new Function('exports', 'require', compile(file))(exports, resolve); return exports; };
const utils = load('utils.ts', require);

// Local React hook/HTTP harness: no backend, account, SMS or browser storage.
function harness(send = async () => ({ name: 'Alice Ilunga' }), memberIds = [], extra = {}) {
  const slots = [], calls = [], notices = [];
  let cursor = 0, lastQuery, results = { users: [user], total: 1 }, fetching = false, queryError;
  const form = load('FieldAgentForm.tsx', name => {
    if (name === 'react') return {
      useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
      useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    };
    if (name === './utils') return utils;
    if (name.endsWith('/usersApi')) return { useGetUsersQuery: (args, options) => { lastQuery = { args, options }; return { currentData: results, isFetching: fetching, error: queryError }; } };
    if (name.endsWith('/fieldAgentsApi')) return { useCreateFieldAgentMutation: () => [body => ({ unwrap: async () => { calls.push(body); return send(body); } }), { isLoading: false }] };
    if (name.endsWith('/apiErrors')) return { getApiErrorMessage: (_error, fallback) => fallback };
    if (name.endsWith('/Skeleton')) return { Skeleton: () => null };
    if (name === 'lucide-react') return new Proxy({}, { get: () => () => null });
    if (name.endsWith('.css')) return { default: new Proxy({}, { get: (_, key) => key }) };
    return require(name);
  });
  const render = () => { cursor = 0; return flatten(form.default({ organizationId: 'team-1', memberIds, onFeedback: notice => notices.push(notice), ...extra })); };
  const control = title => {
    const label = render().find(node => node.type === 'label' && node.props.children[0] === title);
    assert.ok(label, `Missing field ${title}`);
    return flatten(label).find(node => ['input', 'select'].includes(node.type));
  };
  const button = title => {
    const result = render().find(node => node.type === 'button' && (node.props['aria-label'] === title || text(node).includes(title)));
    assert.ok(result, `Missing button ${title}`); return result;
  };
  const searchInput = () => render().find(node => node.type === 'input' && node.props.type === 'search');
  const radio = (name, value) => render().find(node => node.type === 'input' && node.props.type === 'radio' && node.props.name === name && node.props.value === value);
  const choose = (name, value) => { const input = radio(name, value); assert.ok(input, `Missing choice ${name}=${value}`); input.props.onChange({ target: { value } }); };
  const change = (title, value) => control(title).props.onChange({ target: { value } });
  const type = value => searchInput().props.onChange({ target: { value } });
  render();
  return {
    render, calls, notices, control, button, radio, choose, change, type,
    query: () => { render(); return lastQuery; },
    results: value => { results = value; },
    fetching: value => { fetching = value; },
    error: value => { queryError = value; },
    search: value => { type(value); button('Rechercher').props.onClick(); render(); },
    submit: () => render().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }),
  };
}

test('searches the server only on demand and sends only the selected user', async () => {
  const h = harness();
  assert.equal(h.query().options.skip, true);
  h.search(' Alice ');
  assert.deepEqual(h.query(), { args: { page: 1, limit: 10, search: 'Alice' }, options: { skip: false } });
  h.choose('userId', user.id);
  h.choose('role', 'FIELD_SUPERVISOR');
  await h.submit();
  assert.deepEqual(h.calls, [{ organizationId: 'team-1', accountMode: 'existing', userId: user.id, role: 'FIELD_SUPERVISOR' }]);
  assert.match(h.notices.at(-1).text, /PIN restent inchangés/);
});

test('"create a new account" is prefilled from the phone that was searched', async () => {
  const h = harness();
  h.search('+243 812 345 678');
  h.button('Créer un nouveau compte').props.onClick();
  assert.equal(h.query().options.skip, true);
  assert.equal(h.control('Téléphone').props.value, '+243812345678');
  assert.equal(h.control('PIN initial').props.required, true);
  assert.equal(h.control('PIN initial').props.type, 'password');
  for (const [label, value] of [['Prénom', ' Alice '], ['Nom', ' Ilunga '], ['PIN initial', '12a34']]) h.change(label, value);
  await h.submit();
  assert.deepEqual(h.calls, [{ organizationId: 'team-1', accountMode: 'new', role: 'FIELD_AGENT', firstName: 'Alice', lastName: 'Ilunga', phone: user.phone, initialPin: '1234' }]);
});

test('a searched name prefills first and last name', () => {
  const h = harness();
  h.type('Alice Mwamba Ilunga');
  h.button('Créer un nouveau compte').props.onClick();
  assert.equal(h.control('Prénom').props.value, 'Alice');
  assert.equal(h.control('Nom').props.value, 'Mwamba Ilunga');
  assert.equal(h.control('Téléphone').props.value, '');
});

test('going back to search clears the PIN and never forwards it for an existing user', async () => {
  const h = harness();
  h.button('Créer un nouveau compte').props.onClick(); h.change('PIN initial', '1234');
  h.button('Retour à la recherche').props.onClick();
  assert.equal(h.render().some(node => node.type === 'input' && node.props.type === 'password'), false);
  h.search('Alice'); h.choose('userId', user.id); await h.submit();
  assert.equal('initialPin' in h.calls[0], false);
  h.button('Créer un nouveau compte').props.onClick();
  assert.equal(h.control('PIN initial').props.value, '');
});

test('typing another search or changing pages clears a stale selection', async () => {
  const h = harness(); h.results({ users: [user], total: 21 });
  h.search('Alice'); h.choose('userId', user.id);
  h.button('Résultats suivants').props.onClick();
  assert.equal(h.query().args.page, 2);
  assert.equal(h.radio('userId', user.id).props.checked, false);
  await h.submit(); assert.equal(h.calls.length, 0);
  h.choose('userId', user.id); h.type('Another');
  await h.submit(); assert.equal(h.calls.length, 0);
  assert.equal(h.query().options.skip, true);
  h.button('Rechercher').props.onClick(); assert.equal(h.query().args.page, 1);
});

test('loading and failed searches cannot submit a stale user', async () => {
  const h = harness(); h.search('Alice'); h.choose('userId', user.id);
  h.fetching(true); await h.submit(); assert.equal(h.calls.length, 0);
  h.fetching(false); h.error({ status: 500 }); await h.submit(); assert.equal(h.calls.length, 0);
  assert.ok(h.render().some(node => node.props?.role === 'alert'));
});

test('ineligible accounts and current members cannot be selected or submitted', async () => {
  for (const [override, members] of [
    [{ isActive: false }, []], [{ status: 'suspended' }, []], [{ status: 'inactive' }, []],
    [{ role: 'admin' }, []], [{ role: 'super_admin' }, []], [{ role: 'marketer' }, []], [{ phone: null }, []], [{}, [user.id]],
  ]) {
    const h = harness(undefined, members); h.results({ users: [{ ...user, ...override }], total: 1 }); h.search('Alice');
    assert.equal(h.radio('userId', user.id).props.disabled, true);
    h.choose('userId', user.id); await h.submit(); assert.equal(h.calls.length, 0);
  }
});

test('empty results say so and keep account creation one click away', () => {
  const h = harness(); h.results({ users: [], total: 0 }); h.search('Missing');
  assert.ok(h.render().some(node => node.props?.role === 'status' && /Personne ne correspond/.test(text(node))));
  assert.equal(h.radio('userId', user.id), undefined);
  assert.ok(h.button('Créer un nouveau compte'));
});

test('double submit triggers only one request while assignment is pending', async () => {
  let resolve;
  const h = harness(() => new Promise(done => { resolve = done; }));
  h.search('Alice'); h.choose('userId', user.id);
  const pending = h.submit(); await h.submit();
  assert.equal(h.calls.length, 1); resolve({ name: 'Alice Ilunga' }); await pending;
});

test('API failures stay in the form and preserve the selection for retry', async () => {
  const h = harness(async () => { throw new Error('synthetic conflict'); });
  h.search('Alice'); h.choose('userId', user.id); await h.submit();
  assert.equal(h.notices.length, 0);
  assert.ok(h.render().some(node => node.props?.role === 'alert'));
  assert.equal(h.radio('userId', user.id).props.checked, true);
});

test('objective parsing accepts only whole numbers from 1 to 100 000', () => {
  assert.equal(utils.parseGoal('30'), 30);
  for (const value of ['', ' ', '0', '-3', '2.5', '100001', 'abc']) assert.equal(utils.parseGoal(value), null);
  assert.equal(utils.shiftMonth('2026-01', -1), '2025-12');
  assert.equal(utils.shiftMonth('2026-12', 1), '2027-01');
});

test('company variant sends manager roles through its own handler, never to the field team', async () => {
  const sent = [];
  const roles = [{ value: 'ORG_ADMIN', label: 'Responsable', help: '' }, { value: 'ORG_MANAGER', label: 'Gestionnaire', help: '' }];
  const copy = {
    roleLegend: "Rôle dans l'entreprise", addLabel: "Rattacher à l'entreprise", alreadyMember: 'Déjà rattaché', errorFallback: 'Rattachement impossible.',
    addedExisting: (name, role) => `${name} : ${role}`, addedNew: (name, role) => `${name} : nouveau ${role}`,
  };
  const onCreate = async payload => { sent.push(payload); return { name: 'Alice Ilunga' }; };
  const h = harness(undefined, [], { roles, copy, onCreate });
  assert.equal(h.radio('role', 'ORG_ADMIN').props.checked, true);
  h.search('Alice'); h.choose('userId', user.id); h.choose('role', 'ORG_MANAGER');
  await h.submit();
  assert.deepEqual(sent, [{ role: 'ORG_MANAGER', accountMode: 'existing', userId: user.id }]);
  assert.equal(h.calls.length, 0);
  assert.equal(h.notices.at(-1).text, 'Alice Ilunga : Gestionnaire');

  const member = harness(undefined, [user.id], { roles, copy, onCreate });
  member.search('Alice');
  assert.ok(member.render().some(node => node.type === 'span' && text(node) === 'Déjà rattaché'));
});
