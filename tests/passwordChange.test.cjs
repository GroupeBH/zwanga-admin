const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, mocks = {}, browser) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', 'window', code)(name => {
    if (name === 'react/jsx-runtime') return require(name);
    if (name.endsWith('.css')) return { default: {} };
    assert.ok(Object.hasOwn(mocks, name), 'Unexpected dependency: ' + name);
    return mocks[name];
  }, exports, browser);
  return exports;
}

function fixture({ locked = true, role = 'marketing_manager', storageBlocked = false } = {}) {
  const slots = [], calls = [], steps = [], storage = new Map();
  const browser = {
    location: { replace: url => steps.push(url) },
    get sessionStorage() {
      if (storageBlocked) throw new Error('Storage blocked');
      return { setItem: (k, v) => storage.set(k, v), getItem: k => storage.get(k), removeItem: k => storage.delete(k) };
    },
  };
  const change = load('lib/features/auth/passwordChange.ts', {
    '@/lib/utils/cookies': { clearAuthTokens: () => steps.push('clear') },
  }, browser);
  let cursor = 0, failure;
  const panel = load('app/(admin)/settings/AccountPanel.tsx', {
    react: {
      useMemo: fn => fn(),
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = initial;
        return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
      },
    },
    'lucide-react': require('lucide-react'),
    '@/lib/features/admin/insights': {},
    '@/lib/features/auth/adminRoles': load('lib/features/auth/adminRoles.ts'),
    '@/lib/features/auth/passwordChange': change,
    '@/lib/features/auth/authApi': { useChangeAdminPasswordMutation: () => [
      body => ({ unwrap: async () => {
        calls.push(body);
        if (failure) throw failure;
        return { passwordChangeRequired: false };
      } }), { isLoading: false },
    ] },
    '@/lib/features/notifications/notificationsApi': { useGetNotificationsQuery: () => ({}) },
    '@/lib/features/subscriptions/subscriptionsApi': { useGetSubscriptionPlansQuery: () => ({}) },
    '@/lib/utils/apiErrors': load('lib/utils/apiErrors.ts'),
    './PasswordInput': { default: 'password-input' },
    './settingsModel': load('app/(admin)/settings/settingsModel.ts', { 'lucide-react': require('lucide-react') }),
  }).default;
  function nodes(node) {
    if (Array.isArray(node)) return node.flatMap(nodes);
    return node?.props ? [node, ...nodes(node.props.children)] : [];
  }
  const render = () => {
    cursor = 0;
    return nodes(panel({ user: { role, passwordChangeRequired: locked } }));
  };
  const field = name => render().find(n => n.props.name === name).props;
  const fill = (currentPassword, newPassword, confirmPassword = newPassword) => {
    for (const [name, value] of Object.entries({ currentPassword, newPassword, confirmPassword })) {
      field(name).onChange({ target: { value } });
    }
  };
  return { calls, steps, storage, change, field, fill, render,
    fail: value => { failure = value; },
    submit: () => render().find(n => n.type === 'form').props.onSubmit({ preventDefault() {} }),
  };
}

test('temporary password reuse, including edge spaces, is explained before any request', async () => {
  const f = fixture();
  f.fill('temporary-1', ' temporary-1 ');
  assert.ok(f.render().some(n => n.props.role === 'alert' && n.props.id === 'password-reused'));
  assert.equal(f.render().find(n => n.props.type === 'submit').props.disabled, true);
  await f.submit();
  f.fill('temporary-1', 'personal-2', 'different');
  await f.submit();
  f.fill('temporary-1', 'short');
  await f.submit();
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.steps, []);
});

test('password comparison uses the same UTF-8 prefix as bcrypt', () => {
  const { sameAdminPassword } = fixture().change;
  assert.equal(sameAdminPassword('é'.repeat(36) + 'a', 'é'.repeat(36) + 'b'), true);
  assert.equal(sameAdminPassword('é'.repeat(35) + 'a', 'é'.repeat(35) + 'b'), false);
});

test('failed verification preserves input and session, success clears tokens and shows one notice', async () => {
  const f = fixture();
  f.fill('wrong-entry', 'personal-2');
  f.fail({ status: 401, data: { message: 'Mot de passe actuel invalide' } });
  await f.submit();
  assert.ok(f.render().some(n => n.props.role === 'alert' && n.props.children.includes('Mot de passe actuel invalide')));
  assert.equal(f.field('newPassword').value, 'personal-2');
  assert.deepEqual(f.steps, []);
  f.fail(null);
  f.field('currentPassword').onChange({ target: { value: ' temporary-1 ' } });
  await f.submit();
  assert.deepEqual(f.calls.at(-1), { currentPassword: 'temporary-1', newPassword: 'personal-2' });
  assert.deepEqual(f.steps, ['clear', '/login']);
  assert.equal(f.field('newPassword').value, '');
  assert.deepEqual([...f.storage.values()], ['1']);
  assert.equal(f.change.consumePasswordChangeNotice(), true);
  assert.equal(f.change.consumePasswordChangeNotice(), false);
});

test('ordinary changes still allow a legacy PIN and end the session even if storage is blocked', async () => {
  const f = fixture({ locked: false, role: 'super_admin', storageBlocked: true });
  f.fill('1234', 'a-new-password');
  await f.submit();
  assert.deepEqual(f.steps, ['clear', '/login']);
  assert.equal(f.change.consumePasswordChangeNotice(), false);
});
