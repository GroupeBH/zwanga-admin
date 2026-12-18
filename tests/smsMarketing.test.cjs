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
const plain = (text) => text.replace(/[\s  ]+/g, ' ');

const text = load('lib/features/smsMarketing/smsText.ts');
const presentation = load('lib/features/smsMarketing/smsPresentation.ts');

/* ------------------------------------------------------- longueur et coût */

test('a plain French message is counted in the GSM alphabet, accents é è à included', () => {
  const sms = text.smsLength('Bonjour, réservez votre trajet à Kinshasa dès maintenant !');
  assert.equal(sms.encoding, 'gsm');
  assert.equal(sms.segments, 1);
  assert.equal(text.smsLength('a'.repeat(160)).segments, 1);
  assert.equal(text.smsLength('a'.repeat(161)).segments, 2, 'beyond 160, every SMS holds 153');
  assert.equal(text.smsLength('a'.repeat(306)).segments, 2);
  assert.equal(text.smsLength('a'.repeat(307)).segments, 3);
  assert.equal(text.smsLength('€').units, 2, 'GSM extension characters count double');
  assert.deepEqual(text.smsLength(''), { encoding: 'gsm', units: 0, segments: 0, perSegment: 160, remaining: 160, unicodeChars: [] });
});

test('one character outside GSM switches the whole message to Unicode', () => {
  const sms = text.smsLength('Prêt pour l’aventure ?');
  assert.equal(sms.encoding, 'unicode');
  assert.deepEqual(sms.unicodeChars, ['ê', '’']);
  assert.equal(text.smsLength('ê' + 'a'.repeat(69)).segments, 1);
  assert.equal(text.smsLength('ê' + 'a'.repeat(70)).segments, 2, 'beyond 70, every SMS holds 67');
  assert.equal(text.smsLength('🚗').units, 2, 'an emoji takes two Unicode units');
});

test('common French typography is replaced by GSM equivalents, é è à are kept', () => {
  const fix = text.gsmReplacement('Prêt ? « Partez » l’été – c’est maintenant…');
  assert.equal(fix.text, 'Pret ? "Partez" l\'été - c\'est maintenant...');
  assert.equal(fix.changed, true);
  assert.deepEqual(fix.remaining, []);
  assert.equal(text.smsLength(fix.text).encoding, 'gsm');
  assert.deepEqual(text.gsmReplacement('Salut 🚗').remaining, ['🚗']);
  assert.equal(text.gsmReplacement('déjà simple').changed, false);
});

test('personal fields are listed, rendered, and the worst case is costed', () => {
  const known = [{ key: 'prenom', label: 'Prénom', example: 'Jean', maxLength: 20 }];
  assert.deepEqual(text.placeholdersIn('Bonjour {prenom} {Prenom} {ville}'), ['prenom', 'ville']);
  assert.deepEqual(text.unknownPlaceholders('Bonjour {prenom} de {ville}', known), ['ville']);
  assert.equal(text.renderSms('Bonjour {prenom} de {ville}', { prenom: 'Jean' }), 'Bonjour Jean de {ville}');
  const message = 'a'.repeat(140) + ' {prenom}';
  assert.equal(text.smsLength(text.renderSms(message, { prenom: 'Jean' })).segments, 1);
  assert.equal(text.worstCaseLength(message, known).segments, 2, 'a 20-letter first name pushes it to two SMS');
  assert.equal(text.withOptOut('Promo !  ', ' STOP: zw.cd/s/AB12'), 'Promo ! STOP: zw.cd/s/AB12');
});

/* ----------------------------------------------------------- présentation */

test('pasted Congolese numbers are normalised and duplicates removed', () => {
  const parsed = presentation.parsePhoneList('0812345678\n+243 81 234 5678\n243970000001, 00243990000002\nabc\n12');
  assert.deepEqual(parsed.valid, ['+243812345678', '+243970000001', '+243990000002']);
  assert.deepEqual(parsed.invalid, ['abc', '12']);
});

test('an audience reads as one sentence', () => {
  const audience = { ...presentation.defaultAudience(), roles: ['driver'], inactiveForDays: 30, proSubscription: 'none', signedUpFrom: '2026-09-01' };
  assert.equal(presentation.describeAudience(audience), 'Conducteurs · téléphone vérifié · sans connexion depuis 30 jours · inscrits depuis le 1 sept. 2026 · sans abonnement Pro');
  assert.equal(presentation.describeAudience(presentation.defaultAudience()), 'Passagers et conducteurs · téléphone vérifié');
  assert.equal(presentation.describeAudience({ ...presentation.defaultAudience(), phones: [] }), 'Liste nominative de 0 numéro');
  assert.equal(presentation.describeAudience({ ...presentation.defaultAudience(), phones: ['+243812345678', '+243970000001'] }), 'Liste nominative de 2 numéros');
});

test('schedules are written in Kinshasa time and checked against the sending window', () => {
  assert.equal(presentation.kinshasaToIso('2026-11-28T09:30'), '2026-11-28T09:30:00+01:00');
  assert.equal(presentation.kinshasaToIso('2026-11-28'), null);
  assert.equal(presentation.isoToKinshasa('2026-11-28T08:30:00Z'), '2026-11-28T09:30');
  const window = { start: '08:00', end: '20:00' };
  assert.equal(presentation.inSendingWindow('2026-11-28T07:30:00Z', window), true, '08:30 in Kinshasa');
  assert.equal(presentation.inSendingWindow('2026-11-28T19:30:00Z', window), false, '20:30 in Kinshasa');
  assert.equal(presentation.inSendingWindow('2026-11-28T06:30:00Z', window), false, '07:30 in Kinshasa');
});

test('campaign rules: only drafts are edited, a test must match the current version', () => {
  assert.equal(presentation.isEditable({ status: 'draft' }), true);
  assert.equal(presentation.isEditable({ status: 'scheduled' }), false);
  assert.equal(presentation.isCancellable({ status: 'paused' }), true);
  assert.equal(presentation.isCancellable({ status: 'completed' }), false);
  assert.equal(presentation.isTestCurrent({ revision: 3, test: { sentAt: 'x', revision: 3 } }), true);
  assert.equal(presentation.isTestCurrent({ revision: 4, test: { sentAt: 'x', revision: 3 } }), false);
  assert.equal(presentation.progress({ recipients: 200, sent: 120, failed: 20, skipped: 10, queued: 50 }), 75);
  assert.equal(presentation.progress(null), 0);
  assert.equal(presentation.failureLabel('INSUFFICIENT_CREDITS'), 'Crédit SMS épuisé');
  assert.equal(presentation.failureLabel('NEW_CODE'), 'Erreur technique (NEW_CODE)');
  assert.equal(plain(presentation.costLabel(1240, 1240)), '1 240 SMS');
});

/* --------------------------------------------------------------- écrans */

const status = {
  enabled: true,
  provider: 'mobishastra',
  configured: true,
  senderId: 'ZWANGA',
  credits: { balance: 50000, checkedAt: '2026-11-27T08:00:00Z' },
  sendingWindow: { start: '08:00', end: '20:00', timezone: 'Africa/Kinshasa' },
  frequencyCapDays: 3,
  maxRecipientsPerCampaign: 50000,
  optOut: { suffixExample: ' STOP: zw.cd/s/AB12', suffixLength: 19 },
  placeholders: [{ key: 'prenom', label: 'Prénom', example: 'Jean', maxLength: 20 }],
  permissions: ['sms.read', 'sms.write', 'sms.send', 'sms.optouts.manage'],
  testPhone: '+243 81••••567',
};
const hooks = new Proxy({}, {
  get: (_, name) => {
    if (name === 'SMS_PERMISSIONS') return { read: 'sms.read', write: 'sms.write', send: 'sms.send', optOuts: 'sms.optouts.manage' };
    if (String(name).endsWith('Mutation')) return () => [() => ({ unwrap: async () => ({}) }), { isLoading: false, reset() {} }];
    if (String(name).endsWith('Query')) return () => ({ currentData: undefined, isLoading: true, refetch() {} });
    return undefined;
  },
});
const apiMocks = {
  '@/lib/features/profile/profileApi': { useGetCurrentUserProfileQuery: () => ({data:{user:{role:'admin'}}}) },
  '@/lib/features/marketing/marketingApi': hooks, '@/lib/features/smsMarketing/smsMarketingApi': hooks, '@/app/components/ui/Feedback': { notify() {}, confirmAction: async () => true, promptText: async () => null } };

test('the composer counts SMS with the opt-out mention and previews the real message', () => {
  const { MessageComposer } = load('app/(admin)/sms-marketing/MessageComposer.tsx', apiMocks);
  const html = plain(renderToStaticMarkup(React.createElement(MessageComposer, { value: 'Bonjour {prenom}, -20 % ce week-end !', onChange() {}, status })));
  assert.ok(html.includes('1 SMS par personne'));
  assert.ok(html.includes('Bonjour Jean, -20 % ce week-end ! STOP: zw.cd/s/AB12'), 'preview uses the example name and the opt-out suffix');
  assert.ok(html.includes('+ Prénom'));
  assert.ok(!html.includes('Unicode'));
  const unicode = plain(renderToStaticMarkup(React.createElement(MessageComposer, { value: 'Prêt ? {ville}', onChange() {}, status })));
  assert.match(unicode, /obligent à envoyer en Unicode/);
  assert.match(unicode, /Remplacer par des caractères simples/);
  assert.match(unicode, /\{ville\} n’est pas un champ connu/);
});

test('sending stays blocked until the draft is saved, tested and the audience known', () => {
  const { launchBlockers } = load('app/(admin)/sms-marketing/CampaignEditor.tsx', apiMocks);
  const draft = { name: 'Promo', message: 'Bonjour {prenom}', audience: presentation.defaultAudience() };
  const campaign = { id: 'c1', revision: 2, status: 'draft', test: { sentAt: '2026-11-27T09:00:00Z', revision: 2 } };
  const estimate = { recipients: 1200, segments: 1200, credits: 1200 };
  assert.deepEqual(launchBlockers({ status, campaign, dirty: false, estimate, draft }), []);
  assert.ok(launchBlockers({ status, campaign: { ...campaign, test: { sentAt: 'x', revision: 1 } }, dirty: false, estimate, draft }).some((item) => /test/.test(item)));
  assert.ok(launchBlockers({ status, campaign, dirty: true, estimate, draft }).includes('Enregistrez vos modifications.'));
  assert.ok(launchBlockers({ status, campaign, dirty: false, estimate: { ...estimate, recipients: 0 }, draft }).includes('Aucun destinataire avec ces critères.'));
  assert.ok(launchBlockers({ status: { ...status, permissions: ['sms.read', 'sms.write'] }, campaign, dirty: false, estimate, draft }).some((item) => /droit/.test(item)));
  assert.ok(launchBlockers({ status: { ...status, configured: false }, campaign, dirty: false, estimate, draft }).some((item) => /Mobishastra/.test(item)));
  assert.ok(launchBlockers({ status, campaign, dirty: false, estimate, draft: { ...draft, message: 'a'.repeat(700) } }).some((item) => /Raccourcissez/.test(item)));
  const long = { ...draft, message: 'a'.repeat(150) };
  assert.deepEqual(launchBlockers({ status, campaign, dirty: false, estimate, draft: long }), [], 'two SMS are fine by default');
  assert.ok(launchBlockers({ status: { ...status, maxSegments: 1 }, campaign, dirty: false, estimate, draft: long }).includes('Raccourcissez le message (1 SMS au plus).'), 'the server limit wins');
});

test('the service page explains the rules applied by the server and the user rights', () => {
  const { SmsService } = load('app/(admin)/sms-marketing/SmsService.tsx', apiMocks);
  const html = plain(renderToStaticMarkup(React.createElement(SmsService, { status: { ...status, permissions: ['sms.read'] } })));
  for (const value of ['Opérationnel', 'ZWANGA', '50 000', 'De 08:00 à 20:00', 'tous les 3 jours', '✓ Consulter les campagnes', '— Envoyer des campagnes', 'partent même aux personnes désinscrites'])
    assert.ok(html.includes(value), value);
});

test('the API follows the contract: campaigns, test, launch with the expected count, opt-outs', () => {
  let endpoints;
  load('lib/features/smsMarketing/smsMarketingApi.ts', {
    '../api/baseApi': { baseApi: { injectEndpoints: (options) => { endpoints = options.endpoints({ query: (x) => x, mutation: (x) => x }); return {}; } } },
  });
  assert.equal(endpoints.getSmsStatus.query(), '/admin/sms-marketing/status');
  assert.deepEqual(endpoints.estimateSmsAudience.query({ audience: {}, message: 'x' }).url, '/admin/sms-marketing/audience/estimate');
  const launch = endpoints.launchSmsCampaign.query({ id: 'c/1', revision: 2, requestId: 'r', scheduledAt: null, expectedRecipients: 10 });
  assert.equal(launch.url, '/admin/sms-marketing/campaigns/c%2F1/launch');
  assert.equal(launch.method, 'POST');
  assert.deepEqual(launch.body, { revision: 2, requestId: 'r', scheduledAt: null, expectedRecipients: 10 });
  assert.equal(endpoints.testSmsCampaign.query({ id: 'c1', revision: 2, requestId: 'r' }).url, '/admin/sms-marketing/campaigns/c1/test');
  assert.equal(endpoints.resumeSmsCampaign.query({ id: 'c1', revision: 2 }).url, '/admin/sms-marketing/campaigns/c1/resume');
  const remove = endpoints.removeSmsOptOut.query({ id: 'o1', reason: 'Demande' });
  assert.equal(remove.method, 'DELETE');
  assert.deepEqual(remove.body, { reason: 'Demande' });
});

test('the growth menu leads to the SMS page and the API cache tag exists', () => {
  const nav = fs.readFileSync(path.join(root, 'app/components/admin/navigation.ts'), 'utf8');
  assert.match(nav, /label: "SMS marketing", href: "\/sms-marketing"/);
  assert.match(fs.readFileSync(path.join(root, 'lib/features/api/baseApi.ts'), 'utf8'), /"SmsMarketing"/);
  assert.ok(fs.existsSync(path.join(root, 'app/(admin)/sms-marketing/page.tsx')));
});

/* -------------------------------------------------- régressions BullMQ/UI */

test('draft equality ignores JSONB key order, but never hides a content change', () => {
  const draft = { name: 'Promo', message: 'Bonjour', audience: presentation.defaultAudience() };
  const reordered = { audience: Object.fromEntries(Object.entries(draft.audience).reverse()), message: 'Bonjour', name: 'Promo' };
  assert.notEqual(JSON.stringify(draft), JSON.stringify(reordered));
  assert.equal(presentation.sameSmsDraft(draft, reordered), true);
  for (const change of [{ name: 'Autre' }, { message: 'Autre' },
    ...Object.entries({ roles: ['driver'], phoneVerifiedOnly: false, activeWithinDays: 7, inactiveForDays: 30,
      signedUpFrom: '2026-11-01', signedUpTo: '2026-11-27', trips: 'none', proSubscription: 'active', kyc: 'approved', phones: [] })
      .map(([key, value]) => ({ audience: { ...draft.audience, [key]: value } }))]) {
    assert.equal(presentation.sameSmsDraft(draft, { ...draft, ...change }), false, JSON.stringify(change));
  }
  assert.deepEqual(draft.audience, presentation.defaultAudience(), 'comparison does not mutate the draft');
});

// Deterministic component/hook lifecycle; real components, no network or providers.
// The real browser/HTTP/Redis path lives in the backend jobs.e2e suite.
function componentHooks() {
  const slots = [];
  let cursor = 0, effects = [];
  const changed = (a, b) => !a || !b || a.length !== b.length || b.some((v, i) => !Object.is(v, a[i]));
  const react = {
    ...React,
    useState(initial) {
      const i = cursor++;
      slots[i] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, next => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }];
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useEffect(effect, deps) {
      const i = cursor++;
      if (changed(slots[i]?.deps, deps)) effects.push(() => {
        slots[i]?.cleanup?.(); slots[i] = { deps, cleanup: effect() };
      });
    },
  };
  return {
    react,
    render(component) { cursor = 0; effects = []; const tree = component(); effects.forEach(run => run()); return tree; },
    close() { slots.forEach(slot => slot?.cleanup?.()); },
  };
}
const nodes = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
const nodeText = node => typeof node === 'string' || typeof node === 'number' ? String(node) : !node || typeof node !== 'object' ? '' : Array.isArray(node) ? node.map(nodeText).join('') : nodeText(node.props?.children);
const flush = () => new Promise(resolve => setImmediate(resolve));

function editorHarness(t, existing, send) {
  const lifecycle = componentHooks(); t.after(() => lifecycle.close());
  let campaign = existing, id = existing?.id ?? null;
  const mutation = body => ({ unwrap: async () => { campaign = await send(body); return campaign; } });
  const api = { ...hooks, SMS_PERMISSIONS: hooks.SMS_PERMISSIONS,
    useGetSmsCampaignQuery: () => ({ currentData: campaign, isLoading: false }),
    useCreateSmsCampaignMutation: () => [mutation, { isLoading: false }],
    useUpdateSmsCampaignMutation: () => [mutation, { isLoading: false }],
    useTestSmsCampaignMutation: hooks.useTestSmsCampaignMutation, useLaunchSmsCampaignMutation: hooks.useLaunchSmsCampaignMutation,
  };
  const { CampaignEditor } = load('app/(admin)/sms-marketing/CampaignEditor.tsx', {
    ...apiMocks, react: lifecycle.react, '@/lib/features/smsMarketing/smsMarketingApi': api,
  });
  const render = () => lifecycle.render(() => CampaignEditor({ id, status, onSaved: value => { id = value; }, onLaunched() {}, onBack() {} }));
  const name = () => nodes(render()).find(n => n.type === 'input' && n.props.placeholder === 'Promo week-end novembre');
  const save = () => nodes(render()).find(n => n.type === 'button' && nodeText(n).includes('Enregistrer le brouillon'));
  render(); render();
  return { render, name, save, setCampaign(value) { campaign = value; } };
}
const savedCampaign = (body, revision = 1) => ({ ...body, id: 'c1', status: 'draft', revision, test: null,
  name: body.name.trim(), audience: Object.fromEntries(Object.entries(body.audience).reverse()) });
for (const updating of [false, true]) {
  test(`${updating ? 'update' : 'create'} adopts the saved canonical draft without a phantom dirty state`, async t => {
    const existing = updating ? savedCampaign({ name: 'Avant', message: 'Bonjour', audience: presentation.defaultAudience() }) : undefined;
    const h = editorHarness(t, existing, async body => savedCampaign(body, updating ? 2 : 1));
    h.name().props.onChange({ target: { value: '  Promo  ' } });
    assert.equal(h.save().props.disabled, false);
    h.save().props.onClick(); await flush();
    assert.equal(h.name().props.value, 'Promo', 'server trims the campaign name');
    assert.equal(h.save().props.disabled, true);
    assert.ok(!nodeText(h.render()).includes('Enregistrez vos modifications.'));
  });
  test(`${updating ? 'update' : 'create'} response does not overwrite newer typing`, async t => {
    let finish, request;
    const existing = updating ? savedCampaign({ name: 'Avant', message: 'Bonjour', audience: presentation.defaultAudience() }) : undefined;
    const h = editorHarness(t, existing, body => { request = body; return new Promise(resolve => { finish = resolve; }); });
    h.name().props.onChange({ target: { value: 'Envoyé' } });
    h.save().props.onClick();
    h.name().props.onChange({ target: { value: 'Nouvelle saisie' } });
    finish(savedCampaign(request, updating ? 2 : 1)); await flush();
    assert.equal(h.name().props.value, 'Nouvelle saisie');
    assert.equal(h.save().props.disabled, false);
    h.setCampaign({ ...savedCampaign(request), stats: { sent: 0 } });
    assert.equal(h.name().props.value, 'Nouvelle saisie', 'background refetch also preserves the local edit');
  });
}

test('phone list hydrates asynchronously without erasing partial input or reformatting each keystroke', t => {
  const lifecycle = componentHooks(); t.after(() => lifecycle.close());
  let audience = presentation.defaultAudience();
  const { AudienceBuilder } = load('app/(admin)/sms-marketing/AudienceBuilder.tsx', { ...apiMocks, react: lifecycle.react });
  const render = () => lifecycle.render(() => AudienceBuilder({ audience, onChange: value => { audience = value; },
    message: 'Bonjour', frequencyCapDays: 3, maxRecipients: 100, onEstimate() {} }));
  const field = () => nodes(render()).find(n => n.props.id === 'sms-phones' && n.type === 'textarea');
  const choose = label => nodes(render()).find(n => n.type === 'button' && nodeText(n) === label).props.onClick();
  render();
  audience = { ...audience, phones: ['+243900000006'] };
  render();
  assert.equal(field().props.value, '+243900000006');
  assert.match(nodeText(render()), /1 numéro reconnu/);
  const raw = '0900000006\n+24';
  field().props.onChange({ target: { value: raw } }); render();
  assert.equal(field().props.value, raw);
  audience = { ...audience, phones: [...audience.phones] }; render();
  assert.equal(field().props.value, raw, 'equivalent parent props do not erase incomplete digits');
  choose('Selon des critères'); render(); choose('Liste de numéros'); render();
  assert.equal(field().props.value, raw, 'mode toggles retain the editable list');
  audience = { ...audience, phones: ['+243900000007', '+243900000008'] }; render();
  assert.equal(field().props.value, '+243900000007\n+243900000008');
  audience = { ...audience, phones: [] }; render();
  assert.equal(field().props.value, '', 'an externally emptied list is reflected');
});

const managerProfile = {
  useGetCurrentUserProfileQuery: () => ({ data: { user: { role: 'marketing_manager' } } }),
};

test('manager uses verified accounts only and ignores a stale SMS estimate after a segment change', async t => {
  const lifecycle = componentHooks();
  t.after(() => lifecycle.close());
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = [];
  const reports = [];
  const { AudienceBuilder } = load('app/(admin)/sms-marketing/AudienceBuilder.tsx', {
    ...apiMocks, react: lifecycle.react,
    '@/lib/features/profile/profileApi': managerProfile,
    '@/lib/features/smsMarketing/smsMarketingApi': {
      useEstimateSmsAudienceMutation: () => [
        () => ({ unwrap: () => new Promise(resolve => pending.push(resolve)) }),
        { reset() {}, isLoading: false },
      ],
    },
  });
  const render = segment => lifecycle.render(() => AudienceBuilder({
    audience: { ...presentation.defaultAudience(), segment }, onChange() {}, message: 'Bonjour',
    frequencyCapDays: 3, maxRecipients: 100, onEstimate: value => reports.push(value),
  }));
  const first = render('one_booking');
  assert.doesNotMatch(nodeText(first), /Liste de numéros/);
  const verified = nodes(first).find(n => n.type === 'input' && n.props.type === 'checkbox');
  assert.ok(verified.props.checked && verified.props.disabled);
  t.mock.timers.tick(1000);
  render('inactive_drivers');
  t.mock.timers.tick(1000);
  assert.equal(pending.length, 2);
  pending[1]({ recipients: 12 });
  await flush();
  pending[0]({ recipients: 800 });
  await flush();
  assert.deepEqual(reports.filter(Boolean), [{ recipients: 12 }]);
});

test('manager never loads or refreshes recipient pages, including after campaign completion', t => {
  const lifecycle = componentHooks();
  t.after(() => lifecycle.close());
  const campaign = { ...savedCampaign({ name: 'Test', message: 'Bonjour', audience: presentation.defaultAudience() }),
    status: 'sending', stats: null, failures: [] };
  const calls = [];
  const api = {
    SMS_PERMISSIONS: hooks.SMS_PERMISSIONS,
    useGetSmsCampaignQuery: () => ({ currentData: campaign }),
    useGetSmsRecipientsQuery: (_args, config) => {
      calls.push(config.skip);
      return { refetch: () => assert.fail('unexpected recipient refresh') };
    },
    useCancelSmsCampaignMutation: hooks.useCancelSmsCampaignMutation,
    useResumeSmsCampaignMutation: hooks.useResumeSmsCampaignMutation,
    useDuplicateSmsCampaignMutation: hooks.useDuplicateSmsCampaignMutation,
  };
  const { CampaignDetail } = load('app/(admin)/sms-marketing/CampaignDetail.tsx', {
    ...apiMocks, react: lifecycle.react, '@/lib/features/profile/profileApi': managerProfile,
    '@/lib/features/smsMarketing/smsMarketingApi': api,
  });
  const render = () => lifecycle.render(() => CampaignDetail({ id: campaign.id, status, onBack() {}, onOpen() {} }));
  render();
  campaign.status = 'completed';
  render();
  assert.deepEqual(calls, [true, true]);
});

for (const terminal of ['completed', 'cancelled', 'failed']) {
  test(`recipient list refreshes once after ${terminal}, including an older in-flight request`, t => {
    const lifecycle = componentHooks(); t.after(() => lifecycle.close());
    let campaign = { ...savedCampaign({ name: 'Test', message: 'Bonjour', audience: presentation.defaultAudience() }), status: 'sending', stats: null, failures: [] };
    let fetching = false, refreshes = 0, options;
    const refetch = () => { refreshes++; return Promise.resolve({}); };
    const api = { ...hooks, SMS_PERMISSIONS: hooks.SMS_PERMISSIONS,
      useGetSmsCampaignQuery: () => ({ currentData: campaign }),
      useGetSmsRecipientsQuery: (_args, config) => { options = config; return { isFetching: fetching, isUninitialized: false, refetch }; },
      useCancelSmsCampaignMutation: hooks.useCancelSmsCampaignMutation, useResumeSmsCampaignMutation: hooks.useResumeSmsCampaignMutation,
      useDuplicateSmsCampaignMutation: hooks.useDuplicateSmsCampaignMutation,
    };
    const { CampaignDetail } = load('app/(admin)/sms-marketing/CampaignDetail.tsx', {
      ...apiMocks, react: lifecycle.react, '@/lib/features/smsMarketing/smsMarketingApi': api,
    });
    const render = () => lifecycle.render(() => CampaignDetail({ id: campaign.id, status, onBack() {}, onOpen() {} }));
    render(); assert.equal(refreshes, 0); assert.equal(options.pollingInterval, 15000);
    fetching = true; campaign = { ...campaign, status: terminal }; render();
    assert.equal(refreshes, 0, 'wait for the request begun before completion');
    fetching = false; render(); assert.equal(refreshes, 1); assert.equal(options.pollingInterval, 0);
    assert.equal(options.refetchOnMountOrArgChange, true, 'cached pages are refreshed on revisit');
    fetching = true; render(); fetching = false; render(); render();
    assert.equal(refreshes, 1, 'no loop when the final refresh resolves');
    campaign = { ...campaign, id: 'c2' }; render();
    assert.equal(refreshes, 2, 'a different campaign is refreshed independently');
  });
}
