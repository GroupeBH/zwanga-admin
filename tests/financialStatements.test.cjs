const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const root = path.join(__dirname, '..');
const icons = new Proxy({}, { get: () => () => null });
const link = { __esModule: true, default: ({ href, children, className }) => React.createElement('a', { href, className }, children) };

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
    if (name === 'next/link') return link;
    if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
    const target = name.startsWith('@/') ? resolve(path.join(root, name.slice(2))) : name.startsWith('.') ? resolve(path.resolve(path.dirname(filename), name)) : null;
    if (target) return load(target, mocks);
    throw new Error('Unexpected dependency: ' + name);
  }, module.exports, module);
  return module.exports;
}
/** Les espaces insécables du format français deviennent des espaces simples. */
const plain = (text) => text.replace(/[\s  ]+/g, ' ');

/* ---------------------------------------------------------------- périodes */

const periods = load('lib/features/finance/statementPeriods.ts');
const today = '2026-11-26';

test('a month, a quarter and a year cover whole calendar days', () => {
  assert.deepEqual(
    { ...periods.resolvePeriod('month', '2026-02', today) },
    { kind: 'month', from: '2026-02-01', to: '2026-02-28', inProgress: false, label: 'Février 2026' },
  );
  const quarter = periods.resolvePeriod('quarter', '2026-T3', today);
  assert.equal(quarter.from, '2026-07-01');
  assert.equal(quarter.to, '2026-09-30');
  assert.match(quarter.label, /^T3 2026/);
  const year = periods.resolvePeriod('year', '2025', today);
  assert.equal(year.from, '2025-01-01');
  assert.equal(year.to, '2025-12-31');
});

test('a period still running stops today and is compared day for day', () => {
  const month = periods.resolvePeriod('month', '2026-11', today);
  assert.equal(month.to, today);
  assert.equal(month.inProgress, true);
  assert.deepEqual(periods.comparisonRange(month, 'previous'), { from: '2026-10-01', to: '2026-10-26' });
  assert.deepEqual(periods.comparisonRange(month, 'lastYear'), { from: '2025-11-01', to: '2025-11-26' });
  const quarter = periods.resolvePeriod('quarter', '2026-T4', today);
  assert.deepEqual(periods.comparisonRange(quarter, 'previous'), { from: '2026-07-01', to: '2026-08-26' });
});

test('a finished month is compared with the whole previous month', () => {
  const march = periods.resolvePeriod('month', '2026-03', today);
  assert.deepEqual(periods.comparisonRange(march, 'previous'), { from: '2026-02-01', to: '2026-02-28' });
  const february = periods.resolvePeriod('month', '2025-02', today);
  assert.deepEqual(periods.comparisonRange(february, 'lastYear'), { from: '2024-02-01', to: '2024-02-29' });
  assert.equal(periods.comparisonRange(march, 'none'), null);
});

test('free dates are compared with the same number of days just before', () => {
  const custom = periods.resolvePeriod('custom', '2026-11-10_2026-11-16', today);
  assert.equal(custom.label, 'Du 10 au 16 nov. 2026');
  assert.deepEqual(periods.comparisonRange(custom, 'previous'), { from: '2026-11-03', to: '2026-11-09' });
  assert.equal(periods.dayCount(custom), 7);
  assert.equal(periods.rangeLabel({ from: '2026-10-28', to: '2026-11-03' }), 'Du 28 oct. au 3 nov. 2026');
  assert.equal(periods.rangeLabel({ from: '2025-12-28', to: '2026-01-03' }), 'Du 28 déc. 2025 au 3 janv. 2026');
});

test('invalid, future or too long periods are refused', () => {
  assert.equal(periods.resolvePeriod('month', '2026-13', today), null);
  assert.equal(periods.resolvePeriod('month', '2026-12', today), null, 'starts after today');
  assert.equal(periods.resolvePeriod('custom', '2026-11-20_2026-11-10', today), null);
  assert.equal(periods.resolvePeriod('custom', '2026-02-30_2026-03-02', today), null);
  assert.equal(periods.resolvePeriod('custom', '2024-01-01_2025-06-30', today), null, 'more than 366 days');
  assert.equal(periods.resolvePeriod('quarter', '2026-Q4', today), null);
});

test('today is taken in Kinshasa time and default values follow it', () => {
  assert.equal(periods.kinshasaToday(new Date('2026-11-26T23:30:00Z')), '2026-11-27');
  assert.equal(periods.defaultPeriodValue('quarter', today), '2026-T4');
  assert.equal(periods.defaultPeriodValue('custom', today), '2026-11-01_2026-11-26');
  assert.deepEqual(periods.selectableYears(today, 2025), [2026, 2025]);
});

/* ----------------------------------------------------------- présentation */

const presentation = load('lib/features/finance/statementPresentation.ts');

test('amounts are written in Congolese francs with a readable minus sign', () => {
  assert.equal(plain(presentation.formatCdf(1250000)), '1 250 000 FC');
  assert.equal(plain(presentation.formatCdf(-35000.4)), '−35 000 FC');
  assert.equal(presentation.formatCdf(null), '—');
  assert.equal(presentation.formatTokenCount(1), '1 jeton');
});

test('a variation is good or bad depending on what the line means for Zwanga', () => {
  assert.deepEqual(presentation.variation(120, 100, 'positive'), { delta: 20, percent: 20, tone: 'good', label: '+20 %' });
  assert.equal(presentation.variation(120, 100, 'negative').tone, 'bad');
  assert.equal(presentation.variation(80, 100, 'negative').tone, 'good');
  assert.equal(presentation.variation(50, 0, 'positive').label, 'Nouveau');
  assert.equal(presentation.variation(100, 100, 'positive').label, 'Stable');
  assert.equal(presentation.variation(100, null, 'positive'), null);
  assert.equal(presentation.variation(null, 100, 'positive'), null, 'an unknown value has no variation');
  assert.equal(presentation.variation(-50, -100, 'positive').tone, 'good', 'a smaller loss is an improvement');
  assert.equal(presentation.exportFileName('2026-11-01', '2026-11-26', 'xls'), 'zwanga-etats-financiers-2026-11-01_2026-11-26.xls');
});

/* ------------------------------------------------------------------- vues */

const line = (id, label, current, previous, nature = 'positive', extra = {}) => ({ id, label, definition: `Définition de ${label}.`, current, previous, nature, ...extra });
const fixture = {
  period: { from: '2026-11-01', to: '2026-11-26', timezone: 'Africa/Kinshasa' },
  comparison: { from: '2026-10-01', to: '2026-10-26' },
  currency: 'CDF',
  generatedAt: '2026-11-26T10:00:00Z',
  tokenValueCdf: 10,
  statements: {
    income: {
      id: 'income', title: 'Compte de résultat', subtitle: 'Ce que Zwanga a gagné et dépensé.',
      sections: [
        { id: 'income.revenue', label: 'Produits', lines: [line('income.trip_commissions', 'Commissions sur trajets', 400000, 300000, 'positive', { count: 120, source: 'trips', segment: 'trips' })], total: line('income.revenue_total', 'Total des produits', 400000, 300000) },
        { id: 'income.expenses', label: 'Charges', lines: [line('income.welcome_bonus', 'Bonus de bienvenue', 150000, 100000, 'negative', { tokens: { current: 15000, previous: 10000 } })], total: line('income.expenses_total', 'Total des charges', 150000, 100000, 'negative') },
      ],
      result: line('income.net_result', 'Résultat de la période', 250000, 200000),
    },
    cashFlow: {
      id: 'cashFlow', title: 'Flux de trésorerie', subtitle: 'L’argent réellement entré et sorti.',
      sections: [{ id: 'cash.in', label: 'Encaissements', lines: [], total: line('cash.in_total', 'Total encaissé', 0, 0) }],
      result: line('cash.net', 'Flux net de trésorerie', -20000, 5000),
    },
    position: {
      id: 'position', title: 'Situation de fin de période', subtitle: 'Ce que Zwanga doit et ce qu’on lui doit.',
      sections: [{
        id: 'position.liabilities', label: 'Ce que Zwanga doit',
        lines: [line('position.tokens', 'Jetons en circulation', 900000, 850000, 'negative'), line('position.cash_debts', 'Commissions espèces non réglées', 12000, null, 'positive')],
        total: line('position.liabilities_total', 'Total des dettes', 900000, 850000, 'negative'),
      }],
      result: null,
    },
  },
  segments: [
    { id: 'trips', label: 'Trajets', revenue: { current: 400000, previous: 300000 }, expenses: { current: 0, previous: 0 }, result: { current: 400000, previous: 300000 }, cashIn: { current: 0, previous: 0 }, cashOut: { current: 0, previous: 0 } },
    { id: 'pro', label: 'Zwanga Pro', revenue: { current: 0, previous: 0 }, expenses: { current: 0, previous: 0 }, result: { current: 0, previous: 0 }, cashIn: { current: 0, previous: 0 }, cashOut: { current: 0, previous: 0 } },
  ],
  otherCurrencies: [{ currency: 'USD', cashIn: 120, cashOut: 0, count: 3 }],
  checks: [
    { code: 'PENDING_PAYMENTS', severity: 'info', message: 'Des paiements étaient encore en attente', count: 4, amount: 20000 },
    { code: 'PERIOD_IN_PROGRESS', severity: 'warning', message: 'La période n’est pas terminée' },
  ],
};
const views = load('app/(admin)/etats-financiers/StatementViews.tsx');
const columns = { current: 'Novembre 2026', previous: 'Du 1er au 26 oct. 2026' };

test('a statement shows sections, subtotals, the result and how each line is computed', () => {
  const html = plain(renderToStaticMarkup(React.createElement(views.StatementTable, { statement: fixture.statements.income, columns })));
  for (const text of ['Compte de résultat', 'Produits', 'Commissions sur trajets', 'Total des produits', 'Résultat de la période', 'Définition de Commissions sur trajets.', '120 opérations', 'Voir les trajets', 'Novembre 2026', 'Écart', '+33,3 %', '15 000 jetons'])
    assert.ok(html.includes(text), text);
  assert.match(html, /class="delta bad"[^>]*>\+50 %/, 'more bonus cost is shown as unfavourable');
  assert.match(html, /<details class="lineDetails"><summary>/, 'definitions are folded under each label');
});

test('without comparison the table keeps one amount column', () => {
  const html = renderToStaticMarkup(React.createElement(views.StatementTable, { statement: fixture.statements.income, columns: { current: 'Novembre 2026', previous: null } }));
  assert.ok(!html.includes('Écart'));
  assert.match(html, /colSpan="2"|colspan="2"/);
});

test('a value the server cannot rebuild is shown as unknown, never as zero', () => {
  const html = plain(renderToStaticMarkup(React.createElement(views.StatementTable, { statement: fixture.statements.position, columns })));
  assert.match(html, /Commissions espèces non réglées.*12 000 FC<\/td><td class="amount">—<\/td><td class="amount"><span class="muted">—<\/span>/);
});

test('an empty statement says so instead of showing a wall of zeros', () => {
  const statement = { ...fixture.statements.cashFlow, result: line('cash.net', 'Flux net de trésorerie', 0, 0) };
  const html = renderToStaticMarkup(React.createElement(views.StatementTable, { statement, columns }));
  assert.match(html, /Aucune opération enregistrée/);
});

test('the summary gives each statement balance and links to its detail', () => {
  const html = plain(renderToStaticMarkup(React.createElement(views.StatementSummary, { data: fixture, columns, openTab() {} })));
  for (const text of ['Résultat de la période', 'Flux net de trésorerie', 'Total des dettes', 'Voir le détail']) assert.ok(html.includes(text), text);
  assert.match(html, /class="negativeFigure">−20 000 FC/);
});

test('activities without any amount are hidden from the breakdown', () => {
  const html = renderToStaticMarkup(React.createElement(views.SegmentTable, { segments: fixture.segments, compared: true }));
  assert.ok(html.includes('Trajets'));
  assert.ok(!html.includes('Zwanga Pro'));
  assert.match(html, /salaires, loyers/);
});

test('data checks come first, warnings opened, other currencies never converted', () => {
  const html = plain(renderToStaticMarkup(React.createElement(views.StatementChecks, { checks: fixture.checks, otherCurrencies: fixture.otherCurrencies })));
  assert.match(html, /<details class="checks checksWarning" open="">/);
  assert.ok(html.indexOf('La période n’est pas terminée') < html.indexOf('Des paiements étaient encore en attente'), 'warnings first');
  assert.ok(html.includes('(4 opérations, 20 000 FC)'));
  assert.match(html, /3 opérations en USD, non converties/);
  assert.equal(renderToStaticMarkup(React.createElement(views.StatementChecks, { checks: [], otherCurrencies: [] })), '');
});

test('the period picker offers the four period kinds and announces a running period', () => {
  const { PeriodPicker } = load('app/(admin)/etats-financiers/PeriodPicker.tsx');
  const period = periods.resolvePeriod('month', '2026-11', today);
  const html = renderToStaticMarkup(React.createElement(PeriodPicker, {
    kind: 'month', value: '2026-11', compare: 'previous', today, period, comparison: periods.comparisonRange(period, 'previous'),
    onKind() {}, onValue() {}, onCompare() {},
  }));
  for (const text of ['Mois', 'Trimestre', 'Année', 'Dates libres', 'Novembre 2026', 'Période en cours', 'Comparaison : du 1er au 26 oct. 2026', 'Même période l’an dernier'])
    assert.ok(html.includes(text), text);
  assert.match(html, /role="radio" aria-checked="true"[^>]*>Mois/);
  const invalid = renderToStaticMarkup(React.createElement(PeriodPicker, {
    kind: 'custom', value: '2026-11-20_2026-11-10', compare: 'none', today, period: null, comparison: null, onKind() {}, onValue() {}, onCompare() {},
  }));
  assert.match(invalid, /role="alert"/);
});

test('the API asks the server for both periods and exports a file, never a JSON error', () => {
  let endpoints;
  load('lib/features/finance/financialStatementsApi.ts', {
    '../api/baseApi': { baseApi: { injectEndpoints: (options) => { endpoints = options.endpoints({ query: (x) => x, mutation: (x) => x }); return {}; } } },
  });
  const params = { from: '2026-11-01', to: '2026-11-26', compareFrom: '2026-10-01', compareTo: '2026-10-26' };
  assert.deepEqual(endpoints.getFinancialStatements.query(params).url, '/admin/finance/statements');
  assert.deepEqual(endpoints.getFinancialStatements.query(params).params, params);
  const exported = endpoints.exportFinancialStatements.query({ ...params, format: 'pdf' });
  assert.equal(exported.url, '/admin/finance/statements/export');
  assert.equal(exported.params.format, 'pdf');
  assert.equal(typeof exported.responseHandler, 'function');
});

test('the finance menu leads to the statements page', () => {
  const source = fs.readFileSync(path.join(root, 'app/components/admin/navigation.ts'), 'utf8');
  assert.match(source, /label: "États financiers", href: "\/etats-financiers"/);
  assert.ok(fs.existsSync(path.join(root, 'app/(admin)/etats-financiers/page.tsx')));
});
