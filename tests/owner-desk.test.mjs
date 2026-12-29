import test from 'node:test';
import assert from 'node:assert/strict';
import { standSummary, statusRequest } from '../web/owner-desk.js';

const start = Date.parse('2026-12-29T04:45:00Z'); // 23:45 on the 28th in Playa.
const iso = minutes => new Date(start + minutes * 60_000).toISOString();
const expiry = iso(30 * 24 * 60);
const stand = {
  id: 'local', status: 'open', updatedAt: iso(0), until: iso(60),
  items: [{ id: 'taco' }, { id: 'agua' }], unavailable: ['agua', 'unlisted']
};
const closed = { day: '2026-12-29', mode: 'closed', opens: null, closes: null };

test('Live stock takes priority over special hours overnight, then the closure is scheduled only', () => {
  const business = { ...stand, specialHours: [closed] };
  const before = standSummary(business, expiry, start);
  assert.equal(before.day, '2026-12-28');
  assert.equal(before.minutes, 60);
  assert.deepEqual(before.hours, [closed]);
  const afterMidnight = standSummary(business, expiry, start + 30 * 60_000);
  assert.equal(afterMidnight.day, '2026-12-29');
  assert.equal(afterMidnight.live, true);
  assert.equal(afterMidnight.current.state, 'open');
  assert.deepEqual(afterMidnight.out, ['agua']);
  const ended = standSummary(business, expiry, start + 60 * 60_000);
  assert.equal(ended.current.scheduled, true);
  assert.equal(ended.current.state, 'closed');
  assert.equal(ended.live, false);
  assert.deepEqual(ended.out, []);
});

test('Outdated or malformed availability cannot prefill a live notice', () => {
  for (const patch of [
    { updatedAt: null }, { until: iso(0) }, { until: iso(241) },
    { updatedAt: iso(2) }, { status: 'other' }
  ]) {
    const summary = standSummary({ ...stand, ...patch }, expiry, start);
    assert.equal(summary.live, false);
    assert.equal(summary.current.state, 'unknown');
    assert.deepEqual(summary.out, []);
    assert.equal(summary.minutes, 120);
  }
});

test('A fully sold out menu is shown as such even without individual server flags', () => {
  for (const patch of [{ status: 'sold_out', unavailable: [] }, { unavailable: ['taco', 'agua'] }]) {
    const summary = standSummary({ ...stand, ...patch }, expiry, start);
    assert.equal(summary.current.state, 'sold_out');
    assert.deepEqual(summary.out, ['taco', 'agua']);
  }
  assert.deepEqual(standSummary({ ...stand, status: 'rain' }, expiry, start).out, []);
});

test('Review expiry is independent of the live timer, with a three-day reminder', () => {
  assert.equal(standSummary(stand, expiry, start).renewSoon, false);
  const soon = standSummary(stand, iso(3 * 24 * 60), start);
  assert.equal(soon.renewSoon, true);
  assert.equal(soon.expired, false);
  const expired = standSummary(stand, iso(0), start);
  assert.equal(expired.expired, true);
  assert.equal(expired.live, true);
});

test('Only valid choices and in-menu items reach the status callback. A pause clears item flags.', () => {
  assert.equal(statusRequest(stand, null, 120, []), null);
  assert.equal(statusRequest(stand, 'open', 45, []), null);
  assert.equal(statusRequest(stand, 'open', '120', []), null);
  for (const minutes of [30, 60, 120, 180, 240]) {
    const request = statusRequest(stand, 'open', minutes, ['agua', 'agua', 'missing']);
    assert.deepEqual(request, { status: 'open', minutes, unavailable: ['agua'] });
  }
  for (const status of ['sold_out', 'rain', 'closed']) {
    const request = statusRequest(stand, status, 60, new Set(['taco']));
    assert.deepEqual(request, { status, minutes: 60, unavailable: [] });
  }
  assert.deepEqual(statusRequest(stand, 'open', 120, ['agua', 'taco']),
    { status: 'sold_out', minutes: 120, unavailable: [] });
  assert.equal(statusRequest({ items: [] }, 'open', 60, []).status, 'open');
});

test('A full 60-item selection is ordered by the menu and never includes stale IDs', () => {
  const items = Array.from({ length: 60 }, (_, n) => ({ id: String(n) }));
  const ids = items.map(item => item.id);
  const reverse = ids.slice(1).reverse();
  assert.deepEqual(statusRequest({ items }, 'open', 180, [...reverse, 'stale']).unavailable, ids.slice(1));
  assert.equal(statusRequest({ items }, 'open', 180, ids).status, 'sold_out');
});
