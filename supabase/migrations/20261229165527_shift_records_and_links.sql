-- Sales are private records of money already received elsewhere, in MXN
-- centavos. They do not create orders or process payments. Nobody browsing
-- the public feed (including the organizer) has access to this schema.
create table hola.desk_shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references hola.desk_accounts(user_id) on delete cascade,
  version uuid not null default gen_random_uuid(),
  opened_at timestamptz not null default clock_timestamp(),
  closed_at timestamptz,
  opening bigint not null check(opening between 0 and 9999999999),
  counted bigint check(counted between 0 and 9999999999),
  unique(id,user_id),
  check((closed_at is null and counted is null) or (closed_at is not null and closed_at>=opened_at))
);
create unique index one_open_shift on hola.desk_shifts(user_id) where closed_at is null;
create index shift_history on hola.desk_shifts(user_id,opened_at desc,id);

create table hola.desk_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  shift_id uuid not null,
  kind text not null check(kind in ('sale','expense')),
  amount bigint not null check(amount between 1 and 9999999999),
  method text not null check(method in ('cash','card','transfer')),
  category text check(category in ('supplies','rent','labor','utilities','transport','other')),
  lines jsonb not null default '[]' check(jsonb_typeof(lines)='array' and jsonb_array_length(lines)<=60),
  created_at timestamptz not null default clock_timestamp(),
  voided_at timestamptz,
  foreign key (shift_id,user_id) references hola.desk_shifts(id,user_id) on delete cascade,
  check((kind='sale' and jsonb_array_length(lines)>0 and category is null)
    or (kind='expense' and jsonb_array_length(lines)=0 and category is not null)),
  check(voided_at is null or voided_at>=created_at)
);
create index shift_entries on hola.desk_entries(shift_id,user_id,created_at desc);
create index day_entries on hola.desk_entries(user_id,created_at desc) where voided_at is null;

-- Idempotent retries for interrupted connections, with no account data in the digest.
create table hola.desk_commands (
  user_id uuid not null references hola.desk_accounts(user_id) on delete cascade,
  request_id uuid not null,
  digest text not null check(length(digest)=64),
  primary key(user_id,request_id)
);

alter table hola.desk_shifts enable row level security;
alter table hola.desk_entries enable row level security;
alter table hola.desk_commands enable row level security;
revoke all on hola.desk_shifts,hola.desk_entries,hola.desk_commands from public,anon,authenticated,service_role;

-- Only canonical, owner-approved restaurant URLs. The private desk strips
-- tracking parameters and checks the actual platform and restaurant paths.
alter table hola.cards add column channels jsonb not null default '{"uberEats":null,"rappi":null}'::jsonb
  check (jsonb_typeof(channels)='object' and (channels - 'uberEats' - 'rappi')='{}'::jsonb
     and channels ?& array['uberEats','rappi']
     and (channels->>'uberEats' is null or (channels->>'uberEats' ~
       '^https://www[.]ubereats[.]com/(mx/|mx-en/)?store/[a-zA-Z0-9._~%-]+/[a-zA-Z0-9_-]{10,64}$'))
     and (channels->>'rappi' is null or (channels->>'rappi' ~
       '^https://www[.]rappi[.]com[.]mx/restaurantes/[0-9]{4,15}-[a-zA-Z0-9._~%-]+$'))
     and octet_length(channels::text)<1100);
create or replace view public.stands with (security_invoker=true,security_barrier=true) as
select c.id, c.profile->>'name' as name, c.profile->>'kind' as kind, c.profile->>'art' as art,
       c.profile->'tagline' as tagline, c.profile->'landmark' as landmark, c.profile->'hours' as hours,
       c.profile->'payments' as payments, c.profile->>'mapsUrl' as "mapsUrl",
       c.profile->>'whatsapp' as whatsapp, c.verified_at as "verifiedAt",
       case when expires > statement_timestamp() then c.state else 'unknown' end as status,
       case when expires > statement_timestamp() then expires end as "until",
       case when expires > statement_timestamp() then c.posted_at end as "updatedAt",
       case when expires > statement_timestamp() then c.unavailable else '{}'::text[] end as unavailable,
       e.profile->'items' as items,
       coalesce((
         select jsonb_agg(jsonb_build_object(
           'day', to_char(d.day,'YYYY-MM-DD'),
           'mode', case when d.opens is null then 'closed' else 'hours' end,
           'opens', to_char(d.opens,'HH24:MI'), 'closes', to_char(d.closes,'HH24:MI')
         ) order by d.day)
         from hola.special_days d
         where d.id = c.id and (d.day between local_day and local_day+1
           or hola.overnight_tail(d.day,d.opens,d.closes))
       ),'[]'::jsonb) as "specialHours", c.channels
from hola.cards c join hola.effective_profiles e on e.id = c.id
cross join lateral (
  select case when c.posted_at is not null then
    least(c.posted_at + make_interval(mins => c.minutes),c.verified_at + interval '720 hours') end as expires,
    (statement_timestamp() at time zone 'America/Cancun')::date as local_day
) t
where hola.visible(c.verified_at,c.consented_at,c.approved_at,c.state);
notify pgrst, 'reload schema';
