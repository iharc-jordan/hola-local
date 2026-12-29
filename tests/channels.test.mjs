import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDelivery } from '../web/delivery.js';
import { channelChanges, publicOrderLink, orderText, practiceExamples, practiceLinks } from '../web/channels.js';
import { selectedMenu, whatsappLink } from '../web/logic.js';

// Only strings and local objects. These fixtures never follow a link.
const store = '/store/dona-pina/ABCdef_123456789';
const uber = 'https://www.ubereats.com/mx' + store;
const rappi = 'https://www.rappi.com.mx/restaurantes/123456-local-de-prueba';
const none = { uberEats: null, rappi: null };
const both = { uberEats: uber, rappi };
const profile = { id: 'stand-1', kind: 'food', items: [{ name: { es: 'Taco de pollo', en: 'Chicken taco' } }] };
const origin = 'https://site.invalid';
const listing = origin + '/?stand=stand-1';

test('Full restaurant links normalize to HTTPS storefronts without tracking or fragments', () => {
  for (const locale of ['/mx', '/mx-en', '']) {
    for (const host of ['ubereats.com', 'www.ubereats.com']) {
      const raw = '  https://' + host + locale + store + '/?address=private&ref=test#campaign  ';
      assert.equal(cleanDelivery(raw, 'uberEats'), 'https://www.ubereats.com' + locale + store);
    }
  }
  assert.equal(cleanDelivery(uber.replace('pina', 'piña'), 'uberEats'), uber.replace('pina', 'pi%C3%B1a'));
  assert.equal(cleanDelivery(rappi.replace('www.', '') + '/?utm_source=x#ref', 'rappi'), rappi);
  assert.equal(cleanDelivery(rappi, 'uberEats'), null);
  assert.equal(cleanDelivery(uber, 'rappi'), null);
});

test('No ride, redirect, short, account, ambiguous or third-party URL is accepted', () => {
  for (const url of [
    undefined, 42, {}, null, '', 'javascript:alert(1)', 'https://www.uber.com/mx/es/ride/',
    'https://ubereats.app.link/xyz', 'https://www.ubereats.com/mx/account', 'https://rappi.com.mx/tiendas/12345-foo',
    'https://www.rappi.com.mx/restaurantes/slug', 'https://www.ubereats.com/mx/store/one/short',
    'https://www.ubereats.com/mx/store/one/abcdefghijk/redirect',
    ...[uber, rappi].flatMap(url => [
      url.replace('https:', 'http:'), url.replace('www.', 'bad@www.'),
      url.replace('www.', 'attacker.invalid/'), url.replace('www.', 'another.'),
      url.replace('www.', 'www.example.invalid/?a='), url.replace('.com', '.com.attacker.invalid'),
      url.replace(new URL(url).host, new URL(url).host + ':443'), url.replace('.com', '.com:3000'),
      url.replace(new URL(url).pathname, '/x/..' + new URL(url).pathname),
      url.replace('-', '%2F'), url.replace('-', '%5C'), url.replace('-', '%00'), url.replace('-', '%2e')
    ])
  ]) {
    assert.equal(cleanDelivery(url, 'uberEats'), null, String(url));
    assert.equal(cleanDelivery(url, 'rappi'), null, String(url));
  }
});

test('Fictional practice storefronts match both real restaurant URL formats without contacting a service', t => {
  const network = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected request'));
  const examples = practiceLinks(practiceExamples);
  assert.deepEqual(examples.map(result => result.kind), ['uberEats', 'rappi']);
  for (const result of examples) {
    assert.equal(result.address, practiceExamples[result.kind]);
    assert.equal(result.address, cleanDelivery(result.address, result.kind));
    assert.match(result.address, /ejemplo-hola-local/);
    assert.equal(result.invalid, false);
    assert.equal(result.stripped, false);
  }
  assert.equal(network.mock.callCount(), 0);
});

test('Practice only previews valid services, strips private tracking and can clear either provider independently', () => {
  const raw = Object.freeze({ uberEats: uber + '?address=private#ref', rappi: rappi + '#private', extra: 'private' });
  const bothValid = practiceLinks(raw);
  assert.deepEqual(bothValid, [
    { kind: 'uberEats', address: uber, invalid: false, stripped: true },
    { kind: 'rappi', address: rappi, invalid: false, stripped: true }
  ]);
  assert.doesNotMatch(JSON.stringify(bothValid), /private|[?#]/);
  const one = practiceLinks({ ...raw, uberEats: '  ' });
  assert.deepEqual(one[0], { kind: 'uberEats', address: null, invalid: false, stripped: false });
  assert.deepEqual(one[1], bothValid[1]);
  assert.deepEqual(practiceLinks({ rappi: '' }), practiceLinks());
  assert.deepEqual(practiceLinks(null), practiceLinks(none));
  assert.deepEqual(practiceLinks().map(result => result.address), [null, null]);
});

test('A practice preview rejects rides, swapped services, short links and malformed URLs without echoing bad input', () => {
  for (const value of ['https://www.uber.com/mx/es/ride/', 'https://ubereats.app.link/xyz',
    'https://demo.invalid/private?personal=1', 'javascript:alert(1)', 123, {}]) {
    const result = practiceLinks({ uberEats: value, rappi });
    assert.deepEqual(result[0], { kind: 'uberEats', address: null, invalid: true, stripped: false });
    assert.equal(result[1].address, rappi);
    assert.equal(result[1].invalid, false);
    assert.doesNotMatch(JSON.stringify(result), /private|personal|alert/);
  }
  assert.ok(practiceLinks({ uberEats: rappi, rappi: uber }).every(result => result.invalid && !result.address));
});

test('Owner publication requires consent for new or replaced links and forwards only canonical fields', () => {
  const input = { uberEats: uber + '?address=private', rappi: rappi + '#tracking', note: 'private' };
  assert.deepEqual(channelChanges(null, input, true), {
    next: both, invalid: [], changed: ['uberEats', 'rappi'], needsConsent: true
  });
  assert.deepEqual(channelChanges(both, input, true), {
    next: both, invalid: [], changed: [], needsConsent: false
  });
  assert.equal(channelChanges(both, { ...both, uberEats: uber + '2' }, true).needsConsent, true);
  assert.deepEqual(channelChanges(both, { uberEats: rappi, rappi: uber }, true).invalid, ['uberEats', 'rappi']);
  assert.deepEqual(channelChanges(both, { uberEats: false }, true).invalid, ['uberEats', 'rappi']);
});

test('A hidden owner can keep or remove individual links without permission to publish new ones', () => {
  const removed = channelChanges(both, { uberEats: '  ', rappi }, false);
  assert.deepEqual(removed, { next: { uberEats: null, rappi }, invalid: [], changed: ['uberEats'], needsConsent: false });
  assert.deepEqual(channelChanges(both, none, false), {
    next: none, invalid: [], changed: ['uberEats', 'rappi'], needsConsent: false
  });
  assert.equal(channelChanges(both, none, true).needsConsent, false);
  assert.deepEqual(channelChanges(none, both, false).invalid, ['uberEats', 'rappi']);
  assert.deepEqual(channelChanges(both, { ...both, rappi: rappi + '2' }, false).invalid, ['rappi']);
});

test('Sharing rebuilds a public language link and cannot include management tokens or unsaved data', () => {
  assert.equal(publicOrderLink(profile, listing + '&lang=es&owner=1#claim=secret', 'en', origin),
    listing + '&lang=en');
  assert.equal(publicOrderLink(profile, undefined, 'es', origin), listing + '&lang=es');
  const publicSite = 'https://hola-local-playa.vercel.app/?stand=stand-1';
  assert.equal(publicOrderLink(profile, publicSite, 'es', origin), publicSite + '&lang=es');
  for (const url of [null, origin + '/manage.html?stand=stand-1', origin + '/?stand=stand-2',
    'https://other.invalid/?stand=stand-1', listing.replace('https:', 'http:'),
    listing.replace('https://', 'https://user@'), 'invalid']) {
    assert.equal(publicOrderLink(profile, url, 'en', origin), null);
  }
  for (const patch of [{ practice: true }, { state: 'withdrawn' }, { state: 'expired' },
    { id: 'demo-test' }, { id: 'stand-1&owner=1' }]) {
    assert.equal(publicOrderLink({ ...profile, ...patch }, undefined, 'es', origin), null);
  }
});

test('A private bilingual inquiry covers pickup and price, and replies contain no customer information', () => {
  const account = { ...profile, whatsapp: '12025550123' };
  assert.match(orderText(account, 'preview', 'es'), /recoger[\s\S]*1 × Taco de pollo[\s\S]*el total y a qué hora/);
  assert.match(orderText(account, 'preview', 'en'), /1 × Chicken taco[\s\S]*the total and pickup time/);
  assert.match(orderText({ kind: 'laundry' }, 'preview', 'es'), /recoger mi ropa/);
  for (const mode of ['availability', 'ready', 'unavailable']) {
    const es = orderText(account, mode, 'es'), en = orderText(account, mode, 'en');
    assert.notEqual(es, en);
    assert.doesNotMatch(es + en, /12025550123|https:|Chicken taco|Taco de pollo/);
  }
});

test('A changed or removed restaurant link invalidates the prior handoff screen', () => {
  const stand = { ...profile, channels: both, whatsapp: '12025550123' };
  const feed = { stands: [stand], demo: false, offline: false };
  const current = selectedMenu(feed, stand.id);
  for (const channels of [null, none, { ...both, uberEats: uber + 'x' }, { ...both, rappi: null }]) {
    assert.notEqual(selectedMenu({ ...feed, stands: [{ ...stand, channels }] }, stand.id), current);
  }
  const message = orderText(stand, 'preview', 'es');
  const draft = new URL(whatsappLink(stand, feed, message));
  assert.equal(draft.origin, 'https://wa.me');
  assert.equal(draft.searchParams.get('text'), message);
  assert.equal(whatsappLink(stand, { ...feed, demo: true }, message), null);
  assert.equal(whatsappLink(stand, { ...feed, offline: true }, message), null);
});

test('Browser and server use identical restaurant URL rules', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = path => readFile(new URL(path, import.meta.url), 'utf8');
  assert.equal(await read('../web/delivery.js'), await read('../supabase/functions/market-desk/delivery.mjs'));
});
