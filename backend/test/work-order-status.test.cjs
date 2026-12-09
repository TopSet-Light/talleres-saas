const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  TRANSITIONS,
  ACTIVE_STATUSES,
  CLOSED_STATUSES,
  isClosed,
  transitionKind,
  canPerform,
  allowedTransitions,
} = require('../dist/modules/work-orders/status');

const ALL = [
  'RECEIVED',
  'IN_DIAGNOSIS',
  'AWAITING_APPROVAL',
  'IN_REPAIR',
  'IN_TESTING',
  'READY_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

test('TS-36 · los 8 estados de la OT, sin «Pasado a facturación»', () => {
  assert.deepEqual(Object.keys(TRANSITIONS).sort(), [...ALL].sort());
  assert.deepEqual([...CLOSED_STATUSES].sort(), ['CANCELLED', 'DELIVERED']);
  assert.deepEqual(
    [...ACTIVE_STATUSES].sort(),
    ALL.filter((status) => !CLOSED_STATUSES.includes(status)).sort(),
  );
  for (const status of ALL)
    assert.equal(isClosed(status), CLOSED_STATUSES.includes(status));
});

test('TS-36 · Entregado y Cancelado son finales; nadie vuelve al mismo estado', () => {
  for (const from of ALL) {
    assert.equal(transitionKind(from, from), null);
    for (const to of ALL) {
      if (isClosed(from)) assert.equal(transitionKind(from, to), null);
    }
    // Entregar exige pasar antes por Lista para entregar (OT-13).
    if (from !== 'READY_FOR_DELIVERY')
      assert.equal(transitionKind(from, 'DELIVERED'), null);
  }
  // TS-38: se cancela desde cualquier estado no final, siempre como transición de gestión.
  for (const from of ALL.filter((status) => !isClosed(status)))
    assert.equal(transitionKind(from, 'CANCELLED'), 'management');
  assert.equal(transitionKind('RECEIVED', 'IN_REPAIR'), null);
});

test('TS-36 · el mecánico hace las transiciones técnicas; Dueño y Recepción todas', () => {
  assert.equal(canPerform('MECHANIC', 'technical'), true);
  assert.equal(canPerform('MECHANIC', 'management'), false);
  for (const role of ['OWNER', 'RECEPTION'])
    for (const kind of ['technical', 'management'])
      assert.equal(canPerform(role, kind), true);

  assert.deepEqual(allowedTransitions('MECHANIC', 'RECEIVED'), [
    'IN_DIAGNOSIS',
  ]);
  assert.deepEqual(allowedTransitions('RECEPTION', 'RECEIVED'), [
    'IN_DIAGNOSIS',
    'CANCELLED',
  ]);
  assert.deepEqual(allowedTransitions('MECHANIC', 'IN_REPAIR'), [
    'IN_TESTING',
    'READY_FOR_DELIVERY',
  ]);
  assert.deepEqual(allowedTransitions('MECHANIC', 'READY_FOR_DELIVERY'), []);
  assert.deepEqual(allowedTransitions('OWNER', 'READY_FOR_DELIVERY'), [
    'DELIVERED',
    'IN_REPAIR',
    'CANCELLED',
  ]);
  for (const role of ['OWNER', 'RECEPTION', 'MECHANIC']) {
    assert.deepEqual(allowedTransitions(role, 'DELIVERED'), []);
    assert.deepEqual(allowedTransitions(role, 'CANCELLED'), []);
    // Lo que se ofrece al usuario coincide con lo que la API acepta.
    for (const from of ALL)
      for (const to of allowedTransitions(role, from))
        assert.equal(canPerform(role, transitionKind(from, to)), true);
  }
});
