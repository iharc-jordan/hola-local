import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bestMenuItem, findOptions, selectedMenu, statusOf } from '../web/logic.js';

const now = Date.parse('2027-01-01T00:00Z');
const fixtures = JSON.parse(readFileSync(new URL('../web/demo.json', import.meta.url)));
const [sol, milpa, , wash] = fixtures.map((s, i) => ({
  ...s, updatedAt: new Date(now - 60_000).toISOString(),
  until: new Date(now + (i ? 60_000 : 120_000)).toISOString()
}));
const feed = { demo: true, offline: false, stands: [sol, milpa, wash] };
const dinner = (query, limit = 175) => findOptions(feed, { query, budget: { people: 2, limit } }, now)
  .map(row => [row.deal.item.id, row.deal.total]);

test('Specific searches never substitute a cheaper dish for a sold-out or over-budget match', () => {
  for (const query of ['mushroom quesadillas', 'quesadillas de champinones', 'QUESADILLAS DE CHAMPIÑONES']) {
    assert.deepEqual(dinner(query, 999), []);
  }
  assert.deepEqual(dinner('quesadillas de tinga'), []);
  assert.deepEqual(dinner('quesadillas de tinga', 180), [['tinga', 180]]);
  assert.deepEqual(dinner('quesadillas de pollo', 180), [['tinga', 180]]);
  assert.deepEqual(dinner('gringa de pastor'), []);
  assert.deepEqual(dinner('gringa de pastor', 190), [['gringa', 190]]);
  assert.deepEqual(dinner('quesadillas'), [['flor', 170]]);
  assert.deepEqual(dinner('Milpa Violeta'), [['flor', 170]]);
});

test('Ordinary searches can name the exact sold-out item, drink, or service on the card', () => {
  const match = (s, query) => bestMenuItem(s, statusOf(s, feed, now), query);
  assert.equal(match(milpa, 'mushroom quesadillas').id, 'champi');
  assert.equal(match(milpa, 'chicken tinga quesadillas').price, 90);
  assert.equal(match(sol, 'agua de jamaica').id, 'jamaica');
  assert.equal(match(wash, 'single blanket').id, 'cobija');
  assert.equal(match(milpa, 'Milpa Violeta'), null);
  assert.equal(match(sol, ''), null);
});

test('Distinct terms count once and a name match breaks a tie with a description match', () => {
  const copy = s => ({ es:s, en:s });
  const stand = { ...sol, items: [
    { id:'a', name:copy('blue'), detail:copy('cheese'), price:10, meal:true },
    { id:'b', name:copy('blue cheese'), detail:copy('fresh'), price:25, meal:true },
    { id:'c', name:copy('corn'), detail:copy('fresh'), price:7, meal:true }
  ] };
  assert.equal(bestMenuItem(stand, statusOf(stand, feed, now), 'blue cheese corn corn corn').id, 'b');
});

test('A live stand with every item unavailable is sold out until the live notice expires', () => {
  const stand = { ...sol, unavailable:sol.items.map(i => i.id) };
  const sample = { ...feed, stands:[stand] };
  const state = statusOf(stand, sample, now);
  assert.equal(state.state, 'sold_out');
  assert.equal(state.paused, true);
  assert.deepEqual(findOptions(sample, { open:true }, now), []);
  assert.equal(statusOf(stand, sample, Date.parse(stand.until)).state, 'unknown');
  assert.equal(statusOf({ ...stand, items:[] }, sample, now).state, 'open');
  assert.equal(statusOf(milpa, feed, now).state, 'open');
});

test('The selected handoff survives unrelated updates, expiries and feed reordering', () => {
  const initial = selectedMenu(feed, sol.id, now);
  assert.equal(selectedMenu(feed, sol.id, now + 60_000), initial);
  assert.equal(selectedMenu({ ...feed, stands:[{ ...milpa, status:'rain' }, sol] }, sol.id, now), initial);
  assert.equal(selectedMenu({ ...feed, stands:[sol] }, sol.id, now), initial);
  assert.notEqual(selectedMenu(feed, sol.id, now + 120_000), initial);
  const changed = structuredClone(feed);
  changed.stands[0].items[0].price++;
  assert.notEqual(selectedMenu(changed, sol.id, now), initial);
  assert.equal(selectedMenu({ ...feed, stands:[milpa] }, sol.id, now), null);
  const live = { demo:false, offline:false, stands:[{ ...sol, id:'live', whatsapp:'10000000000' }] };
  assert.notEqual(selectedMenu({ ...live, offline:true }, 'live', now), selectedMenu(live, 'live', now));
});
