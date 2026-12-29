-- Disposable Supabase project only. Run this entire file together as postgres.
-- Checks live status, typed owner changes, scoped grants and the operator export.
begin;
set local plpgsql.check_asserts = on;
set local timezone = 'Pacific/Kiritimati';
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  sa text := 'edit-' || gen_random_uuid()::text;
  sb text := sa || '-b';
  t timestamptz := statement_timestamp();
  local_now timestamp := t at time zone 'America/Cancun';
  today date := local_now::date;
  d text := to_char(today,'YYYY-MM-DD');
  d1 text := to_char(today+1,'YYYY-MM-DD');
  d0 text := to_char(today-1,'YYYY-MM-DD');
  carry integer := case when local_now::time < time '23:58' then 1 else 0 end;
  base jsonb := jsonb_build_object('id',sa) || '{
    "name":"Fictional menu","kind":"food","art":"stand",
    "tagline":{"es":"Ejemplo","en":"Example"},"landmark":{"es":"A","en":"A"},
    "hours":{"es":"Horario","en":"Hours"},"payments":["cash"],
    "mapsUrl":null,"whatsapp":null,"items":[
      {"id":"z","name":{"es":"Z","en":"Z"},"detail":{"es":"Una","en":"One"},"price":49,"meal":true},
      {"id":"a","name":{"es":"A","en":"A"},"detail":{"es":"Una","en":"One"},"price":11,"meal":false}
    ]}'::jsonb;
  frozen jsonb;
  rows jsonb;
  bad record;
  price_try integer;
begin
  insert into auth.users(id,role,aud,is_anonymous,email_confirmed_at) values
    (a,'authenticated','authenticated',false,t),
    (b,'authenticated','authenticated',false,t),
    (stranger,'authenticated','authenticated',false,t);
  perform hola.approve_stand(a,base,t,t,sa||'-review');
  perform hola.approve_stand(b,base || jsonb_build_object('id',sb),t,t,sb||'-review');
  assert (select count(*)=2 from hola.item_prices where id=sa);
  assert (select "specialHours"='[]'::jsonb and items=base->'items' from public.stands where id=sa);

  -- Simulate a prior service, a past-midnight carryover and an expired closure.
  insert into hola.special_days(id,day,opens,closes) values
    (sa,today-2,'19:00','01:00'),(sa,today-1,'23:59','23:58'),
    (sb,today-1,null,null);
  assert (select jsonb_array_length("specialHours")=carry from public.stands where id=sa);
  assert (select "specialHours"='[]'::jsonb from public.stands where id=sb);

  set local role anon;
  assert not has_table_privilege(current_user,'public.stands','update');
  begin
    perform public.set_item_price(sa,'z',49,50);
    raise exception 'Guest changed a price'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_special_hours(sa,d,'closed',null,null);
    raise exception 'Guest changed hours'; exception when insufficient_privilege then null;
  end;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',stranger::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',stranger,'role','authenticated',
    'user_metadata',jsonb_build_object('stand',sa,'admin',true))::text,true);
  begin
    perform public.set_item_price(sa,'z',49,50);
    raise exception 'Stranger changed price'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_special_hours(sa,d,'closed',null,null);
    raise exception 'Stranger changed hours'; exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'is_anonymous',true)::text,true);
  begin
    perform public.set_item_price(sa,'z',49,50);
    raise exception 'Guest provider changed price'; exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  assert not has_column_privilege(current_user,'hola.cards','profile','update');
  assert not has_column_privilege(current_user,'hola.item_prices','item_id','update');
  assert not has_column_privilege(current_user,'hola.special_days','day','update');
  begin
    insert into hola.item_prices values (sa,'forged',1);
    raise exception 'Forged item'; exception when insufficient_privilege then null;
  end;
  begin
    insert into hola.special_days values (sa,today+2,null,null);
    raise exception 'Far-future direct insert'; exception when insufficient_privilege then null;
  end;
  begin
    insert into hola.special_days values (sb,today,null,null);
    raise exception 'Cross-owner direct insert'; exception when insufficient_privilege then null;
  end;
  update hola.item_prices set price=500 where id=sb;
  assert not found,'Cross-owner direct update';
  begin
    perform public.set_item_price(sb,'a',11,55);
    raise exception 'Cross-owner price'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_special_hours(sb,d,'closed',null,null);
    raise exception 'Cross-owner closure'; exception when insufficient_privilege then null;
  end;
  foreach price_try in array array[null,-4,0,1000000] loop
    begin
      perform public.set_item_price(sa,'z',49,price_try);
      raise exception 'Out-of-range price'; exception when invalid_parameter_value then null;
    end;
    begin
      perform public.set_item_price(sa,'z',price_try,88);
      raise exception 'Out-of-range expected price'; exception when invalid_parameter_value then null;
    end;
  end loop;
  for bad in select * from (values
    (null,'closed',null,null),(d0,'clear',null,null),(to_char(today+2,'YYYY-MM-DD'),'closed',null,null),
    ('2099-02-30','closed',null,null),(d||' ','closed',null,null),
    (d,null,null,null),(d,'open',null,null),(d,'closed','10:00',null),
    (d,'clear',null,'21:00'),(d,'hours',null,'18:00'),(d,'hours','01:00',null),
    (d,'hours','18:00','18:00'),(d,'hours','9:55','10:55'),(d,'hours','24:00','01:00'),
    (d,'hours','00:60','12:50'),(d,'hours','09:01:01','10:05')
  ) as x(day,mode,opens,closes) loop
    begin
      perform public.set_special_hours(sa,bad.day,bad.mode,bad.opens,bad.closes);
      raise exception 'Invalid date or time passed %',bad; exception when invalid_parameter_value then null;
    end;
  end loop;
  if carry=1 then
    delete from hola.special_days where id=sa and day=today-1;
    assert not found,'Prior overnight tail was mutable';
    begin
      update hola.special_days set closes='01:00' where id=sa and day=today-1;
      assert not found,'Updated a carryover'; exception when insufficient_privilege then null;
    end;
  end if;

  -- The current status wins. Neither owner change can refresh any timestamp.
  perform public.set_stand_status(sa,'open',30,array['a']);
  select to_jsonb(s)-array['items','specialHours'] into frozen from public.stands s where id=sa;
  assert public.set_item_price(sa,'z',49,1);
  assert public.set_item_price(sa,'z',1,999999);
  assert public.set_item_price(sa,'a',11,25);
  begin
    perform public.set_item_price(sa,'z',49,88);
    raise exception 'Stale price changed'; exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.set_item_price(sa,'missing',49,88);
    raise exception 'Missing item accepted'; exception when sqlstate 'PT409' then null;
  end;
  assert public.set_special_hours(sa,d1,'hours','18:00','01:20');
  assert public.set_special_hours(sa,d,'closed',null,null);
  select "specialHours" into rows from public.stands where id=sa;
  assert jsonb_array_length(rows)=2+carry;
  if carry=1 then assert rows->0->>'day'=d0; end if;
  assert rows->carry=jsonb_build_object('day',d,'mode','closed','opens',null,'closes',null);
  assert rows->(carry+1)=jsonb_build_object('day',d1,'mode','hours','opens','18:00','closes','01:20');
  assert (select count(*)=2+carry from hola.special_days where id=sa),'Stale rows not pruned';
  assert public.set_special_hours(sa,d1,'hours','07:15','19:30');
  assert (select "specialHours"->(carry+1)->>'opens'='07:15' from public.stands where id=sa);
  assert public.set_special_hours(sa,d1,'clear',null,null);
  assert public.set_special_hours(sa,d1,'clear',null,null);
  assert (select jsonb_array_length("specialHours")=1+carry from public.stands where id=sa);
  reset role;

  set local role anon;
  assert (select to_jsonb(s)-array['items','specialHours']=frozen from public.stands s where id=sa);
  assert (select items=jsonb_set(jsonb_set(base->'items','{0,price}','999999'),'{1,price}','25')
     and status='open' and unavailable=array['a'] and "specialHours"->carry->>'mode'='closed'
     from public.stands where id=sa);
  assert (select items=base->'items' and "specialHours"='[]'::jsonb from public.stands where id=sb);
  reset role;
  assert (select profile=base from hola.cards where id=sa),'Reviewed copy was edited';
  assert (select profile=jsonb_set(jsonb_set(base,'{items,0,price}','999999'),'{items,1,price}','25')
          from hola.effective_profiles where id=sa),'Incorrect effective export';

  -- Re-approval resets all changes even in one transaction at a single timestamp.
  perform hola.approve_stand(a,base,t,t,sa||'-review2');
  assert (select items=base->'items' and "specialHours"='[]'::jsonb and status='unknown'
          from public.stands where id=sa);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  assert public.set_item_price(sb,'a',11,18);
  assert public.set_special_hours(sb,d1,'closed',null,null);
  assert public.withdraw_stand(sb);
  assert not exists(select from public.stands where id=sb);
  assert not exists(select from hola.item_prices where id=sb);
  assert not exists(select from hola.special_days where id=sb);
  begin
    perform public.set_special_hours(sb,d,'closed',null,null);
    raise exception 'Withdrawn hours accepted'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_item_price(sb,'a',18,50);
    raise exception 'Withdrawn price accepted'; exception when insufficient_privilege then null;
  end;
  reset role;
  assert (select profile#>>'{items,1,price}'='18' from hola.effective_profiles where id=sb);
  update hola.cards set verified_at=t-interval '720 hours' where id=sa;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  begin
    perform public.set_item_price(sa,'z',49,88);
    raise exception 'Stale stand price accepted'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_special_hours(sa,d,'closed',null,null);
    raise exception 'Stale stand hours accepted'; exception when insufficient_privilege then null;
  end;
  reset role;
  set local role anon;
  assert not exists(select from public.stands where id in (sa,sb));
  reset role;
  delete from hola.cards where id in (sa,sb);
  assert not exists(select from hola.item_prices where id in (sa,sb));
  assert not exists(select from hola.special_days where id in (sa,sb));
end
$test$;
select 'PASS — owner changes, scoped permissions, stale prices, Playa dates and withdrawal' as result;
rollback;
