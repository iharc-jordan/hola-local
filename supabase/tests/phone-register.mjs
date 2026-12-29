// Full simulator checks only. The host can only be loopback. An isolated
// in-memory database and stub Auth live here and vanish with this process.
// The app receives no database key, Auth token or link to a live project.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mock } from 'node:test';
import { memoryDesk } from './desk-fixture.mjs';

assert.equal(process.env.HOLA_PHONE_CHECK, '1', 'Start only through the isolated iPhone test');
const after = [];
const { call, organizer, feed } = await memoryDesk({ mock, after: fn => after.push(fn) });
const op = await organizer(true);
const copy = (es, en = es) => ({ es, en });
const profile = {
  id: 'test-' + randomUUID(), name: 'Taquitos de prueba', kind: 'food', art: 'tacos',
  tagline: copy('Tacos'), landmark: copy('Prueba', 'Test'), hours: copy('18–22'),
  payments: ['cash', 'card', 'transfer'], mapsUrl: null, whatsapp: null,
  items: [{ id: 'pastor', name: copy('Taco al pastor', 'Al pastor taco'), detail: copy('1 taco'), price: 24, meal: false }]
};
const consent = { approve: true, terms: 'in-person-v1' };
const ticket = await call({ action: 'issue', profile, ...consent }, op);
const password = randomUUID();
const owner = await call({ action: 'accept', token: ticket.token, pin: ticket.pin,
  version: ticket.version, password, ...consent });
assert.equal(owner.practice, true);
assert.deepEqual(await feed(), []);
let reads = 0, opened = false, repriced = false, closed = false, done = false;
async function perform(body) {
  if (body.action === 'me') {
    // Simulate updates on a second device between dashboard, account and sale.
    if (++reads === 2) await call({ action: 'assistance', allowAssist: true, current: password }, owner);
    if (opened && !repriced) {
      const before = await call({ action: 'me' }, owner);
      await call({ action: 'price', version: before.version, item: 'pastor', expected: 24, price: 27 }, owner);
      repriced = true;
    }
  } else {
    assert.equal(body.action, 'book');
    assert.ok(['read', 'open', 'sale', 'expense', 'close', 'week'].includes(body.op));
  }
  const result = await call(body, owner);
  if (body.op === 'open') {
    assert.equal(result.book.active.opening, 20000);
    opened = true;
  } else if (body.op === 'sale') {
    assert.ok(repriced);
    assert.equal(result.book.active.sales, 5400);
    assert.equal(result.book.active.expected, 25400);
  } else if (body.op === 'expense') {
    assert.equal(result.book.active.expenses, 1850);
    assert.equal(result.book.active.expected, 23550);
  } else if (body.op === 'close') {
    assert.equal(result.book.active, null);
    assert.equal(result.book.recent[0].counted, 23550);
    assert.equal(result.book.recent[0].difference, 0);
    closed = true;
  } else if (body.op === 'week') {
    assert.ok(closed);
    assert.equal(result.week.sales, 5400);
    assert.equal(result.week.expenses, 1850);
    assert.equal(result.week.items[0].quantity, 2);
    assert.deepEqual(await feed(), []);
    if (!done) console.log('Register verified from opening to weekly report');
    done = true;
  }
  assert.equal(result._session, undefined);
  assert.equal(result.recovery, undefined);
  return result;
}

let pending = Promise.resolve();
const server = createServer(async (req, res) => {
  try {
    assert.equal(req.method, 'POST');
    assert.equal(req.url, '/register');
    assert.equal(req.headers['x-hola-check'], 'simulator');
    assert.ok(!req.headers.cookie && !req.headers.authorization && !req.headers['x-hola-session']);
    let json = '';
    for await (const chunk of req) {
      json += chunk;
      assert.ok(json.length < 8192);
    }
    const body = JSON.parse(json);
    // The in-memory test adapter uses a single PostgreSQL connection.
    const task = pending.then(() => perform(body));
    pending = task.catch(() => {});
    const result = await task;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(result));
    console.log('Accepted', body.action, body.op || '');
  } catch (error) {
    console.error('Unexpected simulator request or database result', error.name,
      String(error.stack).split('\n').filter(line => line.includes('phone-register.mjs:'))[0]?.split('mjs:').pop());
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end('{"error":"invalid"}');
  }
});
server.listen(46907, '127.0.0.1', () => console.log('Private register ready'));
async function stop() {
  server.close();
  server.closeAllConnections();
  await pending;
  for (const fn of after) await fn();
  mock.restoreAll();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
setTimeout(stop, 45 * 60 * 1000).unref();
