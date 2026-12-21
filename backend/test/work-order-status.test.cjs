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
    if (!isClosed(from))
      assert.equal(transitionKind(from, 'DELIVERED'), 'management');
  }
  // TS-38: se cancela desde cualquier estado no final, siempre como transición de gestión.
  for (const from of ALL.filter((status) => !isClosed(status)))
    assert.equal(transitionKind(from, 'CANCELLED'), 'management');
  assert.equal(transitionKind('RECEIVED', 'IN_REPAIR'), 'technical');
});

test('TS-36 · el mecánico hace las transiciones técnicas; Dueño y Recepción todas', () => {
  assert.equal(canPerform('MECHANIC', 'technical'), true);
  assert.equal(canPerform('MECHANIC', 'management'), false);
  for (const role of ['OWNER', 'RECEPTION'])
    for (const kind of ['technical', 'management'])
      assert.equal(canPerform(role, kind), true);

  assert.deepEqual(allowedTransitions('MECHANIC', 'RECEIVED'), [
    'IN_DIAGNOSIS',
    'IN_REPAIR',
    'IN_TESTING',
    'READY_FOR_DELIVERY',
  ]);
  assert.deepEqual(allowedTransitions('RECEPTION', 'RECEIVED'), [
    'IN_DIAGNOSIS',
    'AWAITING_APPROVAL',
    'IN_REPAIR',
    'IN_TESTING',
    'READY_FOR_DELIVERY',
    'DELIVERED',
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

test('TS-67 · cada combinación de etapas permite llegar a entrega sin habilitar destinos omitidos ni permisos de gestión al mecánico', () => {
  const optional = ACTIVE_STATUSES.filter((s) => s !== 'RECEIVED');
  for (let mask = 0; mask < 2 ** optional.length; mask++) {
    const disabled = optional.filter((_, i) => mask & (1 << i));
    const reached = new Set(['RECEIVED']);
    for (const from of reached) {
      const next = allowedTransitions('OWNER', from, disabled);
      for (const to of next) {
        assert.ok(!disabled.includes(to));
        assert.notEqual(from, to);
        assert.ok(transitionKind(from, to, disabled));
        reached.add(to);
      }
      for (const to of allowedTransitions('MECHANIC', from, disabled)) {
        assert.ok(
          !['AWAITING_APPROVAL', 'CANCELLED', 'DELIVERED'].includes(to),
        );
        assert.ok(next.includes(to));
      }
    }
    for (const status of ALL.filter((s) => !disabled.includes(s)))
      assert.ok(reached.has(status), status + ' con ' + disabled.join(','));
  }
});

test('TS-78 · se puede avanzar directamente a cualquier etapa habilitada', () => {
  for (const [index, from] of ACTIVE_STATUSES.entries()) {
    for (const to of ALL.slice(index + 1)) {
      assert.ok(allowedTransitions('OWNER', from).includes(to));
    }
  }
  assert.deepEqual(allowedTransitions('MECHANIC', 'AWAITING_APPROVAL'), []);
});
