// Test-only, single-connection adapter for the postgres.js subset used by createDesk.
// Nested tagged fragments stay parameterized. Auth joins the same in-memory transaction.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createDesk } from '../functions/market-desk/desk.mjs';

const loopback = 'http://127.0.0.1';
const digest = value => createHash('sha256').update(value).digest('hex');

function adapter(db) {
  let connection = db;
  function sql(parts, ...args) {
    function render(values) {
      return args.reduce((query, arg, i) =>
        query + (arg?.render ? arg.render(values) : '$' + values.push(arg)) + parts[i + 1], parts[0]);
    }
    return { render, then(resolve, reject) {
      const values = [];
      return connection.query(render(values), values).then(result => result.rows).then(resolve, reject);
    } };
  }
  sql.json = JSON.stringify;
  sql.begin = task => db.transaction(async tx => {
    connection = tx;
    try { return await task(sql); } finally { connection = db; }
  });
  return sql;
}

// Simulate only the five identity operations exercised here. No HTTP requests.
function identity(sql) {
  return async (url, options) => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin, loopback);
    const { email, password } = JSON.parse(options.body || '{}');
    const route = options.method + ' ' + pathname;
    if (route === 'POST /admin/users') {
      const [user] = await sql`insert into auth.users(id,email,fixture_digest)
        values(${randomUUID()},${email},${digest(password)}) returning id,email_confirmed_at`;
      return Response.json(user);
    }
    if (route === 'POST /token') {
      const [user] = await sql`select id from auth.users where email=${email} and fixture_digest=${digest(password)}`;
      return user ? Response.json({ user, access_token: randomUUID() }) : Response.json({}, { status: 401 });
    }
    if (route === 'POST /logout') return Response.json({});
    assert.match(pathname, /^\/admin\/users\/[0-9a-f-]{36}$/);
    const id = pathname.split('/').pop();
    if (options.method === 'PUT') await sql`update auth.users set fixture_digest=${digest(password)} where id=${id}`;
    else if (options.method === 'DELETE') await sql`delete from auth.users where id=${id}`;
    else assert.fail('Unexpected identity operation');
    return Response.json({ id });
  };
}

export async function memoryDesk(t) {
  assert.equal(process.argv.length, 2, 'This test accepts no database, user or server arguments');
  assert.equal(new URL(loopback).hostname, '127.0.0.1');
  t.mock.method(globalThis, 'fetch', () => assert.fail('Network disabled'));
  const db = new PGlite(); // No data directory, connection string, port or existing database.
  t.after(() => db.close());
  const sql = adapter(db);
  const [preflight] = await sql`select to_regnamespace('auth') is null and to_regnamespace('hola') is null
    and not exists(select from pg_tables where schemaname='public') as fresh`;
  assert.ok(preflight.fresh, 'A fresh in-memory cluster is required');
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
    create schema auth;
    create table auth.users(id uuid primary key, email text unique, fixture_digest text,
      email_confirmed_at timestamptz default now(), phone_confirmed_at timestamptz,
      is_anonymous boolean default false, deleted_at timestamptz, banned_until timestamptz);
    create function auth.jwt() returns jsonb language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true),'')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as
      $$ select (auth.jwt()->>'sub')::uuid $$;
    grant usage on schema auth to anon,authenticated,service_role;
  `);
  const directory = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(directory)).filter(n => n.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(name, directory), 'utf8'));
  }
  assert.deepEqual(await sql`select 1 from auth.users union all select 1 from hola.desk_accounts
    union all select 1 from hola.cards`, [], 'Fixture requires empty tables');
  const handle = createDesk({ sql, authBase: loopback, adminKey: '', publicKey: '', fetcher: identity(sql) });
  const replies = [];
  const validator = process.env.HOLA_DESK_CHECK;
  if (validator) t.after(() => {
    const child = spawnSync(validator, [], { input: JSON.stringify(replies), encoding: 'utf8' });
    assert.equal(child.status, 0, child.error?.message || child.stdout + child.stderr);
    t.diagnostic(child.stdout.trim());
  });
  async function call(body, actor, expected = 200) {
    const response = await handle(new Request(loopback, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', 'x-hola-session': actor?._session || '' }
    }));
    const result = await response.json();
    assert.equal(response.status, expected, [body.action, body.op, result.error].filter(Boolean).join(' '));
    assert.match(response.headers.get('cache-control'), /no-store/);
    if (validator && expected === 200) {
      // Input comes only from this isolated in-memory instance. No passwords,
      // tokens or recovery values are needed to validate the response models.
      const { _session, recovery, token, pin, ...reply } = result;
      replies.push({ operation: [body.action, body.op].filter(Boolean).join('/'), reply });
    }
    return result;
  }
  async function organizer(practice) {
    const token = randomBytes(20).toString('hex'), password = randomUUID();
    await sql`insert into hola.desk_invites(digest,ends,practice)
      values(${digest('activate:' + token)},now()+interval '1 hour',${practice})`;
    const actor = await call({ action: 'activate', token, password });
    assert.equal(actor.role, 'organizer');
    assert.equal(actor.practice, practice);
    return { ...actor, password };
  }
  const feed = () => sql.begin(async tx => {
    await tx`set local role anon`;
    return (await tx`select to_jsonb(s) as stand from public.stands s order by id`).map(row => row.stand);
  });
  return { call, organizer, feed, sql, handle };
}
