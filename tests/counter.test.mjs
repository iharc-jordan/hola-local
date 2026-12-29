import test from 'node:test';
import assert from 'node:assert/strict';
import { wholePesos, counterName, counterBill, counterReceipt, quoteChanges } from '../web/logic.js';

const tacos = { name: 'Taco al pastor', price: 28, quantity: 3 };
const drink = { name: 'Agua de jamaica', price: 25, quantity: 1 };
const lines = [tacos, drink];

test('Counter prices are whole MXN and invalid inputs cannot silently change the amount', () => {
  assert.equal(wholePesos(' 28 '), 28);
  assert.equal(wholePesos('99999'), 99999);
  assert.equal(wholePesos('99999999', true), 99999999);
  for (const bad of [null, undefined, 20, '', ' ', '0', '-10', '+10', '12.50', '3,50', '$10', '1e3',
    '0xF', '100000', '12 34', '100pesos', '９', '9'.repeat(10000)]) {
    assert.equal(wholePesos(bad), null);
  }
  assert.equal(wholePesos('100000000', true), null);
  assert.equal(counterName('  Quesadilla de champiñones '), 'Quesadilla de champiñones');
  assert.equal(counterName('ñ'.repeat(90)), 'ñ'.repeat(90));
  for (const bad of [null, '', '   ', '\u200B', 'maíz\nTotal', 'x\u202ey', 'a'.repeat(91)]) {
    assert.equal(counterName(bad), null);
  }
});

test('Cash, exact change and shortage remain separate from the Spanish order card', () => {
  const bill = counterBill(lines, 3, '200');
  assert.equal(bill.total, 109);
  assert.equal(bill.change, 91);
  assert.equal(counterBill(lines, 1, '109').change, 0);
  assert.equal(counterBill(lines, 1, '100').change, -9);
  assert.equal(counterBill(lines, 1, '').change, null);
  assert.equal(counterBill(lines, 1, '200.5').change, null);
  assert.equal(counterBill([], 1, '200').change, null);
  assert.equal(counterReceipt(counterBill([])), '');
  assert.equal(counterReceipt(bill, ['Sin cebolla, por favor.']), [
    'Hola, ¿me da lo siguiente, por favor?',
    '3 × Taco al pastor · $84',
    '1 × Agua de jamaica · $25',
    'Sin cebolla, por favor.',
    'Total estimado $109 MXN.',
    '¿Me confirma el total? ¡Gracias!'
  ].join('\n'));
});

test('Whole-peso shares always add up and differ by at most one peso', () => {
  for (const total of [1, 7, 25, 100, 109, 135, 220, 99999]) {
    for (let people = 1; people <= 12; people++) {
      const { split } = counterBill([{ ...tacos, price: total, quantity: 1 }], people);
      assert.equal(split.highCount + split.lowCount, people);
      assert.equal(split.highCount * split.high + split.lowCount * split.low, total);
      assert.ok(split.high - split.low <= 1);
    }
  }
});

test('The largest allowed order stays exact. Invalid quantities or prices fail the calculation.', () => {
  const full = Array(30).fill({ name: 'Platillo', price: 99999, quantity: 24 });
  const result = counterBill(full, 12, '99999999');
  assert.equal(result.total, 71999280);
  assert.equal(result.change, 28000719);
  assert.equal(counterBill([...full, tacos]), null);
  for (const patch of [{ name: '' }, { price: 1.5 }, { price: 0 }, { price: 100000 },
    { quantity: 0 }, { quantity: -1 }, { quantity: 25 }, { quantity: 1.5 }]) {
    assert.equal(counterBill([{ ...tacos, ...patch }]), null);
  }
  for (const people of [-1, 0, 1.2, 13]) assert.equal(counterBill(lines, people), null);
});

test('A changed price or renamed dish requires review only when selected', () => {
  const menu = [{ id: 'a', name: { es: 'Taco' }, price: 30 }, { id: 'b', name: { es: 'Torta' }, price: 75 }];
  const selected = new Map([['a', 2]]);
  const quoted = new Map([['a', { name: 'Taco', price: 28 }], ['b', { name: 'Torta', price: 60 }]]);
  assert.deepEqual(quoteChanges(menu, selected, quoted), [menu[0]]);
  quoted.set('a', { name: 'Taco', price: 30 });
  assert.deepEqual(quoteChanges(menu, selected, quoted), []);
  menu[0].name.es = 'Quesadilla';
  assert.deepEqual(quoteChanges(menu, selected, quoted), [menu[0]]);
});
