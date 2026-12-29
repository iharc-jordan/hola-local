import test from 'node:test';
import assert from 'node:assert/strict';
import { ORDER_KEY, ORDER_LIMIT, preferences, orderLabel, readOrders, saveOrder,
  checkOrder, removeOrder, removeUnreadableOrders } from '../web/counter-orders.js';

const entries = [{ name: 'Taco al pastor', price: 24, quantity: 3 }];
const notes = [preferences[0].es, preferences.at(-1).es];
const original = { day: '2026-12-28', label: 'Viernes', entries, notes };

function storage(t) {
  const data = new Map([['another.key', 'unrelated']]);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key)
  };
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  return data;
}

test('Explicit saves keep only the Playa date, optional label, item fields and selected Spanish preferences', t => {
  const data = storage(t);
  t.mock.method(Date, 'now', () => Date.parse('2026-12-29T02:00:00Z'));
  assert.deepEqual(readOrders(), { orders: [] });
  assert.equal(data.size, 1);
  const lines = [{ ...entries[0], cash: 200, people: 3, pending: { name: 'Private' }, subtotal: 72 }];
  assert.equal(saveOrder('  Viernes  ', lines, notes), null);
  lines[0].price = 999;
  assert.deepEqual(JSON.parse(data.get(ORDER_KEY)), [original]);
  const reopened = readOrders().orders[0];
  reopened.entries[0].price = 45;
  assert.deepEqual(readOrders().orders, [original]);
  assert.equal(checkOrder(reopened), 'changed');
  assert.equal(removeOrder(reopened), 'changed');
  assert.equal(checkOrder(original), null);
  assert.equal(removeOrder(original), null);
  assert.deepEqual([...data], [['another.key', 'unrelated']]);
});

test('An empty or unsafe order never writes. Labels are optional with a 32 character limit.', t => {
  const data = storage(t);
  assert.equal(orderLabel('   '), '');
  assert.equal(orderLabel('ñ'.repeat(32)), 'ñ'.repeat(32));
  for (const bad of [null, 9, 'a'.repeat(33), 'a\u202eb', 'a\nb', '\u200B']) {
    assert.equal(saveOrder(bad, entries, notes), 'invalid');
  }
  for (const items of [[], null, Array(31).fill(entries[0]), ...[
    { price: 0 }, { price: 100000 }, { price: 22.5 }, { quantity: 0 }, { quantity: 25 },
    { quantity: '3' }, { name: '   ' }, { name: '\u200B' }
  ].map(patch => [{ ...entries[0], ...patch }])]) {
    assert.equal(saveOrder('', items, notes), 'invalid');
  }
  for (const invalid of [undefined, null, ['Free text'], [notes[0], notes[0]], ['No onions, please.']]) {
    assert.equal(saveOrder('', entries, invalid), 'invalid');
  }
  assert.equal(data.has(ORDER_KEY), false);
  assert.equal(saveOrder('', entries, []), null);
  assert.equal(readOrders().orders[0].label, '');
});

test('Duplicate saves keep the original date. A ninth order cannot evict an existing favorite.', t => {
  const data = storage(t);
  data.set(ORDER_KEY, JSON.stringify([original]));
  assert.equal(saveOrder(original.label, entries, notes), 'duplicate');
  assert.equal(readOrders().orders[0].day, original.day);
  assert.equal(ORDER_LIMIT, 8);
  for (let i = 1; i < ORDER_LIMIT; i++) assert.equal(saveOrder('List ' + i, entries, notes), null);
  const before = data.get(ORDER_KEY);
  assert.equal(saveOrder('Overflow', entries, notes), 'full');
  assert.equal(data.get(ORDER_KEY), before);
  assert.equal(removeOrder(original), null);
  assert.equal(saveOrder('Another', entries, notes), null);
  assert.equal(removeOrder(original), 'changed');
  assert.equal(readOrders().orders.length, 8);
  assert.equal(readOrders().orders[0].label, 'Another');
});

test('Corrupt local data cannot load, overwrite a new copy or erase unrelated preferences', t => {
  const data = storage(t);
  const invalid = [
    'not JSON', '["bad"]', '{}', '[null]', 'x'.repeat(256001),
    JSON.stringify(Array(9).fill(original)),
    ...[{ day: '2027-02-29' }, { day: '2026/12/28' }, { day: null }, { label: '\u200b' },
      { notes: ['Arbitrary instruction'] }, { cash: 900 }, { entries: [{ ...entries[0], details: 5 }] },
      { entries: [{ ...entries[0], price: '42' }] }, { entries: [] }
    ].map(patch => JSON.stringify([original, { ...original, ...patch }]))
  ];
  for (const value of invalid) {
    data.set(ORDER_KEY, value);
    assert.equal(readOrders().error, 'unreadable');
    assert.equal(saveOrder('New', entries, []), 'unreadable');
    assert.equal(removeOrder(original), 'unreadable');
    assert.equal(data.get(ORDER_KEY), value);
  }
  assert.equal(removeUnreadableOrders(), null);
  assert.deepEqual([...data], [['another.key', 'unrelated']]);
  assert.equal(saveOrder('Recovered', entries, []), null);
  assert.equal(removeUnreadableOrders(), 'changed');
  assert.equal(readOrders().orders.length, 1);
});

test('Storage denied or full never reports successful saves or removals', t => {
  const data = storage(t);
  data.set(ORDER_KEY, JSON.stringify([original]));
  const fail = () => { throw new Error('Blocked'); };
  localStorage.setItem = fail;
  localStorage.removeItem = fail;
  assert.equal(saveOrder('New', entries, notes), 'blocked');
  assert.equal(removeOrder(original), 'blocked');
  assert.equal(checkOrder(original), null);
  Object.defineProperty(globalThis, 'localStorage', { get: fail, configurable: true });
  assert.equal(readOrders().error, 'blocked');
  assert.equal(saveOrder('New', entries, notes), 'blocked');
  assert.equal(removeOrder(original), 'blocked');
  assert.deepEqual(JSON.parse(data.get(ORDER_KEY)), [original]);
});

test('Eight full-size favorites are safe to read back', t => {
  storage(t);
  const items = Array(30).fill({ name: 'Ñ'.repeat(90), quantity: 24, price: 99999 });
  for (let i = 0; i < 8; i++) assert.equal(saveOrder(String(i), items, notes), null);
  const { orders } = readOrders();
  assert.equal(orders.length, 8);
  assert.deepEqual(orders.at(-1).entries, items);
});
