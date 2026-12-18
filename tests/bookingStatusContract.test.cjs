const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const statuses = ['pending', 'accepted', 'rejected', 'cancelled', 'no_show', 'boarding_uncertain', 'completed', 'expired'];
function properties(file, name) {
  const source = ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let result;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === name)
      result = node.initializer.properties.map(prop => prop.name.getText(source).replaceAll('"', '').replaceAll("'", ''));
    ts.forEachChild(node, visit);
  }
  visit(source); return result;
}
test('booking list filters and user history include all eight server statuses', () => {
  for (const [file, name] of [['app/(admin)/bookings/page.tsx', 'statusLabel'], ['lib/features/users/userLabels.ts', 'BOOKING_STATUS_LABEL']])
    assert.deepEqual(properties(file, name).sort(), [...statuses].sort());
  const types = fs.readFileSync(path.join(root, 'lib/features/admin/types.ts'), 'utf8');
  const union = types.split('export type BookingStatus =')[1].split(';')[0];
  for (const status of statuses) assert.ok(union.includes(`"${status}"`));
  const screen = fs.readFileSync(path.join(root, 'app/(admin)/bookings/page.tsx'), 'utf8');
  assert.match(screen, /statusLabel\[booking.status\] \?\? "Statut inconnu"/);
});
