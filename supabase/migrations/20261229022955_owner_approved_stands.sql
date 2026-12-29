-- Hola Local, PostgreSQL 15+. Keep "hola" out of Data API exposed schemas.
-- Nothing is published until an operator records both consent and review.
create schema hola;
revoke all on schema hola from public, anon, authenticated, service_role;

-- Only allow the exact bilingual fields that can be sent to every customer.
create function hola.bilingual(v jsonb) returns boolean
language sql immutable security invoker set search_path = '' as $$
  select jsonb_typeof(v) = 'object'
     and v ?& array['es','en'] and v - array['es','en'] = '{}'::jsonb
     and jsonb_typeof(v->'es') = 'string' and jsonb_typeof(v->'en') = 'string'
     and length(btrim(v->>'es')) between 1 and 360
     and length(btrim(v->>'en')) between 1 and 360
$$;

create function hola.valid_profile(p jsonb) returns boolean
language plpgsql immutable security invoker set search_path = '' as $$
declare
  keys constant text[] := array['id','name','kind','art','tagline','landmark','hours','payments','mapsUrl','whatsapp','items'];
  item_keys constant text[] := array['id','name','detail','price','meal'];
  item jsonb;
  seen text[] := '{}';
begin
  if not coalesce(
    jsonb_typeof(p) = 'object' and octet_length(p::text) <= 65536
    and p ?& keys and p - keys = '{}'::jsonb
    and jsonb_typeof(p->'id') = 'string' and p->>'id' ~ '^[a-z0-9][a-z0-9-]{0,63}$'
    and p->>'id' not like 'demo-%'
    and jsonb_typeof(p->'name') = 'string' and length(btrim(p->>'name')) between 1 and 120
    and p->>'kind' in ('food','treat','laundry')
    and p->>'art' in ('tacos','corn','ice','wash','stand')
    and hola.bilingual(p->'tagline') and hola.bilingual(p->'landmark') and hola.bilingual(p->'hours')
    and jsonb_typeof(p->'payments') = 'array'
    and jsonb_array_length(p->'payments') between 1 and 3
    and p->'payments' <@ '["cash","card","transfer"]'::jsonb
    and (select count(distinct v) from jsonb_array_elements(p->'payments') x(v)) = jsonb_array_length(p->'payments')
    and (p->'whatsapp' = 'null'::jsonb or
      (jsonb_typeof(p->'whatsapp') = 'string' and p->>'whatsapp' ~ '^[1-9][0-9]{7,14}$'))
    and (p->'mapsUrl' = 'null'::jsonb or
      (jsonb_typeof(p->'mapsUrl') = 'string' and length(p->>'mapsUrl') <= 1024
       and p->>'mapsUrl' ~ '^https://(maps[.]apple[.]com/|maps[.]google[.]com/([?]|maps[/?])|(www[.])?google[.]com/maps[/?]|maps[.]app[.]goo[.]gl/)[^[:space:][:cntrl:]\\]+$'))
    and jsonb_typeof(p->'items') = 'array' and jsonb_array_length(p->'items') between 1 and 60, false)
  then return false; end if;
  for item in select value from jsonb_array_elements(p->'items') loop
    if not coalesce(
      jsonb_typeof(item) = 'object' and item ?& item_keys and item - item_keys = '{}'::jsonb
      and jsonb_typeof(item->'id') = 'string' and item->>'id' ~ '^[a-z0-9][a-z0-9_-]{0,63}$'
      and not (item->>'id' = any(seen))
      and hola.bilingual(item->'name') and hola.bilingual(item->'detail')
      and jsonb_typeof(item->'price') = 'number' and item->>'price' ~ '^[1-9][0-9]{0,5}$'
      and jsonb_typeof(item->'meal') = 'boolean', false)
    then return false; end if;
    seen := array_append(seen,item->>'id');
  end loop;
  return true;
end
$$;

create function hola.valid_unavailable(items jsonb, ids text[]) returns boolean
language sql immutable security invoker set search_path = '' as $$
  select cardinality(ids) = 0 or (
    array_ndims(ids) = 1 and cardinality(ids) <= 60
    and cardinality(ids) = (select count(distinct v) from unnest(ids) v)
    and ids <@ array(select i->>'id' from jsonb_array_elements(items) i)
  )
$$;

create table hola.cards (
  profile jsonb not null check (hola.valid_profile(profile) is true),
  id text generated always as (profile->>'id') stored primary key,
  verified_at timestamptz, consented_at timestamptz, approved_at timestamptz,
  state text not null default 'unknown',
  minutes integer, posted_at timestamptz,
  unavailable text[] not null default '{}',
  check (hola.valid_unavailable(profile->'items',unavailable) is true),
  check (state = 'open' or cardinality(unavailable) = 0),
  check (
    (state = 'unknown' and minutes is null and posted_at is null)
    or (state = 'withdrawn' and minutes is null and posted_at is not null)
    or (state in ('open','sold_out','closed','rain') and posted_at is not null
        and minutes is not null and minutes in (30,60,120,180,240))
  )
);

-- One stand per owner and one owner per stand. Unlink before deleting an Auth user.
create table hola.owners (
  id text primary key references hola.cards(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete restrict
);

-- Operator log. The reference identifies a private evidence record, never customer copy.
create table hola.reviews (
  reference text primary key check (reference ~ '^[A-Za-z0-9][A-Za-z0-9_./-]{2,79}$'),
  stand_id text not null, action text not null check (action in ('approved','removed')),
  user_id uuid references auth.users(id) on delete set null,
  verified_at timestamptz, consented_at timestamptz, prior_withdrawal timestamptz,
  recorded_at timestamptz not null default statement_timestamp(),
  recorded_by text not null default current_user
);
create index reviews_user_idx on hola.reviews(user_id);

alter table hola.cards enable row level security;
alter table hola.owners enable row level security;
alter table hola.reviews enable row level security;
-- No client policies or grants on reviews.

create function hola.visible(verified timestamptz, consented timestamptz, approved timestamptz, state text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select coalesce(verified > statement_timestamp() - interval '720 hours'
    and verified <= approved and consented <= approved and approved <= statement_timestamp()
    and isfinite(consented) and state <> 'withdrawn',false)
$$;

create policy own_assignment on hola.owners for select to authenticated
  using (user_id = (select auth.uid())
    and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false');

create policy released on hola.cards for select to anon
  using (hola.visible(verified_at,consented_at,approved_at,state));

-- UPDATE must see the resulting withdrawn row. Only the assigned owner gets that
-- private access. Both public views always enforce the stricter publication rule.
create policy released_or_just_withdrawn on hola.cards for select to authenticated
  using (hola.visible(verified_at,consented_at,approved_at,state)
         or (state = 'withdrawn' and id in (select id from hola.owners)));

create policy own_status on hola.cards for update to authenticated
  using (id in (select id from hola.owners)
         and hola.visible(verified_at,consented_at,approved_at,state))
  with check (id in (select id from hola.owners)
              and posted_at = statement_timestamp() and state <> 'unknown');

create view public.stands with (security_invoker=true, security_barrier=true) as
select c.id, profile->>'name' as name, profile->>'kind' as kind, profile->>'art' as art,
       profile->'tagline' as tagline, profile->'landmark' as landmark, profile->'hours' as hours,
       profile->'payments' as payments, profile->>'mapsUrl' as "mapsUrl",
       profile->>'whatsapp' as whatsapp, verified_at as "verifiedAt",
       case when expires > statement_timestamp() then state else 'unknown' end as status,
       case when expires > statement_timestamp() then expires end as "until",
       case when expires > statement_timestamp() then posted_at end as "updatedAt",
       case when expires > statement_timestamp() then unavailable else '{}'::text[] end as unavailable,
       profile->'items' as items
from hola.cards c
cross join lateral (
  select case when posted_at is not null then
    least(posted_at + make_interval(mins => minutes),verified_at + interval '720 hours') end as expires
) t
where hola.visible(verified_at,consented_at,approved_at,state);

create view public.my_stand with (security_invoker=true, security_barrier=true) as
select s.id from public.stands s join hola.owners o on o.id = s.id
where o.user_id = (select auth.uid());

create function public.set_stand_status(p_id text, p_status text, p_minutes integer, p_unavailable text[])
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_status is null or p_status not in ('open','sold_out','closed','rain')
     or p_minutes is null or p_minutes not in (30,60,120,180,240)
     or p_unavailable is null or cardinality(p_unavailable) > 60
     or (p_status <> 'open' and cardinality(p_unavailable) > 0)
  then raise exception 'Invalid status, minutes or unavailable items' using errcode = '22023'; end if;
  update hola.cards set state = p_status, minutes = p_minutes,
    unavailable = p_unavailable, posted_at = statement_timestamp()
  where id = p_id and id in (select id from public.my_stand)
    and hola.valid_unavailable(profile->'items',p_unavailable);
  if not found then raise exception 'Stand or items unavailable' using errcode = '42501'; end if;
  return true;
end
$$;

create function public.withdraw_stand(p_id text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update hola.cards set state = 'withdrawn', minutes = null,
    unavailable = '{}', posted_at = statement_timestamp()
  where id = p_id and id in (select id from public.my_stand);
  if not found then raise exception 'Stand unavailable' using errcode = '42501'; end if;
  return true;
end
$$;

-- Manual review only. The transaction rejects reassignment and stale replay of consent.
create function hola.approve_stand(p_user_id uuid, p_profile jsonb, p_verified_at timestamptz,
                                   p_consented_at timestamptz, p_reference text)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  slug text := p_profile->>'id';
  old_card hola.cards%rowtype;
begin
  if not hola.visible(p_verified_at,p_consented_at,statement_timestamp(),'unknown')
     or hola.valid_profile(p_profile) is not true
  then raise exception 'Check copy, consent and verification dates' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users where id = p_user_id and is_anonymous is false
                 and deleted_at is null and (email_confirmed_at is not null or phone_confirmed_at is not null))
  then raise exception 'A confirmed permanent user is required' using errcode = '22023'; end if;

  select * into old_card from hola.cards where id = slug for update;
  if found and ((old_card.state = 'withdrawn' and p_consented_at <= old_card.posted_at)
          or (old_card.profile <> p_profile and p_consented_at <= old_card.approved_at))
  then raise exception 'Fresh consent required' using errcode = '22023'; end if;
  insert into hola.cards(profile,verified_at,consented_at,approved_at)
    values (p_profile,p_verified_at,p_consented_at,statement_timestamp())
    on conflict (id) do update set profile = excluded.profile, verified_at = excluded.verified_at,
      consented_at = excluded.consented_at, approved_at = excluded.approved_at,
      state = 'unknown', minutes = null, unavailable = '{}', posted_at = null;
  insert into hola.owners(id,user_id) values (slug,p_user_id) on conflict do nothing;
  if not exists (select 1 from hola.owners where id = slug and user_id = p_user_id)
  then raise exception 'Existing assignment must be removed first' using errcode = '23505'; end if;
  insert into hola.reviews(reference,stand_id,action,user_id,verified_at,consented_at,prior_withdrawal)
    values (p_reference,slug,'approved',p_user_id,p_verified_at,p_consented_at,
            case when old_card.state = 'withdrawn' then old_card.posted_at end);
  return slug;
end
$$;

-- Supabase projects differ in their default grants. Set every privilege explicitly.
revoke all on all tables in schema hola from public, anon, authenticated, service_role;
revoke all on all functions in schema hola from public, anon, authenticated, service_role;
revoke all on public.stands, public.my_stand from public, anon, authenticated, service_role;
revoke all on function public.set_stand_status(text,text,integer,text[]),
  public.withdraw_stand(text) from public, anon, authenticated, service_role;

grant usage on schema public to anon, authenticated;
grant usage on schema hola to authenticated;
grant select on hola.cards, public.stands to anon, authenticated;
grant select on hola.owners, public.my_stand to authenticated;
grant update(state,minutes,unavailable,posted_at) on hola.cards to authenticated;
grant execute on function hola.visible(timestamptz,timestamptz,timestamptz,text) to anon, authenticated;
grant execute on function hola.bilingual(jsonb), hola.valid_profile(jsonb),
  hola.valid_unavailable(jsonb,text[]), public.set_stand_status(text,text,integer,text[]),
  public.withdraw_stand(text) to authenticated;

notify pgrst, 'reload schema';
