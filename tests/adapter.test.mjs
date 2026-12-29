// Node's built-in runner, fetch stub and clock keep this suite offline and credential-free.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const samples = JSON.parse(readFileSync(new URL('../web/demo.json', import.meta.url)));
const day = 86400000;
const start = 1800000000000;
const iso = offset => new Date(start + offset).toISOString();
const fixture = {
  ...samples[0], id: 'fixture', name: 'Test stand', verifiedAt: iso(-day),
  updatedAt: iso(-1000), until: iso(3600000), unavailable: ['pastor'],
  whatsapp: '12025550123', mapsUrl: 'https://maps.apple.com/?q=fixture'
};
const email = 'owner@example.invalid';
const patch = { status: 'open', minutes: 60, unavailable: ['pastor'] };

async function setup(t) {
  const state = {
    clock: start, rows: [structuredClone(fixture)], ids: [{ id: 'fixture' }], requests: [],
    offline: false, unauthorized: false, accepted: true,
    config: { endpoint: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', publishableKey: 'sb_publishable_fixture' }
  };
  t.mock.method(Date, 'now', () => state.clock);
  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    state.requests.push({ url, opts });
    if (url === './config.json') return Response.json(state.config);
    // Even a mistakenly populated example must never expose a contact.
    if (url === './demo.json') return Response.json(samples.map(row => ({
      ...row, whatsapp: fixture.whatsapp, mapsUrl: fixture.mapsUrl
    })));
    if (state.offline) throw Error('Offline fixture');
    const path = url.slice(state.config.endpoint.length);
    if (path === '/rest/v1/stands?select=*&order=id.asc') return Response.json(state.rows);
    if (path === '/auth/v1/token?grant_type=password') {
      return Response.json({ access_token: 'test-only', expires_in: 600 });
    }
    if (state.unauthorized) return new Response(null, { status: 401 });
    if (path === '/rest/v1/my_stand?select=id') return Response.json(state.ids);
    if (path.startsWith('/rest/v1/stands?select=*&id=eq.')) return Response.json(state.rows);
    if (path === '/auth/v1/logout?scope=local') return new Response(null, { status: 204 });
    if (path === '/rest/v1/rpc/set_stand_status') {
      const body = JSON.parse(opts.body);
      if (state.accepted) Object.assign(state.rows[0], { status: body.p_status, unavailable: body.p_unavailable });
      return Response.json(state.accepted);
    }
    if (path === '/rest/v1/rpc/withdraw_stand') {
      if (state.accepted) state.rows = [];
      return Response.json(state.accepted);
    }
    throw Error('Unexpected adapter request');
  });
  // Each test gets its own module session, configuration and previous-feed cache.
  const api = await import('../web/data.js?case=' + encodeURIComponent(t.name));
  return { api, state };
}

test('Forced examples never touch Supabase or reset their status timer on refresh', async t => {
  const { api, state } = await setup(t);
  const first = await api.loadFeed(true);
  assert.ok(first.demo && !first.offline);
  assert.ok(first.stands.every(s => !s.whatsapp && !s.mapsUrl));
  state.clock += 60000;
  const next = await api.loadFeed(true);
  assert.equal(next.stands[0].until, first.stands[0].until);
  assert.deepEqual(state.requests.map(r => r.url), ['./demo.json', './demo.json']);
});

test('Public rows exclude examples and stale listings, then lose contact and status offline', async t => {
  const { api, state } = await setup(t);
  state.rows.push({ ...fixture, id: 'old', verifiedAt: iso(-30 * day) },
    { ...fixture, id: 'demo-trap' }, { ...fixture, id: 'undated', verifiedAt: null });
  const live = await api.loadFeed();
  assert.deepEqual(live.stands.map(s => s.id), ['fixture']);
  assert.ok(!live.demo && !live.offline);
  const { opts } = state.requests.at(-1);
  assert.equal(opts.headers.Authorization, undefined);
  assert.equal(opts.credentials, 'omit');
  assert.equal(opts.referrerPolicy, 'no-referrer');
  assert.equal(opts.redirect, 'error');
  state.offline = true;
  const previous = await api.loadFeed();
  assert.ok(previous.offline && !previous.demo);
  assert.deepEqual(previous.stands, [{ ...fixture, status: 'unknown', until: null,
    updatedAt: null, unavailable: [], whatsapp: null, mapsUrl: null }]);
  state.clock += 30 * day;
  assert.deepEqual((await api.loadFeed()).stands, []);
});

test('Untrusted configuration cannot redirect requests with owner credentials', async t => {
  const { api, state } = await setup(t);
  state.config.endpoint = 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co.invalid';
  await assert.rejects(api.login(email, 'fixture-only'));
  assert.deepEqual(state.requests.map(r => r.url), ['./config.json']);
});

test('Login needs one assigned, current business. Rejected and expired sessions cannot write.', async t => {
  const { api, state } = await setup(t);
  for (const ids of [[], [{ id: fixture.id }, { id: 'other' }], [{ id: 'other' }]]) {
    state.ids = ids;
    await assert.rejects(api.login(email, 'fixture-only'));
    assert.equal(await api.currentOwner(), null);
  }
  state.ids = [{ id: fixture.id }];
  assert.equal((await api.login(email, 'fixture-only')).id, fixture.id);
  state.unauthorized = true;
  await assert.rejects(api.currentOwner());
  assert.equal(await api.currentOwner(), null);
  state.unauthorized = false;
  await api.login(email, 'fixture-only');
  state.clock += 600000;
  const before = state.requests.length;
  await assert.rejects(api.updateStand(fixture.id, patch));
  await assert.rejects(api.withdraw(fixture.id));
  assert.equal(state.requests.length, before);
});

test('Updates validate time and status, clear unavailable items during rain and verify the owner', async t => {
  const { api, state } = await setup(t);
  await api.login(email, 'fixture-only');
  const before = state.requests.length;
  for (const bad of [{ minutes: 20 }, { status: 'unknown' }, { unavailable: null }]) {
    await assert.rejects(api.updateStand(fixture.id, { ...patch, ...bad }));
  }
  assert.equal(state.requests.length, before);
  const updated = await api.updateStand(fixture.id, { ...patch, status: 'rain' });
  assert.equal(updated.status, 'rain');
  assert.deepEqual(updated.unavailable, []);
  const { opts } = state.requests[before];
  assert.equal(opts.method, 'POST');
  assert.equal(opts.headers.Authorization, 'Bearer test-only');
  assert.deepEqual(JSON.parse(opts.body), {
    p_id: 'fixture', p_status: 'rain', p_minutes: 60, p_unavailable: []
  });
  state.accepted = false;
  await assert.rejects(api.updateStand(fixture.id, patch));
  state.accepted = true;
  state.ids = [];
  await assert.rejects(api.updateStand(fixture.id, patch));
});

test('Only successful withdrawal removes cached entries and signs the owner out', async t => {
  const { api, state } = await setup(t);
  await api.loadFeed();
  await api.login(email, 'fixture-only');
  state.accepted = false;
  await assert.rejects(api.withdraw(fixture.id));
  assert.equal((await api.currentOwner()).id, fixture.id);
  state.accepted = true;
  await api.withdraw(fixture.id);
  assert.equal(await api.currentOwner(), null);
  assert.match(state.requests.at(-1).url, /logout\?scope=local$/);
  state.offline = true;
  const offline = await api.loadFeed();
  assert.ok(offline.offline && offline.demo);
  assert.ok(!offline.stands.some(s => s.id === fixture.id));
  state.offline = false;
  const empty = await api.loadFeed();
  assert.ok(empty.demo && !empty.offline);
});
