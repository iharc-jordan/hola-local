// No project access, saved credentials, network or DOM. All identities and tokens below are test doubles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyEdits, playaDay, priceInput, pricePatch, schedulePatch, specialLabel,
  validSchedule, validSpecialHours } from '../web/special.js';
import { projectStand, simulated, statusOf, tally } from '../web/logic.js';

const now = Date.parse('2027-01-01T04:58:00Z'); // December 31 at 23:58 in Playa.
const stand = { ...JSON.parse(readFileSync(new URL('../web/demo.json', import.meta.url)))[0],
  verifiedAt: new Date(now - 3600000).toISOString(), updatedAt: new Date(now - 60000).toISOString(),
  until: new Date(now + 3600000).toISOString() };
const closed = { day: '2027-01-01', mode: 'closed', opens: null, closes: null };
const overnight = { day: '2026-12-31', mode: 'hours', opens: '18:30', closes: '01:00' };
const clear = { ...closed, mode: 'clear' };
const price = { item: 'pastor', expected: 75, price: 83 };
const demo = { demo: true, stands: [stand] };

test('Days and overnight cutoffs use the calendar in Playa, including at year and leap boundaries', () => {
  assert.equal(playaDay(now), '2026-12-31');
  assert.equal(playaDay(now, 1), '2027-01-01');
  assert.equal(playaDay('2028-03-01T04:59Z'), '2028-02-29');
  assert.equal(playaDay('2028-03-01T05:00Z'), '2028-03-01');
  const both = [closed, overnight];
  assert.deepEqual(validSpecialHours(both, now), [overnight, closed]);
  assert.deepEqual(validSpecialHours(both, Date.parse('2027-01-01T05:59:59Z')), [overnight, closed]);
  assert.deepEqual(validSpecialHours(both, Date.parse('2027-01-01T06:00:00Z')), [closed]);
  assert.deepEqual(validSpecialHours(both, Date.parse('2027-01-02T05:00:00Z')), []);
  assert.equal(validSchedule(overnight, Date.parse('2027-01-01T05:03Z')), false);
  assert.equal(specialLabel(overnight, 'es'), '18:30 – 01:00 (+1 día)');
  assert.equal(specialLabel(overnight, 'en'), '18:30 – 01:00 (+1 day)');
  assert.equal(specialLabel(closed, 'en'), 'Closed');
});

test('Dates, modes, minute precision and whole peso amounts validate before any write', () => {
  assert.ok([closed, clear, overnight].every(e => validSchedule(e, now)));
  for (const fields of [{ opens: '3:45' }, { opens: null }, { closes: '18:30' }, { closes: '24:00' },
    { closes: '23:60' }, { closes: '21:00:14' }, { mode: 'clear' }, { mode: 'closed' }, { mode: 'edit' },
    { day: '2027-01-02' }, { day: '2026-12-30' }, { day: '2026-12-31T01:00Z' }]) {
    const entry = { ...overnight, ...fields };
    assert.equal(validSchedule(entry, now), false);
    assert.throws(() => schedulePatch(stand, entry, now));
  }
  for (const invalid of [null, 10, '', '0', '000', '12.45', '1,000', '2e2', '-25', '+3', '1000000', '∞']) {
    assert.equal(priceInput(invalid), null);
  }
  assert.equal(priceInput(' 999999 '), 999999);
  assert.equal(priceInput('1'), 1);
  assert.throws(() => pricePatch(stand, { ...price, expected: 79 }));
  assert.throws(() => pricePatch(stand, { ...price, item: 'other' }));
});

test('Practice changes preserve listing identity, live timer, item order, other edits and export prices', t => {
  t.mock.method(Date, 'now', () => now);
  const before = structuredClone(stand);
  const patch = { ...pricePatch(stand, price), ...schedulePatch(stand, overnight), name: 'Ignored',
    whatsapp: 'ignored', items: [], status: 'open', until: stand.until, unavailable: ['gringa'],
    updatedAt: stand.updatedAt, verifiedAt: 'ignored' };
  const changes = new Map([[stand.id, patch]]);
  const first = simulated(demo, changes).stands[0];
  Object.assign(patch, pricePatch(first, { item: 'gringa', expected: 95, price: 120 }),
    schedulePatch(first, closed));
  const updated = simulated(demo, changes).stands[0];
  assert.deepEqual(updated.items.map(i => i.id), stand.items.map(i => i.id));
  assert.deepEqual(projectStand(updated).items.map(i => i.price), [83, 120, 28, 25]);
  assert.deepEqual(updated.specialHours, [overnight, closed]);
  assert.deepEqual(schedulePatch(updated, clear).specialHours, [overnight]);
  assert.deepEqual(updated.unavailable, ['gringa']);
  for (const field of ['name', 'whatsapp', 'hours', 'verifiedAt', 'updatedAt', 'until']) {
    assert.deepEqual(updated[field], before[field]);
  }
  assert.equal(tally(updated, statusOf(updated, demo, now), new Map([['pastor', 2]])).total, 166);
  assert.equal(simulated({ ...demo, demo: false }, changes).stands[0], stand);
  assert.deepEqual(stand, before);
});

test('Corrupt storage cannot inject menu copy or pass through an invalid schedule', () => {
  const prices = Object.create({ pastor: 20 });
  Object.assign(prices, { gringa: 0, taco: '45', jamaica: 12.5, extra: 12 });
  const result = applyEdits(stand, { prices, items: [], specialHours: [
    { ...closed, extra: 'never copied' }, null, {}, { ...overnight, closes: '25:60' },
    { mode: 'hours', day: '2027-01-02' }, clear, { ...closed, opens: '12:00' }
  ] }, now);
  assert.deepEqual(result.items, stand.items);
  assert.deepEqual(result.specialHours, [closed]);
  assert.deepEqual(validSpecialHours('invalid', now), []);
  assert.deepEqual(applyEdits(result, { specialHours: [] }, now).specialHours, []);
});

async function setup(t) {
  const state = { row: { ...structuredClone(stand), id: 'fixture' }, requests: [], accepted: true };
  const endpoint = 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co';
  const user = { id: 'test-owner', email: 'owner@example.invalid' };
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    if (url === './config.json') return Response.json({ endpoint, publishableKey: 'sb_publishable_fixture' });
    assert.ok(url.startsWith(endpoint));
    const path = url.slice(endpoint.length);
    const token = opts.headers.Authorization;
    const payload = opts.body ? JSON.parse(opts.body) : {};
    // Never store Auth request bodies, even fake ones.
    state.requests.push({ path, token, method: opts.method, payload: path.startsWith('/rest/') ? payload : null });
    if (path.startsWith('/auth/')) {
      assert.equal(opts.credentials, 'omit');
      assert.equal(opts.redirect, 'error');
      assert.equal(opts.cache, 'no-store');
      assert.equal(opts.referrerPolicy, 'no-referrer');
    }
    if (path === '/auth/v1/token?grant_type=password') {
      if (state.wrong) return new Response(null, { status: 400 });
      assert.equal(payload.email, user.email);
      assert.equal(payload.password, 'fixture-current');
      const verified = state.requests.length > 1;
      return Response.json({ access_token: verified ? 'proof' : 'initial', expires_in: 300,
        user: state.mismatch ? { ...user, id: 'unrelated' } : user });
    }
    if (path === '/auth/v1/user') {
      assert.equal(token, 'Bearer proof');
      assert.equal(opts.method, 'PUT');
      assert.deepEqual(payload, { current_password: 'fixture-current', password: 'fixture-after' });
      return state.accepted ? Response.json(user) : new Response(null, { status: 422 });
    }
    if (path === '/auth/v1/logout?scope=local') return new Response(null, { status: 204 });
    assert.equal(token, 'Bearer initial');
    if (path === '/rest/v1/my_stand?select=id') return Response.json([{ id: 'fixture' }]);
    if (path === '/rest/v1/stands?select=*&id=eq.fixture') return Response.json([state.row]);
    if (path === '/rest/v1/rpc/set_item_price') {
      if (state.conflict) return new Response(null, { status: 409 });
      if (state.accepted && !state.ignore) state.row.items[0].price = payload.p_price;
    } else if (path === '/rest/v1/rpc/set_special_hours') {
      if (state.accepted && !state.ignore) Object.assign(state.row, schedulePatch(state.row, {
        day: payload.p_day, mode: payload.p_mode, opens: payload.p_opens, closes: payload.p_closes
      }));
    } else throw Error('Unexpected request');
    return Response.json(state.accepted);
  });
  const api = await import('../web/data.js?ownerEdits=' + encodeURIComponent(t.name));
  const login = () => api.login(user.email, 'fixture-current');
  return { api, state, login };
}

test('Only valid, signed-in edits reach the two scoped RPCs. Rejections and failed readbacks stay failures.', async t => {
  const { api, state, login } = await setup(t);
  const write = () => api.setItemPrice('fixture', price);
  await assert.rejects(write);
  await assert.rejects(api.setSpecialHours('fixture', overnight));
  assert.equal(state.requests.length, 0);
  await login();
  const before = state.requests.length;
  for (const fields of [{ price: 0 }, { expected: -1 }, { price: 1e6 }, { item: null }, { price: '12' }]) {
    await assert.rejects(api.setItemPrice('fixture', { ...price, ...fields }));
  }
  await assert.rejects(api.setSpecialHours('fixture', { ...closed, closes: '19:00' }));
  assert.equal(state.requests.length, before);
  state.conflict = true;
  await assert.rejects(write, { status: 409 });
  state.conflict = false;
  state.accepted = false;
  await assert.rejects(write);
  state.accepted = true;
  state.ignore = true;
  await assert.rejects(write);
  await assert.rejects(api.setSpecialHours('fixture', overnight));
  state.ignore = false;
  assert.equal((await write()).items[0].price, 83);
  assert.deepEqual(state.requests.at(-3).payload, { p_id: 'fixture', p_item: 'pastor', p_expected: 75, p_price: 83 });
  assert.deepEqual((await api.setSpecialHours('fixture', overnight)).specialHours, [overnight]);
  assert.deepEqual((await api.setSpecialHours('fixture', closed)).specialHours, [overnight, closed]);
  assert.deepEqual((await api.setSpecialHours('fixture', clear)).specialHours, [overnight]);
  assert.deepEqual(state.requests.at(-3).payload, {
    p_id: 'fixture', p_day: closed.day, p_mode: 'clear', p_opens: null, p_closes: null
  });
  assert.equal(state.requests.filter(x => x.path.includes('/rpc/')).every(x => x.method === 'POST'), true);
  assert.equal(state.row.until, stand.until);
  assert.equal(state.row.verifiedAt, stand.verifiedAt);
});

test('An expired owner session cannot start an edit or a password grant', async t => {
  const { api, state, login } = await setup(t);
  await login();
  t.mock.method(Date, 'now', () => now + 300000);
  const before = state.requests.length;
  await assert.rejects(api.setItemPrice('fixture', price), { status: 401 });
  await assert.rejects(api.setSpecialHours('fixture', closed), { status: 401 });
  await assert.rejects(api.changePassword('fixture-current', 'fixture-after'), { status: 401 });
  assert.equal(state.requests.length, before);
  assert.equal(await api.currentOwner(), null);
});

test('Password change verifies the current owner, retires the proof session and signs out after success', async t => {
  const { api, state, login } = await setup(t);
  const change = () => api.changePassword('fixture-current', 'fixture-after');
  const writes = () => state.requests.filter(r => r.method === 'PUT').length;
  await assert.rejects(change);
  await login();
  const before = state.requests.length;
  await assert.rejects(api.changePassword('fixture-current', 'short'));
  await assert.rejects(api.changePassword('fixture-current', 'fixture-current'));
  assert.equal(state.requests.length, before);
  state.wrong = true;
  await assert.rejects(change);
  state.wrong = false;
  state.mismatch = true;
  await assert.rejects(change);
  assert.equal(writes(), 0);
  assert.equal(state.requests.at(-1).token, 'Bearer proof');
  state.mismatch = false;
  state.accepted = false;
  await assert.rejects(change);
  assert.equal(state.requests.at(-1).path, '/auth/v1/logout?scope=local');
  assert.equal((await api.currentOwner()).id, 'fixture');
  state.accepted = true;
  await change();
  assert.equal(await api.currentOwner(), null);
  assert.equal(writes(), 2);
  assert.deepEqual(state.requests.slice(-2).map(r => r.token), ['Bearer initial', 'Bearer proof']);
  await assert.rejects(api.setItemPrice('fixture', price));
});
