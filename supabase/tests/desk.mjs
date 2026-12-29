// Opt in with node --test supabase/tests/desk.mjs. See README.md in this directory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { memoryDesk } from './desk-fixture.mjs';

const consent = { approve: true, terms: 'in-person-v1' };
const copy = (es, en = es) => ({ es, en });
function menu() {
  return {
    id: 'test-' + randomUUID(), name: 'Puesto de prueba', kind: 'food', art: 'tacos',
    tagline: copy('Tacos'), landmark: copy('Prueba', 'Test'), hours: copy('18–22'),
    payments: ['cash', 'card', 'transfer'], mapsUrl: null, whatsapp: null,
    items: ['taco', 'agua'].map(id => ({ id, name: copy(id), detail: copy('1'), price: 28, meal: id === 'taco' }))
  };
}
const issue = profile => ({ action: 'issue', profile, ...consent });
const preview = ({ token, pin }) => ({ action: 'preview', token, pin });
const command = (op, values) => ({ action: 'book', op, requestId: randomUUID(), ...values });
async function claim(call, ticket, allowAssist) {
  const { profile, version } = await call(preview(ticket));
  assert.deepEqual(profile, ticket.profile);
  const password = randomUUID();
  const accept = { ...preview(ticket), action: 'accept', version, password, allowAssist, ...consent };
  await call({ ...accept, approve: false }, null, 400);
  const owner = await call(accept);
  assert.equal(owner.role, 'owner');
  await call(accept, null, 410);
  return { ...owner, password };
}

test('handoff survives expiry, gates publication and preserves owner changes across devices', async t => {
  const { call, organizer, feed, sql } = await memoryDesk(t);
  const profile = menu(), op = await organizer(false);
  const me = actor => call({ action: 'me' }, actor);
  const laptop = await call({ action: 'login', login: op.login, password: op.password });
  await call({ action: 'me' }, null, 401);
  const first = await call({ action: 'draft', profile }, op);
  assert.deepEqual((await me(laptop)).draft.profile, profile);
  const latest = await call({ action: 'draft', profile, version: first.version }, laptop);
  await call({ ...issue(profile), draftVersion: first.version }, op, 409);
  await call({ ...issue(profile), approve: false }, op, 400);
  const old = await call({ ...issue(profile), draftVersion: latest.version }, laptop);
  await sql`update hola.desk_tickets set issued=now()-interval '21 minutes',
    ends=now()-interval '1 minute' where id=${old.version}`;
  await call(preview(old), null, 410);
  const [pending] = (await me(op)).pending;
  assert.equal(pending.expired, true);
  assert.deepEqual(pending.profile, profile);
  const ticket = await call({ ...issue(pending.profile), replace: pending.version }, op);
  assert.deepEqual(await feed(), []);
  const owner = await claim(call, ticket, 'true');
  assert.equal((await me(owner)).allowAssist, false, 'A string is not explicit permission');
  assert.deepEqual((await me(op)).pending, []);
  await call(issue(menu()), owner, 403);
  const phone = await call({ action: 'login', login: owner.login, password: owner.password });
  const version = (await me(phone)).version;
  const post = { action: 'status', version, status: 'open', minutes: 60, unavailable: ['agua'] };
  const shown = await call(post, owner);
  await call(post, phone, 409);
  const price = await call({ action: 'price', item: 'taco', expected: 28, price: 32, version: shown.version }, phone);
  const [{ day }] = await sql`select ((now() at time zone 'America/Cancun')::date+1)::text as day`;
  const hours = await call({ action: 'hours', day, mode: 'hours', opens: '18:00', closes: '01:00', version: price.version }, owner);
  const saved = await call({ action: 'save', profile: hours.profile, version: hours.version, ...consent }, owner);
  const [stand] = await feed();
  assert.deepEqual(stand, saved.stand);
  assert.equal(stand.status, 'open');
  assert.deepEqual(stand.unavailable, ['agua']);
  assert.equal(stand.items[0].price, 32);
  assert.equal(stand.specialHours[0].closes, '01:00');
  const target = { id: profile.id, version: saved.version };
  await call({ action: 'trial', ...target }, owner, 403);
  await call({ action: 'hide', ...target, confirm: true }, op);
  assert.equal((await me(owner)).state, 'withdrawn');
  assert.deepEqual(await feed(), []);
  for (const actor of [owner, op]) await call({ action: 'delete', current: actor.password, confirm: true }, actor);
  assert.deepEqual(await sql`select 1 from auth.users union all select 1 from hola.desk_accounts`, []);
});

test('assisted recovery requires permission and two password checks, and never outlives revocation', async t => {
  const { call, organizer, feed } = await memoryDesk(t);
  const op = await organizer(false), profile = menu();
  const owner = await claim(call, await call(issue(profile), op));
  const me = actor => call({ action: 'me' }, actor);
  const access = async (actor, allowed) => {
    const snapshot = await me(actor);
    assert.equal(snapshot.hasSponsor, true);
    assert.equal(snapshot.allowAssist, allowed);
    assert.equal((await me(op)).businesses[0].allowAssist, allowed);
    return snapshot;
  };
  const [stand] = await feed();
  assert.ok(!('allowAssist' in stand || 'hasSponsor' in stand));
  const { version } = await access(owner, false);
  const assist = { action: 'assist', id: profile.id, version, current: op.password, ...consent };
  const enable = { action: 'assistance', allowAssist: true, current: owner.password };
  const expired = async ticket => {
    assert.equal((await call(preview(ticket), null, 410)).error, 'expired');
    await call({ ...preview(ticket), action: 'accept', version: ticket.version,
      password: randomUUID(), ...consent }, null, 410);
  };
  assert.equal((await call(assist, op, 403)).error, 'forbidden');
  await call({ ...assist, current: owner.password }, owner, 403);
  await call({ ...enable, current: op.password }, op, 403);
  await call({ ...enable, allowAssist: 'true' }, owner, 400);
  for (const current of [undefined, randomUUID()]) {
    assert.equal((await call({ ...enable, current }, owner, 401)).error, 'credentials');
  }
  await access(owner, false);
  assert.deepEqual(await call(enable, owner), await access(owner, true));
  for (const current of [undefined, randomUUID()]) {
    assert.equal((await call({ ...assist, current }, op, 401)).error, 'credentials');
  }
  const revoked = await call(assist, op);
  assert.equal((await call(preview(revoked))).purpose, 'recover');
  const disable = { ...enable, allowAssist: false };
  await call({ ...disable, current: randomUUID() }, owner, 401);
  assert.deepEqual(await call(disable, owner), await access(owner, false));
  assert.deepEqual((await me(op)).pending, []);
  await expired(revoked);
  await call(enable, owner);
  await expired(revoked);

  const stale = await call(assist, op);
  const reset = await call({ action: 'reset', login: owner.login, recovery: owner.recovery, password: randomUUID() });
  await call({ action: 'me' }, owner, 401);
  await access(reset, true);
  await expired(stale);
  const restored = await claim(call, await call(assist, op), true);
  await call({ action: 'me' }, reset, 401);
  await access(restored, false);
  await call(assist, op, 403);
  const optIn = { ...enable, current: restored.password };
  await call(optIn, restored);
  const orphaned = await call(assist, op);
  await call({ action: 'delete', current: op.password, confirm: true }, op);
  await expired(orphaned);
  const remaining = await me(restored);
  assert.equal(remaining.hasSponsor, false);
  assert.equal(remaining.allowAssist, false);
  await call(optIn, restored, 403);
  assert.deepEqual(await feed(), [stand]);
});

test('practice is isolated by organizer and customer previews expire, rotate and revoke', async t => {
  const { call, organizer, feed, sql } = await memoryDesk(t);
  const op = await organizer(true), other = await organizer(true);
  const owner = await claim(call, await call(issue(menu()), op), true);
  const { profile, version, allowAssist, hasSponsor } = await call({ action: 'me' }, owner);
  const target = { id: profile.id, version };
  assert.equal(owner.practice, true);
  assert.equal(allowAssist, true);
  assert.equal(hasSponsor, true);
  assert.equal((await call({ action: 'me' }, op)).businesses[0].allowAssist, true);
  assert.deepEqual((await call({ action: 'me' }, other)).businesses, []);
  await call({ action: 'assist', current: other.password, ...target, ...consent }, other, 403);
  await call({ action: 'hide', ...target, confirm: true }, other, 409);
  await call({ action: 'trial', ...target }, op, 403);
  const trial = () => call({ action: 'trial', ...target }, owner);
  const view = ({ token }, code) => call({ action: 'view', token }, null, code);
  const first = await trial(), result = await view(first);
  assert.deepEqual(Object.keys(result).sort(), ['ends', 'practice', 'stand']);
  assert.equal(result.stand.id, profile.id);
  for (const key of ['whatsapp', 'mapsUrl', 'channels']) assert.ok(!(key in result.stand));
  assert.deepEqual(await feed(), []);
  const second = await trial();
  await view(first, 410);
  await sql`update hola.desk_views set ends=now()-interval '1 minute' where stand_id=${profile.id}`;
  await view(second, 410);
  const third = await trial();
  await call({ action: 'endTrial', id: profile.id }, owner);
  await view(third, 410);
  const last = await trial();
  const hidden = await call({ action: 'withdraw', version, confirm: true }, owner);
  await call({ action: 'save', version: hidden.version, profile, ...consent }, owner);
  await view(last, 410);
  assert.deepEqual(await feed(), []);
});

test('hidden menu, server pricing, duplicate retries, closing, seven Playa days and deletion', async t => {
  const { call, organizer, feed, sql } = await memoryDesk(t);
  const op = await organizer(false);
  const enroll = async () => claim(call, await call(issue(menu()), op));
  const owner = await enroll(), other = await enroll();
  const { profile, version } = await call({ action: 'me' }, owner);
  const denied = { action: 'savePrivate', profile, version };
  await call(denied, owner, 409);
  const hidden = await call({ action: 'withdraw', version, confirm: true }, owner);
  profile.items[0].price = 35;
  const edited = await call({ action: 'savePrivate', profile, version: hidden.version }, owner);
  assert.equal(edited.stand, null);
  assert.equal(edited.state, 'withdrawn');
  const before = await feed();
  assert.deepEqual(before.map(s => s.id), [other.id]);
  const read = { action: 'book', op: 'read' }, week = { action: 'book', op: 'week' };
  const book = async body => (await call(body, owner)).book;
  await call(week, op, 403);
  const shift = (await book(command('open', { opening: 5000 }))).active;
  const line = { item: 'taco', quantity: 3, price: 3500 };
  const sale = command('sale', { version: shift.version, method: 'cash', lines: [line] });
  await call({ ...sale, lines: [{ ...line, price: 2800 }] }, owner, 409);
  const cash = await book(sale);
  assert.deepEqual((await book(sale)).active, cash.active);
  assert.equal(cash.active.entries.length, 1);
  assert.equal(cash.active.expected, 15500);
  await call({ ...sale, requestId: randomUUID() }, owner, 409);
  await call({ ...sale, method: 'transfer' }, owner, 409);
  const add = async (shift, op, values) => (await book(command(op, { version: shift.version, ...values }))).active;
  const error = await add(cash.active, 'expense', { amount: 1567, method: 'cash', category: 'supplies' });
  assert.equal(error.expected, 13933);
  const fixed = await add(error, 'void', { entry: error.entries[0].id });
  const cost = await add(fixed, 'expense', { amount: 999, method: 'transfer', category: 'transport' });
  const card = await add(cost, 'sale', { method: 'card', lines: [line] });
  assert.equal(card.expected, 15500);
  const close = command('close', { version: card.version, counted: 15550 });
  const closed = await book(close);
  assert.equal(closed.recent[0].difference, 50);
  assert.equal((await book(sale)).active, null);
  const detail = { ...read, id: shift.id };
  await call(detail, other, 409);
  const { shifts } = await call({ action: 'book', op: 'export' }, owner);
  assert.deepEqual(shifts, [(await book(detail)).detail]);
  assert.deepEqual(await feed(), before);
  const summary = (await call(week, owner)).week;
  assert.deepEqual([summary.sales, summary.expenses, summary.saleCount, summary.expenseCount], [21000, 999, 2, 1]);
  assert.equal(summary.items[0].quantity, 6);
  assert.equal((await call(week, other)).week.sales, 0);
  // First midnight included, previous second excluded. The same shift spans two days.
  await sql`update hola.desk_entries set created_at =
    (((now() at time zone 'America/Cancun')::date-6)::timestamp at time zone 'America/Cancun')
    + case method when 'transfer' then interval '-1 second' when 'card' then interval '1 day'
      else interval '0' end where shift_id=${shift.id}`;
  const split = (await call(week, owner)).week;
  assert.deepEqual(split.days.map(day => day.sales), [10500, 10500, 0, 0, 0, 0, 0]);
  assert.equal(split.expenses, 0);
  assert.equal((await book(read)).today.sales, 0);
  await call({ action: 'delete', current: owner.password, confirm: true }, owner);
  assert.deepEqual(await sql`select 1 from hola.desk_shifts union all select 1 from hola.desk_entries
    union all select 1 from hola.desk_commands`, []);
  assert.deepEqual(await feed(), before);
});
