// These tests exercise only public reads against local responses.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const examples = JSON.parse(readFileSync(new URL('../web/demo.json', import.meta.url)));
const start = Date.parse('2026-12-29T21:00:00Z');
const stand = { ...examples[0], id: 'corner-3', name: 'Fixture', verifiedAt: new Date(start).toISOString(),
  whatsapp: '12025550123', mapsUrl: 'https://maps.apple.com/?q=Fixture' };

async function setup(t) {
  const config = { endpoint: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', publishableKey: 'sb_publishable_test' };
  const state = { rows: [structuredClone(stand)], calls: [], now: start, offline: false, pause: null };
  t.mock.method(Date, 'now', () => state.now);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    state.calls.push({ url, options });
    if (url === './config.json') return Response.json(config);
    if (url === './demo.json') return Response.json(examples);
    if (state.offline) throw Error('Offline');
    const result = Response.json(state.rows);
    const delay = state.pause;
    state.pause = null;
    if (delay) await delay;
    return result;
  });
  return { state, api: await import('../web/data.js?refresh=' + encodeURIComponent(t.name)) };
}

test('Detail checks request a single public business without owner credentials or basket contents', async t => {
  const { api, state } = await setup(t);
  assert.deepEqual(await api.loadStand(stand.id), stand);
  assert.equal(state.calls.length, 2);
  const { url, options } = state.calls[1];
  assert.equal(new URL(url).pathname, '/rest/v1/stands');
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams), { select: '*', id: 'eq.corner-3', limit: '1' });
  assert.equal(options.method, 'GET');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.cache, 'no-store');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.headers.Authorization, undefined);
  assert.equal(options.body, undefined);
});

test('A targeted read never turns a withdrawn or expired business into an example or contact', async t => {
  const { api, state } = await setup(t);
  await api.loadFeed();
  state.rows = [];
  assert.equal(await api.loadStand(stand.id), null);
  state.rows = [stand];
  state.now += 30 * 86400000;
  assert.equal(await api.loadStand(stand.id), null);
  assert.equal(state.calls.some(call => call.url === './demo.json'), false);
  state.offline = true;
  await assert.rejects(api.loadStand(stand.id));
  const fallback = await api.loadFeed();
  assert.ok(fallback.offline && fallback.stands.every(item => item.id !== stand.id && !item.whatsapp));
});

test('Malformed, wrong and ambiguous results fail closed. Invalid or sample slugs make no request.', async t => {
  const { api, state } = await setup(t);
  for (const invalid of [null, false, '', 'demo-sol', 'bad space', 'a&select=*', 'a'.repeat(65)]) {
    await assert.rejects(api.loadStand(invalid));
  }
  assert.equal(state.calls.length, 0);
  for (const invalid of [null, {}, [null], [{ ...stand, id: 'other' }], [stand, stand], [{ ...stand, items: null }]]) {
    state.rows = invalid;
    await assert.rejects(api.loadStand(stand.id));
  }
});

test('Late responses cannot undo a price refresh in the offline copy. Offline contact and live status are stripped.', async t => {
  const { api, state } = await setup(t);
  await api.loadFeed();
  let finish;
  state.pause = new Promise(resolve => { finish = resolve; });
  const late = api.loadFeed();
  await new Promise(resolve => setImmediate(resolve));
  state.rows[0].items[0].price = 109;
  assert.equal((await api.loadStand(stand.id)).items[0].price, 109);
  finish();
  await late;
  state.offline = true;
  const offline = await api.loadFeed();
  const latest = offline.stands[0];
  assert.ok(offline.offline);
  assert.equal(latest.items[0].price, 109);
  assert.equal(latest.whatsapp, null);
  assert.equal(latest.mapsUrl, null);
  assert.equal(latest.status, 'unknown');
});
