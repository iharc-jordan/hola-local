import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { assetIndex, files } from '../tools/offline-assets.mjs';

const origin = 'https://pilot.invalid';
const bytes = path => readFileSync(new URL('../web/' + (path === '/' ? 'index.html' : path.substring(1)), import.meta.url));
const source = path => bytes(path).toString('utf8');
const index = source('/offline-assets.js');

function simulate() {
  const handlers = {}, deleted = [], network = [], store = new Map();
  const cache = {
    async addAll(list) { for (const request of list) store.set(request.url, request); },
    async keys() { return [...store.values()]; }
  };
  let current, claimed = false;
  const caches = {
    async open(name) { current = name; return cache; },
    async has(name) { return name === current; },
    async keys() { return ['another-cache', current, 'hola-local.tools.old']; },
    async delete(name) { deleted.push(name); },
    async match(url, options) { assert.equal(options.cacheName, current); return store.has(url) ? 'cached ' + url : undefined; }
  };
  const env = {
    Request, URL, AbortController, setTimeout, clearTimeout, caches,
    fetch: async req => { network.push(req.url); throw Error('No connection'); },
    self: { location: { origin }, clients: { async claim() { claimed = true; } },
      addEventListener: (key, value) => { handlers[key] = value; } }
  };
  const worker = source('/offline-worker.js');
  assert.ok(worker.includes("importScripts('./offline-assets.js')"));
  runInNewContext(worker.replace("importScripts('./offline-assets.js');", () => index), env);
  const handle = async (key, event = {}) => {
    let result;
    handlers[key]({ ...event, waitUntil(x) { result = x; }, respondWith(x) { result = x; } });
    return result;
  };
  const visit = (path, options = {}) => handle('fetch', {
    request: { mode: 'navigate', method: 'GET', headers: new Headers(), url: new URL(path, origin).href, ...options }
  });
  async function status() {
    let reply;
    await handle('message', { data: 'hola-local.check-tools', ports: [{ postMessage: ok => { reply = ok; } }] });
    return reply;
  }
  return { env, handle, status, visit, store, network, deleted, claimed: () => claimed };
}

test('Offline tools have a current integrity index and fit the promised size', () => {
  assert.equal(index, assetIndex(), 'Run node tools/offline-assets.mjs after editing static files');
  assert.equal(new Set(files).size, files.length);
  assert.ok(files.reduce((n, path) => n + bytes(path).length, 0) + index.length + bytes('/offline-worker.js').length < 2_000_000);
  assert.ok(files.every(path => !/(demo|config|session|\.json|\.well-known|\/data\.js|\?)/i.test(path)));
  for (const path of files.filter(path => path.endsWith('.js'))) {
    for (const match of source(path).matchAll(/from '\.(\/[^']+\.js)'/g)) {
      assert.ok(files.includes(match[1]), path + ' requires ' + match[1]);
    }
  }
  const manifest = JSON.parse(source('/manifest.webmanifest'));
  assert.equal(manifest.start_url, '/?counter=1&home=1');
  assert.equal(manifest.scope, '/');
  for (const icon of manifest.icons) {
    const iconFile = bytes(icon.src);
    assert.equal(iconFile.readUInt32BE(16) + 'x' + iconFile.readUInt32BE(20), icon.sizes);
  }
});

test('Installation fetches a fixed, credential-free set and reports incomplete storage honestly', async () => {
  const s = simulate();
  assert.equal(await s.status(), false);
  await s.handle('install');
  assert.deepEqual([...s.store.keys()], files.map(p => origin + p));
  for (const request of s.store.values()) {
    assert.equal(request.credentials, 'omit');
    assert.equal(request.redirect, 'error');
    assert.equal(request.cache, 'no-store');
    assert.match(request.integrity, /^sha256-[A-Za-z0-9+/]{43}=$/);
  }
  await s.handle('activate');
  assert.equal(s.claimed(), true);
  assert.deepEqual(s.deleted, ['hola-local.tools.old']);
  assert.equal(await s.status(), true);
  s.store.delete(origin + '/counter.js');
  assert.equal(await s.status(), false);
});

test('Both languages, the installed counter and the blank editor reopen without service', async () => {
  const s = simulate();
  await s.handle('install');
  for (const path of ['/?counter=1', '/?lang=en&counter=1', '/?counter=1&lang=es', '/?counter=1&home=1']) {
    assert.equal(await s.visit(path), 'cached ' + origin + '/');
  }
  for (const path of ['/menu.html', '/menu.html?lang=es', '/menu.html?lang=en']) {
    assert.equal(await s.visit(path), 'cached ' + origin + '/menu.html');
  }
  assert.equal(await s.visit('/art/tacos.png', { mode: 'no-cors' }), 'cached ' + origin + '/art/tacos.png');
  const response = { status: 200, body: 'new document' };
  s.env.fetch = async () => response;
  assert.equal(await s.visit('/?counter=1'), response);
  s.env.fetch = async () => ({ status: 503 });
  assert.equal(await s.visit('/?counter=1'), 'cached ' + origin + '/');
  assert.deepEqual([...s.store.keys()], files.map(p => origin + p));
});

test('Worker never handles live listings, owner access, authenticated requests or arbitrary links', async () => {
  const s = simulate();
  await s.handle('install');
  for (const path of ['/', '/?lang=es', '/?owner=1', '/?welcome=1', '/?stand=cocina', '/?counter=1&stand=cocina',
    '/?counter=1&owner=1', '/?counter=1&token=x', '/menu.html?private=value', '/?counter=0', '/?counter=1&counter=1',
    '/?counter=1&lang=other', '/?counter=1&home=no', '/config.json', '/data.js', '/demo.json', '/app.js?name=x',
    '/manage.html', '/manage.html?lang=es#claim=example', '/manage.js', '/sales.js', '/trial.js', '/channels.js',
    '/profile-editor.js', '/api/desk', '/functions/v1/market-desk', '/auth/v1/user', '/rest/v1/stands', 'https://unrelated.invalid/app.js', 'https://example.supabase.co/rest/v1/stands']) {
    assert.equal(await s.visit(path), undefined, path);
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(await s.visit('/?counter=1', { method }), undefined);
  assert.equal(await s.visit('/api/desk', { method: 'POST' }), undefined);
  for (const key of ['Authorization', 'Range', 'apikey']) {
    assert.equal(await s.visit('/style.css', { headers: new Headers({ [key]: 'test' }) }), undefined);
  }
  assert.equal(await s.visit('/?counter=1', { mode: 'cors' }), undefined);
  assert.equal(s.network.length, 0);
});
