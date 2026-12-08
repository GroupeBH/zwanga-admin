const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/utils/dialogFocus.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = { exports: {} };
new Function('exports', output)(mod.exports);
const { activateDialogFocus } = mod.exports;

function fixture() {
  const listeners = new Map();
  const doc = {
    activeElement: null, dialogs: [],
    addEventListener(type, fn) { const list = listeners.get(type) || []; list.push(fn); listeners.set(type, list); },
    removeEventListener(type, fn) { listeners.set(type, (listeners.get(type) || []).filter(f => f !== fn)); },
    querySelectorAll() { return doc.dialogs; },
    emit(type, event) { for (const fn of [...(listeners.get(type) || [])]) fn(event); },
  };
  function element(options = {}) {
    const el = { tabIndex: 0, isConnected: true, hidden: false, disabled: false,
      getClientRects() { return this.hidden ? [] : [{}]; },
      closest() { return this.hidden ? this : null; },
      matches() { return this.disabled; },
      focus() { doc.activeElement = this; doc.emit('focusin', { target: this }); },
      ...options,
    };
    return el;
  }
  const trigger = element(); trigger.focus();
  function dialog(items) {
    const node = element({ ownerDocument: doc, tabIndex: -1,
      querySelectorAll: () => items, contains: n => n === node || items.includes(n) });
    doc.dialogs.push(node); return node;
  }
  function key(key, shiftKey = false) {
    const e = { key, shiftKey, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    doc.emit('keydown', e); return e;
  }
  return { doc, listeners, element, dialog, trigger, key };
}

test('modal enters, wraps Tab and Shift+Tab, contains focus, closes with Escape and restores trigger', () => {
  const f = fixture(), first = f.element(), last = f.element();
  const modal = f.dialog([first, f.element({ disabled: true }), f.element({ hidden: true }), last]);
  let closed = 0; const cleanup = activateDialogFocus(modal, () => closed++);
  assert.equal(f.doc.activeElement, first);
  first.focus(); assert.equal(f.key('Tab', true).prevented, true); assert.equal(f.doc.activeElement, last);
  assert.equal(f.key('Tab').prevented, true); assert.equal(f.doc.activeElement, first);
  assert.equal(f.key('Tab').prevented, false, 'normal tab order is handled by the browser');
  f.trigger.focus(); assert.equal(f.doc.activeElement, first);
  const escape = f.key('Escape'); assert.equal(closed, 1); assert.ok(escape.prevented && escape.stopped);
  cleanup(); assert.equal(f.doc.activeElement, f.trigger);
  assert.equal([...f.listeners.values()].flat().length, 0);
});

test('empty dialog keeps focus without crashing; unmounted opener is not restored', () => {
  const f = fixture(), modal = f.dialog([]);
  const cleanup = activateDialogFocus(modal, () => {});
  assert.equal(f.doc.activeElement, modal);
  assert.equal(f.key('Tab').prevented, true); assert.equal(f.doc.activeElement, modal);
  f.trigger.isConnected = false; cleanup(); assert.equal(f.doc.activeElement, modal);
});

test('only the top modal reacts to keyboard and focus; close returns focus to parent', () => {
  const f = fixture(), parentButton = f.element(), parent = f.dialog([parentButton]);
  let parentCloses = 0, childCloses = 0;
  const cleanParent = activateDialogFocus(parent, () => parentCloses++);
  const childButton = f.element(), child = f.dialog([childButton]);
  const cleanChild = activateDialogFocus(child, () => childCloses++);
  f.key('Escape'); assert.equal(childCloses, 1); assert.equal(parentCloses, 0);
  f.doc.dialogs.pop(); cleanChild(); assert.equal(f.doc.activeElement, parentButton);
  cleanParent(); assert.equal(f.doc.activeElement, f.trigger);
});

test('responsive trip link and candidature controls retain explicit accessible names', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  assert.match(read('app/components/admin/Topbar.tsx'), /aria-label="Gérer les trajets"/);
  const page = read('app/(admin)/candidatures/page.tsx');
  assert.match(page, /aria-label="Supprimer cette candidature"/);
  assert.match(page, /aria-labelledby=\{detailTitleId\}/);
  assert.match(page, /useDialogFocus\(Boolean\(selected\), detailRef/);
  const css = read('app/(admin)/dashboard/dashboard.module.css');
  assert.match(css, /\.panel\s*\{[^}]*min-width:\s*0/s);
});
