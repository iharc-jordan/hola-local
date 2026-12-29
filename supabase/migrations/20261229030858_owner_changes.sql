-- Owner changes have an approval's lifetime. They never modify the reviewed JSON,
-- verification window, ownership, contact details, or the separate live status.
create table hola.item_prices (
  id text not null references hola.cards(id) on delete cascade,
  item_id text not null,
  price integer not null check (price between 1 and 999999),
  primary key (id,item_id)
);
create table hola.special_days (
  id text not null references hola.cards(id) on delete cascade,
  day date not null,
  opens time without time zone,
  closes time without time zone,
  primary key (id,day),
  -- Both NULL means closed. An earlier closing time means the following morning.
  check ((opens is null and closes is null) or
    (opens is not null and closes is not null and opens <> closes
     and opens < time '24:00' and closes < time '24:00'
     and extract(second from opens) = 0 and extract(second from closes) = 0))
);
alter table hola.item_prices enable row level security;
alter table hola.special_days enable row level security;

-- Yesterday is an optional read-only third row until a past-midnight closing.
create function hola.overnight_tail(p_day date, p_opens time, p_closes time)
returns boolean language sql stable security invoker set search_path = '' as $$
  select coalesce(p_day = (statement_timestamp() at time zone 'America/Cancun')::date - 1
    and p_opens > p_closes
    and (statement_timestamp() at time zone 'America/Cancun')::time < p_closes, false)
$$;

-- Approval is operator-only. Rebuild the exact set of editable item IDs, even
-- if a review re-uses the old copy or two reviews share a statement timestamp.
create function hola.reset_owner_changes() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  delete from hola.special_days where id = new.id;
  delete from hola.item_prices where id = new.id;
  insert into hola.item_prices(id,item_id,price)
    select new.id, item->>'id', (item->>'price')::integer
    from jsonb_array_elements(new.profile->'items') item;
  return new;
end
$$;
create trigger reset_owner_changes after insert or update of approved_at,profile
  on hola.cards for each row execute function hola.reset_owner_changes();

insert into hola.item_prices(id,item_id,price)
select c.id, i->>'id', (i->>'price')::integer
from hola.cards c cross join lateral jsonb_array_elements(c.profile->'items') i;

-- Read assignments directly from the base tables. This keeps the settings
-- policies independent of the public feed that includes those same settings.
create or replace view public.my_stand with (security_invoker=true,security_barrier=true) as
select c.id from hola.cards c join hola.owners o on o.id = c.id
where o.user_id = (select auth.uid())
  and hola.visible(c.verified_at,c.consented_at,c.approved_at,c.state);

create policy approved_prices on hola.item_prices for select to anon,authenticated
  using (id in (select c.id from hola.cards c where hola.visible(c.verified_at,c.consented_at,c.approved_at,c.state)));
create policy edit_assigned_prices on hola.item_prices for update to authenticated
  using (id in (select id from public.my_stand))
  with check (id in (select id from public.my_stand));

create policy approved_days on hola.special_days for select to anon,authenticated
  using (id in (select c.id from hola.cards c where hola.visible(c.verified_at,c.consented_at,c.approved_at,c.state)));
create policy add_assigned_day on hola.special_days for insert to authenticated
  with check (id in (select id from public.my_stand)
    and day - (statement_timestamp() at time zone 'America/Cancun')::date in (0,1));
create policy edit_assigned_day on hola.special_days for update to authenticated
  using (id in (select id from public.my_stand))
  with check (id in (select id from public.my_stand)
    and day - (statement_timestamp() at time zone 'America/Cancun')::date in (0,1));
create policy clear_assigned_day on hola.special_days for delete to authenticated
  using (id in (select id from public.my_stand) and not hola.overnight_tail(day,opens,closes));

-- The operator can export the exact onboardable profile, including current prices,
-- without including short-lived calendar entries, status or internal metadata.
create view hola.effective_profiles with (security_invoker=true,security_barrier=true) as
select c.id, jsonb_set(c.profile,'{items}', (
  select jsonb_agg(case when p.price is null then m.item
                       else jsonb_set(m.item,'{price}',to_jsonb(p.price)) end
                   order by m.ord)
  from jsonb_array_elements(c.profile->'items') with ordinality as m(item,ord)
  left join hola.item_prices p on p.id = c.id and p.item_id = m.item->>'id'
)) as profile
from hola.cards c;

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
       ),'[]'::jsonb) as "specialHours"
from hola.cards c join hola.effective_profiles e on e.id = c.id
cross join lateral (
  select case when c.posted_at is not null then
    least(c.posted_at + make_interval(mins => c.minutes),c.verified_at + interval '720 hours') end as expires,
    (statement_timestamp() at time zone 'America/Cancun')::date as local_day
) t
where hola.visible(c.verified_at,c.consented_at,c.approved_at,c.state);

-- Serialize each edit against concurrent writes, re-approval and withdrawal.
-- The RLS policy on cards only permits its assigned owner to lock a current row.
create function hola.lock_current_stand(p_id text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform c.id from hola.cards c where c.id = p_id
    and c.id in (select id from public.my_stand)
    and hola.visible(c.verified_at,c.consented_at,c.approved_at,c.state)
  for update of c;
  if not found then raise exception 'Stand unavailable.' using errcode = '42501'; end if;
end
$$;

create function public.set_item_price(p_id text, p_item text, p_expected integer, p_price integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_item is null or p_item !~ '^[a-z0-9][a-z0-9_-]{0,63}$'
    or p_price is null or p_price not between 1 and 999999
    or p_expected is null or p_expected not between 1 and 999999
  then raise exception 'Invalid item or price.' using errcode = '22023'; end if;

  perform hola.lock_current_stand(p_id);
  update hola.item_prices set price = p_price
  where id = p_id and item_id = p_item and price = p_expected;
  if not found then
    raise exception 'Price changed. Refresh the menu and try again.' using errcode = 'PT409';
  end if;
  if exists (select from hola.effective_profiles e
             where e.id = p_id and octet_length(e.profile::text) > 65536) then
    raise exception 'Menu exceeds the size limit.' using errcode = '22023';
  end if;
  return true;
end
$$;

create function public.set_special_hours(p_id text, p_day text, p_mode text, p_opens text, p_closes text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  playa_today date := (statement_timestamp() at time zone 'America/Cancun')::date;
  hhmm constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  if not coalesce(
    p_day in (to_char(playa_today,'YYYY-MM-DD'),to_char(playa_today+1,'YYYY-MM-DD'))
    and ((p_mode in ('closed','clear') and p_opens is null and p_closes is null)
      or (p_mode = 'hours' and p_opens ~ hhmm and p_closes ~ hhmm and p_opens <> p_closes)),
    false)
  then raise exception 'Invalid date, mode or hours.' using errcode = '22023'; end if;

  perform hola.lock_current_stand(p_id);
  delete from hola.special_days where id = p_id and
    ((day < playa_today and not hola.overnight_tail(day,opens,closes)) or (p_mode = 'clear' and day = p_day::date));
  if p_mode <> 'clear' then
    insert into hola.special_days(id,day,opens,closes)
      values (p_id,p_day::date,p_opens::time,p_closes::time)
    on conflict (id,day) do update set opens = excluded.opens, closes = excluded.closes;
  end if;
  return true;
end
$$;

revoke all on hola.item_prices, hola.special_days, hola.effective_profiles,
  public.my_stand, public.stands from public, anon, authenticated, service_role;
revoke all on function hola.overnight_tail(date,time,time), hola.reset_owner_changes(), hola.lock_current_stand(text),
  public.set_item_price(text,text,integer,integer), public.set_special_hours(text,text,text,text,text)
  from public, anon, authenticated, service_role;

grant select on hola.item_prices, hola.special_days, hola.effective_profiles, public.stands to anon,authenticated;
grant select on public.my_stand to authenticated;
grant update(price) on hola.item_prices to authenticated;
grant insert(id,day,opens,closes), update(opens,closes), delete on hola.special_days to authenticated;
grant execute on function hola.overnight_tail(date,time,time) to anon,authenticated;
grant execute on function hola.lock_current_stand(text), public.set_item_price(text,text,integer,integer),
  public.set_special_hours(text,text,text,text,text) to authenticated;
notify pgrst, 'reload schema';
