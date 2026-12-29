import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatMXN, parseCents, reconcileSaleMenu, salesBasket, salesSession, salesWeek, shiftCSV } from '../web/sales.js';

const activeId = '00000000-0000-4000-8000-000000000001';
const version = '00000000-0000-4000-8000-000000000002';
const entryId = '00000000-0000-4000-8000-000000000003';
const requestId = '00000000-0000-4000-8000-000000000004';
const row = { id: entryId, amount: 7500, kind: 'sale', category: null, method: 'cash', voidedAt: null,
  createdAt: '2026-12-29T05:03:00Z', lines: [
    { item: 'item-1', name: 'Taco', price: 2500, quantity: 2 },
    { item: 'item-2', name: 'Agua', price: 2500, quantity: 1 }
  ] };
const shift = { id: activeId, version, openedAt: '2026-12-29T04:55:00Z', closedAt: null,
  entries: [row], opening: 500, sales: 7500, expenses: 0, expected: 8000, counted: null, difference: null };
const book = { active: shift, recent: [], detail: null };
const blank = { active: null, recent: [] };
const sale = { op: 'sale', method: 'cash', lines: [{ item: 'item-1', price: 2500, quantity: 2 }] };
const session = (perform, initial = book) => salesSession({ perform, book: initial, lang: 'en', uuid: () => requestId });

test('centavos are exact, with no rounding, hidden signs or grouping separators', () => {
  for (const [raw, expected] of [['0', 0], ['0.01', 1], [' 26.5 ', 2650], ['14,35', 1435],
    ['1.10', 110], ['99999999.99', 9_999_999_999]]) assert.equal(parseCents(raw), expected);
  for (const raw of ['0.001', '1,000', '1,000.00', '1.234,56', '2.', '-15', '+1', '5e2',
    '$10', '100000000', '100000000.01', '', ' ', '９', null, 33, 2.5, true, {}]) assert.equal(parseCents(raw), null);
  assert.equal(formatMXN(1250), '$12.50');
  assert.equal(formatMXN(100), '$1');
  assert.equal(formatMXN(0, true), '$0.00');
  assert.equal(formatMXN(-124511), '−$1,245.11');
  assert.equal(formatMXN(9_999_999_999), '$99,999,999.99');
});

test('basket projects only menu IDs, current unit cents and positive integer quantities', () => {
  const menu = [{ id: 'a', price: 35, name: { es: 'Taco' } }, { id: 'b', price: 11 }];
  const picks = new Map([['b', 2], ['a', 1]]);
  assert.deepEqual(salesBasket(menu, picks), {
    total: 5700, count: 3,
    lines: [{ item: 'a', price: 3500, quantity: 1 }, { item: 'b', price: 1100, quantity: 2 }]
  });
  assert.equal(salesBasket(menu, new Map([['missing', 1]])), null);
  assert.equal(salesBasket([...menu, menu[0]], picks), null);
  for (const qty of [0, -1, 2.5, 100, NaN, '1']) assert.equal(salesBasket(menu, new Map([['a', qty]])), null);
  const many = Array.from({ length: 61 }, (_, n) => ({ id: 'item-' + n, price: 1 }));
  const all = new Map(many.map(item => [item.id, 1]));
  assert.equal(salesBasket(many, all), null);
  all.delete('item-60');
  assert.equal(salesBasket(many, all).total, 6000);
  assert.equal(salesBasket(menu.map(i => ({ ...i, price: 999999 })), new Map([['a', 99], ['b', 99]])), null);
  assert.equal(salesBasket(menu, new Map([['a', 99]])).count, 99);
});

test('a double tap cannot submit twice, totals change only on success, cash tendered stays local', async () => {
  let finish;
  const calls = [];
  const desk = session(request => {
    calls.push(request);
    return new Promise(resolve => { finish = resolve; });
  });
  const first = desk.submit({ ...sale, cash: 10000, change: 5000, comment: 'ignored',
    lines: [{ ...sale.lines[0], name: 'not sent', secret: 'ignored' }] });
  assert.equal(desk.busy, true);
  await assert.rejects(desk.submit(sale));
  assert.equal(desk.book.active.sales, 7500);
  assert.deepEqual(calls, [{ ...sale, version, requestId }]);
  finish({ ...book, active: { ...shift, sales: 12500, version: 'next' } });
  await first;
  assert.equal(desk.busy, false);
  assert.equal(desk.book.active.sales, 12500);
  assert.equal(desk.pending, null);
});

test('uncertain writes retain one immutable ID and original version through refresh and replay', async () => {
  const calls = [];
  const next = { ...book, active: { ...shift, version: 'changed-after-write', sales: 12500 } };
  const desk = session(async request => {
    calls.push(structuredClone(request));
    if (calls.length === 1) {
      request.lines[0].quantity = 9;
      throw new TypeError('connection dropped');
    }
    if (calls.length === 2) throw new TypeError('read offline');
    return next;
  });
  await assert.rejects(desk.submit(sale));
  assert.equal(desk.pending, 'sale');
  assert.equal(desk.book, book);
  await assert.rejects(desk.submit({ op: 'expense', method: 'cash', category: 'rent', amount: 100 }));
  await assert.rejects(desk.retry());
  assert.equal(desk.pending, 'sale');
  await desk.retry();
  assert.deepEqual(calls, [{ ...sale, requestId, version }, { op: 'read' }, { op: 'read' }, { ...sale, requestId, version }]);
  assert.equal(desk.pending, null);
  assert.equal(desk.book.active.sales, 12500);
  await assert.rejects(desk.retry());
});

test('an uncertain close can recover after active becomes null, with the same counted amount', async () => {
  const calls = [];
  const desk = session(async body => {
    calls.push(body);
    if (calls.length === 1) throw Object.assign(new Error('timeout'), { status: 504 });
    return blank;
  });
  await assert.rejects(desk.submit({ op: 'close', counted: 0 }));
  await desk.retry();
  assert.deepEqual(calls[0], { op: 'close', version, counted: 0, requestId });
  assert.deepEqual(calls[0], calls[2]);
  assert.equal(desk.book.active, null);
});

test('a stale revision is never rebased or retransmitted automatically', async () => {
  const calls = [];
  const desk = session(async body => {
    calls.push(body);
    if (calls.length === 1) throw Object.assign(new Error('changed'), { status: 409 });
    return { ...book, active: { ...shift, version: 'new' } };
  });
  await assert.rejects(desk.submit(sale));
  assert.equal(desk.stale, true);
  assert.equal(desk.pending, null);
  await assert.rejects(desk.retry());
  await assert.rejects(desk.submit(sale));
  await desk.read();
  assert.equal(desk.stale, false);
  assert.deepEqual(calls, [{ ...sale, version, requestId }, { op: 'read' }]);
});

test('open, expense, void, close and past-shift reads respect the API allowlist', async () => {
  const sent = [];
  const desk = session(async req => { sent.push(req); return book; }, blank);
  await assert.rejects(desk.submit(sale));
  await desk.submit({ op: 'open', opening: 0, version: 'ignore' });
  await desk.submit({ op: 'expense', method: 'transfer', category: 'supplies', amount: 1535, name: 'ignore' });
  await desk.submit({ op: 'void', entry: entryId });
  await desk.submit({ op: 'close', counted: null });
  await desk.read(activeId);
  assert.deepEqual(sent, [
    { op: 'open', opening: 0, requestId },
    { op: 'expense', version, method: 'transfer', category: 'supplies', amount: 1535, requestId },
    { op: 'void', entry: entryId, version, requestId }, { op: 'close', counted: null, version, requestId },
    { op: 'read', id: activeId }
  ]);
  for (const request of [
    { op: 'open', opening: 1 }, { op: 'expense', method: 'cash', category: 'supplies', amount: 0 },
    { op: 'expense', method: 'card', category: 'unknown', amount: 1 },
    { op: 'void', entry: 'another-shift' }, { op: 'close', counted: -1 },
    { ...sale, method: 'other' }, { ...sale, lines: [] }, { ...sale, lines: [...sale.lines, ...sale.lines] }
  ]) await assert.rejects(desk.submit(request));
  assert.equal(sent.length, 5);
  const corrected = session(() => assert.fail('voided record submitted'), {
    ...book, active: { ...shift, entries: [{ ...row, voidedAt: '2026-12-29T05:15:00Z' }] }
  });
  await assert.rejects(corrected.submit({ op: 'void', entry: entryId }));
});

test('CSV quotes names, blocks formulas even behind controls, counts sales once and excludes voided entries', () => {
  const changed = structuredClone(shift);
  changed.counted = 7899;
  changed.difference = -101;
  changed.closedAt = '2026-12-29T07:00:00Z';
  changed.entries.unshift({ ...row, id: 'voided', voidedAt: changed.closedAt, kind: 'expense', amount: 100,
    category: 'rent', lines: [] });
  changed.entries[1].lines[0].name = '  =SUM(1,2)"\r\n@cmd';
  changed.entries[1].lines[1].name = '“Taco”, "queso"';
  const csv = shiftCSV(changed);
  assert.ok(csv.startsWith('\uFEFF"Turno"'));
  assert.ok(csv.includes('"2026-12-28 23:55:00"'));
  assert.ok(csv.includes('"2026-12-29 00:03:00"'));
  assert.ok(csv.includes('"\'  =SUM(1,2)""  @cmd"'));
  assert.ok(csv.includes('"“Taco”, ""queso"""'));
  assert.ok(csv.includes('"\'-1.01"'));
  assert.equal(csv.match(/"75\.00"/g).length, 1);
  assert.ok(csv.includes('"0.00","","voided"'));
  assert.equal(csv.split('\r\n').length, 9);
  for (const attack of ['@x','+1','-99','\t@x','"=x','\uFEFF=1','＝CMD']) {
    changed.entries[1].lines[0].name = attack;
    const itemRow = shiftCSV(changed, 'en').split('\r\n')[2];
    assert.ok(itemRow.includes('"\'' + attack.replace(/\t/g, ' ').replaceAll('"', '""') + '"'), itemRow);
    assert.ok(shiftCSV(changed, 'en').startsWith('\uFEFF"Shift"'));
  }
});

test('a fresh UUID is generated for each new command but never for reads', async () => {
  const sent = [];
  const desk = salesSession({ book, perform: async request => { sent.push(request); return book; } });
  await desk.submit(sale);
  await desk.read();
  await desk.submit(sale);
  assert.match(sent[0].requestId, /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
  assert.notEqual(sent[0].requestId, sent[2].requestId);
  assert.deepEqual(sent[1], { op: 'read' });
});

test('throttled retries retain the unresolved request until a response is confirmed', async () => {
  const calls = [];
  const desk = session(async request => {
    calls.push(request);
    if (calls.length === 1) throw Object.assign(new Error('lost response'), { status: 408 });
    if (calls.length === 3) throw Object.assign(new Error('throttled'), { status: 429 });
    return book;
  });
  await assert.rejects(desk.submit(sale));
  await assert.rejects(desk.retry());
  assert.equal(desk.pending, 'sale');
  await desk.retry();
  assert.deepEqual(calls[0], calls[2]);
  assert.deepEqual(calls[2], calls[4]);
  assert.equal(desk.pending, null);
});

const weekData = (sales = 15100, saleCount = 3, expenses = 3650, expenseCount = 2) => {
  const totals = { sales, saleCount, expenses, expenseCount };
  const zero = { sales: 0, expenses: 0 };
  const dates = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
  return {
    from: dates[0], through: dates[6], ...totals,
    byMethod: { cash: { sales, expenses: 0 }, card: { ...zero }, transfer: { sales: 0, expenses } },
    days: dates.map((day, index) => ({ day, ...zero, saleCount: 0, expenseCount: 0, ...(index === 6 ? totals : {}) })),
    items: []
  };
};

test('The owner report includes seven calendar dates across years and ranks by units, not revenue', () => {
  const data = weekData();
  data.items = [
    { item: 'item-1', name: 'Orden de tacos', quantity: 2, sales: 12000, note: 'other' },
    { item: 'item-2', name: 'Agua', quantity: 3, sales: 3000 }
  ];
  data.days[0].saleCount = 1;
  data.days[0].sales = 3000;
  data.days[6].saleCount -= 1;
  data.days[6].sales -= 3000;
  const original = structuredClone(data);
  const report = salesWeek(data);
  assert.deepEqual(data, original);
  assert.equal(report.days.length, 7);
  assert.equal(report.days[0].day, data.from);
  assert.equal(report.days.at(-1).day, data.through);
  assert.equal(report.items[0].name, 'Agua');
  assert.equal(report.items[1].note, undefined);
  assert.equal(report.average, 5033);
  assert.equal(report.expenses, 3650);
  assert.deepEqual(report.byMethod, data.byMethod);
  data.byMethod.cash.sales = 0;
  assert.equal(report.byMethod.cash.sales, 15100);
});

test('Average sale is rounded once to centavos and stays absent for an empty or expense-only week', () => {
  assert.equal(salesWeek(weekData(10100, 8)).average, 1263);
  assert.equal(salesWeek(weekData(10100, 3)).average, 3367);
  assert.equal(salesWeek(weekData(0, 0)).average, null);
  const empty = salesWeek(weekData(0, 0, 0, 0));
  assert.equal(empty.average, null);
  assert.deepEqual(empty.items, []);
  assert.equal(empty.days.length, 7);
  assert.equal(salesWeek(weekData(12_500_000_000, 2)).average, 6_250_000_000);
});

test('Missing or inconsistent daily or method amounts cannot be mistaken for a week of zeroes', () => {
  for (const change of [
    data => { data.from = '2026-12-27'; },
    data => { data.through = '2027-01-04'; },
    data => { data.days.pop(); },
    data => { data.days.reverse(); },
    data => { data.days[0] = data.days[1]; },
    data => { data.days[3].day = '2026-12-32'; },
    data => { data.days[2].expenses = null; },
    data => { data.days[4].expenseCount = 1; },
    data => { data.days[6].sales -= 1; },
    data => { data.byMethod.transfer.expenses -= 1; },
    data => { delete data.byMethod.card; },
    data => { data.saleCount = 0; },
    data => { data.expenses = -1; },
    data => { data.sales = 1.5; },
    data => { data.sales = Number.MAX_SAFE_INTEGER + 1; }
  ]) {
    const data = weekData();
    change(data);
    assert.equal(salesWeek(data), null, String(change));
  }
  assert.equal(salesWeek(null), null);
  assert.equal(salesWeek({}), null);
});

test('Top items are bounded and cannot account for more than recorded sales', () => {
  const item = { item: 'agua', name: 'Agua', quantity: 1, sales: 2500 };
  for (const items of [null, [null], Array(6).fill(item), [{ ...item, name: '  ' }],
    [{ ...item, quantity: 1.5 }], [{ ...item, sales: -100 }], [{ ...item, sales: 99999 }]]) {
    assert.equal(salesWeek({ ...weekData(), items }), null);
  }
  const items = Array.from({ length: 5 }, (_, n) => ({ ...item, item: 'id-' + n, name: 'Agua ' + n }));
  assert.equal(salesWeek({ ...weekData(), items }).items.length, 5);
});

test('the mount has no browser storage, network adapter or offline-cache route', () => {
  const source = readFileSync(new URL('../web/sales.js', import.meta.url), 'utf8');
  const assets = readFileSync(new URL('../web/offline-assets.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|serviceWorker|innerHTML|fetch\s*\(|document\.cookie/);
  assert.doesNotMatch(assets, /\/sales\.(?:js|css)|\/manage\.html|\/api\/desk/);
});

test('a price or portion edit on another device requires a new review and keeps quantities', () => {
  const menu = [{ id: 'taco', name: { es: 'Taco' }, detail: { es: '1 pieza' }, price: 24 }];
  const qty = new Map([['taco', 2]]);
  const updated = [{ ...menu[0], price: 27 }];
  assert.equal(reconcileSaleMenu(menu, updated, qty), true);
  assert.equal(qty.get('taco'), 2);
  assert.equal(salesBasket(updated, qty).total, 5400);
  assert.equal(reconcileSaleMenu(updated, structuredClone(updated), qty), false);
  assert.equal(reconcileSaleMenu(updated, [{ ...updated[0], detail: { es: '2 piezas' } }], qty), true);
  assert.equal(reconcileSaleMenu(updated, [{ ...updated[0], name: { es: 'Torta' } }], qty), true);
});

test('removed products cannot remain on the bill and unselected repricing leaves a basket intact', () => {
  const taco = { id: 'taco', price: 27 }, water = { id: 'water', price: 18 };
  const qty = new Map([['taco', 2]]);
  assert.equal(reconcileSaleMenu([taco, water], [taco, { ...water, price: 20 }], qty), false);
  assert.equal(qty.size, 1);
  assert.throws(() => reconcileSaleMenu([taco], null, qty));
  assert.equal(qty.get('taco'), 2);
  assert.equal(reconcileSaleMenu([taco, water], [water], qty), true);
  assert.equal(qty.size, 0);
});
