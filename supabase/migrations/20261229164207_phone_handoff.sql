-- Isolated administration. Only the market-desk function connects to these tables.
-- These are never public Data API views. The client has no direct writes here.
create table hola.desk_invites (
  digest text primary key check (length(digest) = 64),
  ends timestamptz not null,
  practice boolean not null default false
);

create table hola.desk_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  login text unique not null check (login ~ '^[a-z0-9][a-z0-9-]{2,46}$'),
  kind text not null check(kind in ('organizer','owner')),
  practice boolean not null default false,
  backup text not null check(length(backup) = 64),
  session_epoch integer not null default 0,
  created timestamptz not null default now()
);
create unique index desk_single_organizer on hola.desk_accounts(kind)
  where kind='organizer' and not practice;

create table hola.desk_sessions (
  digest text primary key check(length(digest) = 64),
  user_id uuid not null references hola.desk_accounts(user_id) on delete cascade,
  ends timestamptz not null,
  created timestamptz not null default now()
);
create index desk_session_user on hola.desk_sessions(user_id);
create index desk_session_expiry on hola.desk_sessions(ends);

create table hola.desk_tickets (
  id uuid primary key default gen_random_uuid(),
  organizer uuid not null references hola.desk_accounts(user_id) on delete cascade,
  stand_id text not null unique,
  login text not null unique,
  purpose text not null check (purpose in ('create','recover')),
  issued timestamptz not null default now(),
  ends timestamptz not null,
  -- A single owner can redeem only the combination of the link and verbal code.
  digest text unique not null check (length(digest) = 64),
  pin_digest text not null check (length(pin_digest) = 64),
  failures integer not null default 0 check(failures between 0 and 5),
  profile jsonb not null check (hola.valid_profile(profile) is true and (profile->>'id') = stand_id)
);
create index desk_ticket_owner on hola.desk_tickets(organizer);
create index desk_ticket_expiry on hola.desk_tickets(ends);

create table hola.desk_limits (
  bucket text primary key,
  tries int not null default 1,
  ends timestamptz not null
);
create index desk_limits_expiry on hola.desk_limits(ends);

-- No other private business data lives in this queue. A partial external account
-- deletion can safely finish after a retry, access has already been removed.
create table hola.desk_retire (
  user_id uuid primary key,
  created timestamptz not null default now()
);

create table hola.desk_drafts (
  user_id uuid primary key references hola.desk_accounts(user_id) on delete cascade,
  profile jsonb not null check(jsonb_typeof(profile)='object' and octet_length(profile::text)<=98304),
  version uuid not null default gen_random_uuid(),
  updated timestamptz not null default now()
);

alter table hola.desk_invites enable row level security;
alter table hola.desk_accounts enable row level security;
alter table hola.desk_sessions enable row level security;
alter table hola.desk_tickets enable row level security;
alter table hola.desk_limits enable row level security;
alter table hola.desk_retire enable row level security;
alter table hola.desk_drafts enable row level security;
revoke all on hola.desk_invites,hola.desk_accounts,hola.desk_sessions,hola.desk_tickets,
  hola.desk_limits,hola.desk_retire,hola.desk_drafts from public, anon, authenticated, service_role;

alter table hola.reviews add column terms text, add column copy_digest text;
create index reviews_stand_idx on hola.reviews(stand_id);
alter table hola.cards add column practice boolean not null default false;
-- A practice credential cannot create a public listing. An assigned practice owner
-- may still exercise all editing RPCs. The anonymous feed sees no practice data.
create policy hide_practice_public on hola.cards as restrictive
  for select to anon using (not practice);
create policy hide_practice_members on hola.cards as restrictive for select
  to authenticated using (not practice or id in (select id from hola.owners));

-- This counter serializes conflicting desktop and phone edits. Transient expiry
-- and reading a menu do not change its revision.
alter table hola.cards add column revision uuid not null default gen_random_uuid();
create function hola.bump_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.revision = gen_random_uuid();
  return new;
end
$$;
revoke all on function hola.bump_revision() from public,anon,authenticated,service_role;
create trigger set_revision before update on hola.cards
  for each row execute function hola.bump_revision();

notify pgrst, 'reload schema';
