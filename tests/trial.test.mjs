import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptTrialQuote, trialQuote } from '../web/trial.js';

const now = Date.parse('2026-12-29T04:45:00Z'); // 23:45 in Playa del Carmen.
const at = minutes => now + minutes * 60_000;
const iso = minutes => new Date(at(minutes)).toISOString();
const end = iso(20);
const item = (id, es, en, price) => ({ id, name: { es, en }, detail: { es: '', en: '' }, price, meal: false });
const tacos = item('taco', 'Taco de pollo', 'Chicken taco', 25);
const agua = item('agua', 'Agua', 'Water', 15);
const jugo = item('jugo', 'Jugo', 'Juice', 60);
const stand = { id: 'private-cart', kind: 'food', status: 'open', until: iso(18),
  updatedAt: iso(-12), unavailable: [], items: [tacos, agua, jugo] };
const selection = () => new Map([[tacos.id, { item: structuredClone(tacos), amount: 2 }],
  [agua.id, { item: structuredClone(agua), amount: 1 }]]);
const read = (patch = {}, basket = selection(), time = now) => trialQuote({ ...stand, ...patch }, basket, end, time);

test('Private walk-up estimates count units in whole pesos and require a non-empty selection', () => {
  const quote = read();
  assert.equal(quote.canShow, true);
  assert.equal(quote.count, 3);
  assert.equal(quote.total, 65);
  assert.deepEqual(quote.lines.map(x => x.subtotal), [50, 15]);
  assert.equal(read({}, new Map()).canShow, false);
  for (const amount of [0, -1, 1.5, '2', 25, 1e8]) {
    const cart = new Map([[agua.id, { item: agua, amount }]]);
    assert.equal(read({}, cart).canShow, false);
  }
});

test('Price review uses the last accepted quote through repeated refreshes, including a price drop', () => {
  const basket = selection();
  const change = price => ({ items: [{ ...tacos, price }, agua] });
  const increase = read(change(30), basket);
  assert.equal(increase.canShow, false);
  assert.equal(increase.total, 75);
  assert.equal(increase.changes[0].reason, 'price');
  assert.equal(increase.changes[0].before.price, 25);
  const decrease = read(change(15), basket);
  assert.equal(decrease.canShow, false);
  assert.equal(decrease.total, 45);
  assert.equal(decrease.changes[0].before.price, 25);
  assert.equal(decrease.changes[0].after.price, 15);
  const accepted = acceptTrialQuote(decrease);
  assert.equal(read(change(15), accepted).canShow, true);
  assert.equal(read(change(20), accepted).changes[0].before.price, 15);
  assert.equal(basket.get(tacos.id).item.price, 25);
});

test('Both languages, a description, a meal indicator and the unit price are part of the selected item', () => {
  for (const patch of [
    { name: { ...tacos.name, en: 'Beef taco' } }, { name: { ...tacos.name, es: 'Taco de res' } },
    { detail: { ...tacos.detail, es: 'Dos por orden' } }, { meal: true }
  ]) {
    const updated = { ...structuredClone(tacos), ...patch };
    const theMenu = { items: [updated, agua] };
    const res = read(theMenu);
    assert.equal(res.canShow, false);
    assert.equal(res.changes[0].reason, 'item');
    const next = acceptTrialQuote(res);
    updated.name.en = 'Another change';
    assert.equal(read(theMenu, next).canShow, false);
  }
});

test('Removed, sold and malformed lines are excluded immediately. Acceptance keeps only the remaining lines.', () => {
  const cart = selection();
  cart.set(jugo.id, { item: jugo, amount: 3 });
  const patch = { items: [tacos, jugo], unavailable: ['taco'] };
  const quote = read(patch, cart);
  assert.equal(quote.canShow, false);
  assert.equal(quote.total, 180);
  assert.equal(quote.count, 3);
  assert.deepEqual(quote.changes.map(c => c.reason), ['sold', 'removed']);
  const accepted = acceptTrialQuote(quote);
  assert.deepEqual([...accepted.keys()], ['jugo']);
  assert.equal(read(patch, accepted).canShow, true);
  assert.equal(read({}, accepted).total, 180);
  for (const price of [0, 1.2, NaN, 1000000]) {
    const broken = read({ items: [{ ...tacos, price }, agua] });
    assert.equal(broken.total, 15);
    assert.equal(broken.canShow, false);
    assert.equal(broken.changes[0].reason, 'removed');
  }
});

test('Rain and temporary closures preserve the estimate but block presentation. A full sellout invalidates lines.', () => {
  for (const status of ['closed', 'rain']) {
    const paused = read({ status });
    assert.equal(paused.canShow, false);
    assert.equal(paused.total, 65);
    assert.deepEqual(paused.changes, []);
    assert.equal(read({}, acceptTrialQuote(paused)).canShow, true);
  }
  for (const patch of [{ status: 'sold_out' }, { unavailable: ['taco', 'agua', 'jugo'] }]) {
    const sold = read(patch);
    assert.equal(sold.canShow, false);
    assert.equal(sold.total, 0);
    assert.equal(sold.count, 0);
    assert.deepEqual(sold.changes.map(c => c.reason), ['sold', 'sold']);
    assert.equal(acceptTrialQuote(sold).size, 0);
  }
});

test('An expiring update reverts to the local special schedule and stale stock is ignored', () => {
  const specialHours = [{ day: '2026-12-29', mode: 'closed', opens: null, closes: null }];
  const patch = { specialHours, unavailable: ['agua'] };
  const live = read(patch, selection(), at(16));
  assert.equal(live.status.open, true);
  assert.equal(live.total, 50);
  const scheduled = read(patch, selection(), at(18));
  assert.equal(scheduled.status.scheduled, true);
  assert.equal(scheduled.status.state, 'closed');
  assert.equal(scheduled.canShow, false);
  assert.equal(scheduled.total, 65);
  const unknown = read({ unavailable: ['agua'] }, selection(), at(18));
  assert.equal(unknown.status.state, 'unknown');
  assert.equal(unknown.total, 65);
});

test('No quote can survive an expired, missing or malformed private access window', () => {
  assert.ok(read({}, selection(), at(20) - 1));
  for (const expiresAt of [iso(0), iso(-1), null, undefined, 'invalid']) {
    assert.equal(trialQuote(stand, selection(), expiresAt, now), null);
  }
  assert.equal(read({}, selection(), at(20)), null);
  assert.equal(trialQuote(null, selection(), end, now), null);
});
