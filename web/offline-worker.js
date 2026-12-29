// Optional offline copy. Only this fixed list of clean, versioned URLs enters the cache.
'use strict';
importScripts('./offline-assets.js');
const prefix = 'hola-local.tools.';
const cacheName = prefix + revision;
const origin = self.location.origin;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const requests = Object.entries(assets).map(([path, integrity]) =>
      new Request(origin + path, { cache: 'no-store', credentials: 'omit', redirect: 'error', integrity }));
    // Cache.addAll is atomic. Keep the working version if a deployment changes midway.
    await cache.addAll(requests);
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

function assetFor(request) {
  if (request.method !== 'GET' || request.headers.has('authorization') || request.headers.has('apikey') ||
      request.headers.has('range')) return null;
  const url = new URL(request.url);
  if (url.origin !== origin || !Object.hasOwn(assets, url.pathname)) return null;
  if (url.pathname !== '/' && url.pathname !== '/menu.html') return url.search ? null : url.pathname;
  if (request.mode !== 'navigate') return null;
  // Never replay a listing, the business portal or an arbitrary query as an offline page.
  const q = url.searchParams;
  const allowed = url.pathname === '/' ? ['counter', 'home', 'lang'] : ['lang'];
  for (const key of q.keys()) if (!allowed.includes(key) || q.getAll(key).length !== 1) return null;
  if (url.pathname === '/' && q.get('counter') !== '1') return null;
  if (q.has('home') && q.get('home') !== '1') return null;
  if (q.has('lang') && !['es', 'en'].includes(q.get('lang'))) return null;
  return url.pathname;
}

async function available(request, path) {
  // Prefer current files online. Never write runtime requests or responses into storage.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response.status < 500) return response;
    return (await caches.match(origin + path, { cacheName })) || response;
  } catch (error) {
    const cached = await caches.match(origin + path, { cacheName });
    if (cached) return cached;
    throw error;
  } finally { clearTimeout(timer); }
}

self.addEventListener('message', event => {
  if (event.data !== 'hola-local.check-tools' || !event.ports[0]) return;
  event.waitUntil((async () => {
    let complete = false;
    try {
      if (await caches.has(cacheName)) {
        const keys = await (await caches.open(cacheName)).keys();
        const urls = new Set(keys.map(request => request.url));
        complete = Object.keys(assets).every(path => urls.has(origin + path));
      }
    } finally { event.ports[0].postMessage(complete); }
  })());
});

self.addEventListener('fetch', event => {
  const path = assetFor(event.request);
  if (path) event.respondWith(available(event.request, path));
});
