// Offline tests for the same safe projection used by the three-step editor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankProfile, importMenuDraft, validateProfile } from '../web/profile-editor.js';

function filled() {
  const p = blankProfile();
  p.name = 'El Comal';
  p.hours.es = 'Martes a domingo · 18:00 a 23:00';
  p.landmark.es = 'Junto al parque';
  p.payments = ['cash', 'transfer'];
  const item = p.items[0];
  item.name.es = 'Orden de tacos';
  item.price = 75;
  item.meal = true;
  return p;
}

const worksheet = {
  format: 'hola-local-draft-1',
  profile: {
    id: 'local-el-maiz', name: 'El Maíz', kind: 'food', art: 'corn',
    tagline: { es: '', en: '' }, landmark: { es: 'Junto al parque', en: '' },
    hours: { es: 'Lun–Sáb 18:00–22:30', en: '' }, payments: ['cash'], mapsUrl: '', whatsapp: '',
    items: [{ id: 'item-1', name: { es: 'Elote', en: 'Corn' }, detail: { es: '1 pieza', en: '' }, price: '35', meal: false }]
  }
};

test('A blank draft has fresh IDs, no invented prices, contacts, payment methods or hours', () => {
  const a = blankProfile(), b = blankProfile();
  assert.match(a.id, /^local-[0-9a-f]{12}$/);
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.items[0].id, b.items[0].id);
  assert.deepEqual([a.mapsUrl, a.whatsapp, a.items[0].price, a.payments, a.hours.es], [null, null, '', [], '']);
  const es = validateProfile(a), en = validateProfile(a, 'en');
  assert.equal(es.profile, null);
  assert.deepEqual(es.errors.map(e => e.field), ['name', 'landmark.es', 'hours.es', 'payments', 'items.0.name.es', 'items.0.price']);
  assert.notEqual(es.errors[0].message, en.errors[0].message);
  assert.deepEqual(es.errors.map(e => e.step), [1, 1, 1, 1, 2, 2]);
});

test('Ready profiles preserve identity and order, supply missing translations and contain only public fields', () => {
  const p = filled();
  p.id = 'existing-76';
  p.items[0].id = 'first_1';
  p.name = '  Un nombre nuevo  ';
  p.items[0].detail.es = '3 tacos';
  p.landmark.en = 'Beside the park';
  p.items.unshift({ ...structuredClone(p.items[0]), id: 'second-2', price: '105', meal: false });
  Object.assign(p, { status:'open', verifiedAt:'2027-01-01', specialHours:[], userId:'private' });
  p.items[0].privateCost = 1;
  p.hours.privateNote = 'Never public';
  const source = structuredClone(p);
  const { profile, errors } = validateProfile(p, 'en');
  assert.deepEqual(errors, []);
  assert.deepEqual(p, source);
  assert.deepEqual(Object.keys(profile).sort(), Object.keys(blankProfile()).sort());
  assert.deepEqual(Object.keys(profile.items[0]).sort(), ['detail','id','meal','name','price']);
  assert.equal(profile.id, 'existing-76');
  assert.equal(profile.name, 'Un nombre nuevo');
  assert.equal(profile.landmark.en, 'Beside the park');
  assert.deepEqual(profile.hours, { es:p.hours.es, en:p.hours.es });
  assert.deepEqual(profile.items.map(i => [i.id, i.price, i.meal]), [['second-2', 105, false], ['first_1', 75, true]]);
  assert.equal(profile.items[0].name.en, 'Orden de tacos');
  assert.equal(profile.items[0].detail.en, '3 tacos');
  assert.equal(profile.tagline.en, 'Menu and prices');
  profile.items[0].name.es = 'Draft edit';
  assert.deepEqual(p, source);
});

test('The service category never participates in meal estimates and gets neutral copy', () => {
  const p = filled();
  p.kind = 'laundry';
  p.art = 'wash';
  p.items[0].name.es = 'Lavado';
  const { profile } = validateProfile(p);
  assert.equal(profile.items[0].meal, false);
  assert.match(profile.items[0].detail.en, /priced/);
  assert.match(profile.tagline.es, /Servicios/);
  assert.equal(p.items[0].meal, true);
});

test('Price checks never turn decimal, negative or overlong text into another price', () => {
  const p = filled();
  for (const price of [0, -1, 1000000, 55.5, NaN, Infinity, null, false, {}, '', '01', '+20', '-35', '18.50', '18,50', '2e1', '1234567', '４']) {
    p.items[0].price = price;
    const result = validateProfile(p);
    assert.equal(result.profile, null);
    assert.equal(result.errors[0].field, 'items.0.price');
  }
  for (const price of [1, 999999, ' 88 ']) {
    p.items[0].price = price;
    assert.equal(validateProfile(p).profile.items[0].price, Number(price));
  }
});

test('Public contact values use the shared profile URL and phone formats', () => {
  const p = filled();
  p.whatsapp = '+52 (984) 000-0000';
  for (const url of [
    'https://maps.apple.com/?q=Playa', 'https://www.google.com/maps/place/Playa',
    'https://google.com/maps?q=Playa', 'https://maps.google.com/?q=Playa',
    'https://maps.google.com/maps?q=Playa', 'https://maps.app.goo.gl/Example'
  ]) {
    const { profile } = validateProfile({ ...p, mapsUrl:url });
    assert.equal(profile.mapsUrl, url);
    assert.equal(profile.whatsapp, '529840000000');
  }
  for (const url of ['http://maps.apple.com/?q=Playa', 'https://www.google.com/search?q=Playa',
    'https://maps.google.com/other', 'https://maps.apple.com.example.invalid/?q=Playa',
    'https://maps.apple.com:443/?q=Playa', 'https://google.com/maps/../search',
    'https://maps.apple.com/?q=a b', 'https://maps.app.goo.gl/' + 'a'.repeat(1024)]) {
    assert.equal(validateProfile({ ...p, mapsUrl:url }).errors[0]?.field, 'mapsUrl');
  }
  for (const whatsapp of ['001234567890', '+52', '+1+2025550111', '1234567890123456', 'abc12345678', 529840000000]) {
    assert.equal(validateProfile({ ...p, whatsapp }).errors[0]?.field, 'whatsapp');
  }
  assert.equal(validateProfile({ ...p, whatsapp:'   ' }).profile.whatsapp, null);
});

test('Identifiers, bilingual length, control characters and counts respect the SQL profile bounds', () => {
  const p = filled();
  for (const patch of [{ id:'demo-test' }, { id:'a'.repeat(65) }, { id:'A_a' }, { art:'photo' },
    { kind:'other' }, { payments:['cash','cash'] }, { payments:['other'] }, { payments:[] }, { items:[] },
    { name:'🌽'.repeat(121) }, { hours:{ es:'a'.repeat(361) } }, { tagline:{ es:'x', en:'a'.repeat(361) } },
    { name:'foo\u0000bar' }, { name:'foo\u202ebar' }, { name:'\ud800' }]) {
    assert.equal(validateProfile({ ...p, ...patch }).profile, null);
  }
  p.name = '🌽'.repeat(120);
  p.hours.es = 'á'.repeat(360);
  assert.ok(validateProfile(p).profile);
  const items = Array.from({ length:60 }, (_,i) => ({ ...p.items[0], id:'menu_' + i }));
  assert.equal(validateProfile({ ...p, items }).profile.items.length, 60);
  assert.equal(validateProfile({ ...p, items:[...items, { ...items[0], id:'more' }] }).profile, null);
  assert.equal(validateProfile({ ...p, items:[items[0], items[0]] }).profile, null);
  assert.equal(validateProfile({ ...p, items:[{ ...items[0], id:'-bad' }] }).profile, null);
});

test('UTF-8 payload size includes the spaces in PostgreSQL jsonb output', () => {
  const p = filled();
  p.items = Array.from({ length:60 }, (_,i) => ({
    ...p.items[0], id:'item-' + i, detail:{ es:'á'.repeat(230), en:'' }
  }));
  const baseline = validateProfile(p).profile;
  assert.ok(baseline);
  // An independent serializer with the same separators as the database.
  function jsonb(v) {
    if (Array.isArray(v)) return '[' + v.map(jsonb).join(', ') + ']';
    if (v && typeof v === 'object') return '{' + Object.entries(v).map(([k,x]) => JSON.stringify(k) + ': ' + jsonb(x)).join(', ') + '}';
    return JSON.stringify(v);
  }
  let left = 65536 - Buffer.byteLength(jsonb(baseline));
  for (const item of p.items) {
    const extra = Math.min(120, Math.floor(left / 2));
    item.detail.es += 'X'.repeat(extra);
    left -= extra * 2;
  }
  p.name += 'Z'.repeat(left);
  const ready = validateProfile(p).profile;
  assert.equal(Buffer.byteLength(jsonb(ready)), 65536);
  p.name += 'X';
  assert.equal(validateProfile(p).errors[0].field, 'items');
});

test('Menu maker JSON is imported only as a draft with fresh item identifiers', () => {
  const next = importMenuDraft(JSON.stringify(worksheet), 'local-abcdef012345');
  assert.equal(next.id, 'local-abcdef012345');
  assert.notEqual(next.items[0].id, worksheet.profile.items[0].id);
  assert.equal(next.items[0].price, 35);
  assert.equal(next.items[0].name.en, 'Corn');
  assert.equal(next.whatsapp, null);
  assert.equal(next.mapsUrl, null);
  assert.ok(validateProfile(next).profile);
  const partial = structuredClone(worksheet);
  partial.profile.items[0].price = '';
  const incomplete = importMenuDraft(JSON.stringify(partial));
  assert.equal(incomplete.items[0].price, '');
  assert.match(incomplete.id, /^local-[0-9a-f]{12}$/);
  assert.equal(validateProfile(incomplete).profile, null);
});

test('Draft import rejects unrelated files, metadata, untrusted IDs and unsupported public details', () => {
  for (const change of [x => { x.format = 'other'; }, x => { x.approved = true; },
    x => { x.profile.whatsapp = '529840000000'; }, x => { x.profile.status = 'open'; },
    x => { x.profile.items[0].id = 'existing'; }, x => { x.profile.id = 'demo-sol'; },
    x => { x.profile.items[0].price = '10.90'; }, x => { x.profile.items[0].meal = true; },
    x => { x.profile.items[0].name.en = 'x'.repeat(49); }, x => { x.profile.items = []; }]) {
    const data = structuredClone(worksheet);
    change(data);
    assert.throws(() => importMenuDraft(JSON.stringify(data)));
  }
  for (const input of ['', '{', '[]', 'null', ' '.repeat(65536) + JSON.stringify(worksheet)]) {
    assert.throws(() => importMenuDraft(input));
  }
});
