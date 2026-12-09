const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const dir = path.join(__dirname, '../app/(admin)/terrain-agents');
const compile = file => ts.transpileModule(fs.readFileSync(path.join(dir, file), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const load = (file, resolve) => { const exports = {}; new Function('exports', 'require', compile(file))(exports, resolve); return exports; };
const flatten = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(flatten) : [node, ...flatten(node.props?.children)];
const text = node => typeof node === 'string' || typeof node === 'number' ? String(node) : !node || typeof node !== 'object' ? '' : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const history = load('reportHistory.ts', require);

const version = (revision, fields = {}) => ({ revision, contactsCount: 3, zone: 'Gombe', summary: 'Trois conducteurs rencontrés au marché.', obstacles: null, createdAt: `2026-12-08T1${revision}:00:00Z`, ...fields });
const report = { id: 'r-1', agentId: 'agent-1', reportDate: '2026-12-08', contactsCount: 6, zone: 'Gombe', summary: 'Six conducteurs rencontrés au marché.', obstacles: 'Pluie', updatedAt: '2026-12-08T19:40:00Z', createdAt: '2026-12-08T17:05:00Z', modifiedAt: '2026-12-08T19:40:00Z', revisionCount: 3 };

test('compares each version with the previous one, ignoring blank changes', () => {
  assert.deepEqual(history.changedFields(version(2, { contactsCount: 6, obstacles: 'Pluie' }), version(1)), ['contactsCount', 'obstacles']);
  assert.deepEqual(history.changedFields(version(1)), []);
  assert.deepEqual(history.changedFields(version(2, { obstacles: '', summary: 'Trois conducteurs rencontrés au marché. ' }), version(1)), []);
  assert.equal(history.fieldValue(version(1), 'obstacles'), '—');
  assert.equal(history.fieldValue(version(1, { contactsCount: 1 }), 'contactsCount'), '1 contact');
});

test('counts versions and dates them in Kinshasa time', () => {
  assert.equal(history.versionCount({}), 1);
  assert.equal(history.versionCount({ revisionCount: 3 }), 3);
  assert.equal(history.modificationLabel(1), null);
  assert.equal(history.modificationLabel(3), 'Modifié 2 fois');
  assert.equal(history.stamp('2026-12-08T19:40:00Z'), '8 déc. 2026 à 20:40');
  assert.equal(history.stamp('2026-12-08T23:30:00Z'), '9 déc. 2026 à 00:30');
  assert.equal(history.reportDay('2026-12-09'), 'mer. 9 déc. 2026');
});

// Rendu sans navigateur : les hooks RTK Query et React sont simulés.
function loadPanel({ open = false, revisions } = {}) {
  const calls = [];
  const panel = load('ReportsPanel.tsx', name => {
    if (name === 'react') return { useState: initial => [typeof initial === 'boolean' ? open : initial, () => {}] };
    if (name === './reportHistory') return history;
    if (name === './DownloadReport') return { default: () => null };
    if (name.endsWith('/Pagination')) return { Pagination: () => null };
    if (name.endsWith('/fieldAgentsApi')) return {
      useGetAdminFieldReportsQuery: () => ({ currentData: { total: 2, items: [report, { ...report, id: 'r-2', reportDate: '2026-12-07', revisionCount: 1, modifiedAt: null }] }, isFetching: false, refetch() {} }),
      useGetAdminFieldReportRevisionsQuery: args => { calls.push(args); return { data: revisions, refetch() {} }; },
    };
    if (name.endsWith('/apiErrors')) return { getApiErrorMessage: (_error, fallback) => fallback };
    if (name.endsWith('/Skeleton')) return { Skeleton: () => null };
    if (name === 'lucide-react') return new Proxy({}, { get: () => () => null });
    if (name.endsWith('.css')) return { default: new Proxy({}, { get: (_, key) => key }) };
    return require(name);
  });
  const tree = flatten(panel.default({ organizationId: 'team-1', members: [{ userId: 'agent-1', name: 'Grace Mbala' }] }));
  const items = tree.filter(node => typeof node.type === 'function' && node.props.report).map(node => flatten(node.type(node.props)));
  return { tree, items, calls };
}

test('shows how many times a report was modified, with the history only when it exists', () => {
  const { tree, items, calls } = loadPanel();
  assert.match(text(tree.find(node => node.props?.role === 'group')), /Tous2Modifiés/);
  assert.equal(items.length, 2);
  const [edited, single] = items;
  assert.ok(edited.some(node => text(node) === 'Modifié 2 fois'));
  assert.match(text(edited.find(node => node.props?.className === 'reportStamp')), /Envoyé le 8 déc\. 2026 à 18:05 · dernière modification le 8 déc\. 2026 à 20:40/);
  const button = edited.find(node => node.type === 'button');
  assert.equal(button.props['aria-expanded'], false);
  assert.match(text(button), /Historique · 3 versions/);
  assert.equal(single.some(node => node.type === 'button'), false, 'a single version has no history to open');
  assert.equal(calls.length, 0, 'history is fetched only when opened');
});

test('lists every version, newest first, highlighting what changed', () => {
  const revisions = { report, items: [version(3, { contactsCount: 6, summary: report.summary, obstacles: 'Pluie' }), version(2, { contactsCount: 6, summary: report.summary }), version(1)] };
  const { items, calls } = loadPanel({ open: true, revisions });
  const historyNode = items[0].find(node => typeof node.type === 'function' && node.props.reportId && node.props.versions);
  assert.ok(historyNode, 'history opens under the report');
  const tree = flatten(historyNode.type(historyNode.props));
  const entries = tree.filter(node => node.type === 'li').map(node => ({ text: text(node), changed: flatten(node).filter(child => child.props?.className === 'versionChanged').map(child => text(child.props.children[0])) }));
  assert.equal(entries.length, 3);
  assert.match(entries[0].text, /^Version 38 déc\. 2026 à 14:00Actuelle, vue par l’agentChangé : difficultés/);
  assert.deepEqual(entries[0].changed, ['Difficultésmodifié']);
  assert.match(entries[1].text, /Changé : contacts, résumé/);
  assert.deepEqual(entries[1].changed, ['Contactsmodifié', 'Résumémodifié']);
  assert.match(entries[2].text, /Envoi initial/);
  assert.deepEqual(entries[2].changed, []);
  // Le nombre de versions fait partie de la cle de cache : une nouvelle modification recharge l'historique.
  assert.deepEqual(calls, [{ organizationId: 'team-1', reportId: 'r-1', versions: 3 }]);
});
