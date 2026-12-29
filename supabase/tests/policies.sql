-- Run all of this file together as postgres on a disposable Supabase project only.
-- Fixtures have no login credentials, emails, phone numbers or external destinations.
-- The script tests database permissions, not Auth token issuance or network transport.
begin;
set local plpgsql.check_asserts = on;
do $checks$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  newcomer uuid := gen_random_uuid();
  key text := 'test-' || gen_random_uuid()::text;
  sa text := key || '-a';
  sb text := key || '-b';
  t timestamptz := statement_timestamp();
  profile jsonb := jsonb_build_object('id',sa) || '{
    "name":"Fictional SQL fixture","kind":"food","art":"stand",
    "tagline":{"es":"Ejemplo","en":"Sample"},"landmark":{"es":"A","en":"A"},
    "hours":{"es":"Horario","en":"Hours"},"payments":["cash","transfer"],
    "mapsUrl":null,"whatsapp":null,
    "items":[{"id":"plate","name":{"es":"Plato","en":"Plate"},
      "detail":{"es":"Uno","en":"One"},"price":39,"meal":true},
      {"id":"drink","name":{"es":"Agua","en":"Water"},
      "detail":{"es":"Una","en":"One"},"price":10,"meal":false}]}'::jsonb;
  keys text[] := array['id','name','kind','art','tagline','landmark','hours','payments','mapsUrl',
                        'whatsapp','verifiedAt','status','until','updatedAt','unavailable','items','specialHours','channels'];
  doc jsonb;
  mins integer;
  st text;
  rel regclass;
begin
  for rel in select c.oid::regclass from pg_class c join pg_namespace n on n.oid=c.relnamespace
             where n.nspname='hola' and c.relkind='r' and c.relname like 'desk\_%' loop
    assert (select relrowsecurity from pg_class where oid=rel), 'Desk requires row-level security';
    assert not has_table_privilege('anon',rel,'select,insert,update,delete'), 'Guest access to a private desk table';
    assert not has_table_privilege('authenticated',rel,'select,insert,update,delete'), 'Direct access to a private desk table';
  end loop;
  insert into auth.users(id,role,aud,is_anonymous,email_confirmed_at) values
    (a,'authenticated','authenticated',false,t),
    (b,'authenticated','authenticated',false,t),
    (newcomer,'authenticated','authenticated',false,t);

  perform hola.approve_stand(a,profile,t,t,key || '-1');
  perform hola.approve_stand(b,profile || jsonb_build_object('id',sb),t,t,key || '-2');
  assert (select count(*) = 2 from hola.reviews where stand_id in (sa,sb)), 'Review log missing';
  assert hola.valid_profile(profile || '{"mapsUrl":"https://maps.apple.com/?ll=20.6,-87.1"}'::jsonb);
  assert hola.valid_profile(profile || '{"mapsUrl":"https://www.google.com/maps/search/?api=1&query=test"}'::jsonb);
  assert not hola.valid_profile(profile || '{"mapsUrl":"https://maps.apple.com.example.org/x"}'::jsonb);
  assert not hola.valid_profile(profile || '{"mapsUrl":"https://www.google.com@other.invalid/maps/test"}'::jsonb);
  assert not hola.valid_profile(profile || '{"mapsUrl":"javascript:alert(1)"}'::jsonb);
  assert not hola.valid_profile(profile || '{"internal":"private"}'::jsonb);
  assert not hola.valid_profile(jsonb_set(profile,'{items,0,email}','"hidden"'));
  assert not hola.valid_profile(jsonb_set(profile,'{items,1,id}','"plate"'));
  assert not hola.valid_profile(jsonb_set(profile,'{items,0,price}','1.4'));
  assert not hola.valid_profile(profile || '{"whatsapp":"+bad"}'::jsonb);

  begin
    perform hola.approve_stand(a,profile || jsonb_build_object('id',key||'-extra'),t,t,key||'-3');
    raise exception 'Owner assigned a second stand'; exception when unique_violation then null;
  end;
  begin
    perform hola.approve_stand(newcomer,profile,t,t,key||'-4');
    raise exception 'Stand reassigned without removal'; exception when unique_violation then null;
  end;
  insert into hola.cards(profile,verified_at,consented_at,approved_at) values
    (profile || jsonb_build_object('id',key||'-stale'), t - interval '720 hours',t,t),
    (profile || jsonb_build_object('id',key||'-future'),t + interval '1 minute',t,t),
    (profile || jsonb_build_object('id',key||'-pending'),t,t,null),
    (profile || jsonb_build_object('id',key||'-no-consent'),t,null,t);

  set local role anon;
  assert (select count(*) = 2 from public.stands where id like key || '%'), 'Unexpected guest rows';
  select to_jsonb(s) into doc from public.stands s where id = sa;
  assert doc->'channels'='{"uberEats":null,"rappi":null}'::jsonb, 'Unexpected default delivery settings';
  assert doc ?& keys and doc - keys = '{}'::jsonb, 'Extra or missing public fields';
  assert doc->>'status' = 'unknown' and doc->'until' = 'null'::jsonb and doc->'unavailable' = '[]'::jsonb;
  begin
    perform * from public.my_stand;
    raise exception 'Anonymous assignment read'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_stand_status(sa,'open',30,'{}');
    raise exception 'Anonymous publish'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.withdraw_stand(sa);
    raise exception 'Anonymous withdrawal'; exception when insufficient_privilege then null;
  end;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',newcomer::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',newcomer,'role','authenticated',
    'user_metadata',jsonb_build_object('stand',sa,'admin',true))::text,true);
  assert not exists (select from public.my_stand), 'Unassigned user obtained a stand';
  begin
    perform public.set_stand_status(sa,'open',30,'{}');
    raise exception 'Unassigned publish'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.withdraw_stand(sa);
    raise exception 'Unassigned withdrawal'; exception when insufficient_privilege then null;
  end;
  begin
    perform hola.approve_stand(newcomer,profile,t,t,key||'-5');
    raise exception 'Client can approve stands'; exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'is_anonymous',true)::text,true);
  assert not exists (select from public.my_stand), 'Anonymous-provider user accepted';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  assert (select array_agg(id) = array[sa] from public.my_stand);
  assert (select count(*) = 1 from hola.owners), 'Other owners visible';
  assert not has_table_privilege(current_user,'hola.reviews','select');
  assert not has_table_privilege(current_user,'public.stands','update');
  assert not has_column_privilege(current_user,'hola.cards','verified_at','update');
  begin
    update hola.cards set profile = '{}'::jsonb where id = sa;
    raise exception 'Owner changed reviewed copy'; exception when insufficient_privilege then null;
  end;
  begin
    update hola.owners set user_id = newcomer where id = sa;
    raise exception 'Owner changed assignment'; exception when insufficient_privilege then null;
  end;
  begin
    update hola.cards set state = 'open',minutes = 60,posted_at = t + interval '1 day' where id = sa;
    raise exception 'Forged time'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_stand_status(sb,'open',60,'{}');
    raise exception 'Cross-owner status'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.withdraw_stand(sb);
    raise exception 'Cross-owner withdrawal'; exception when insufficient_privilege then null;
  end;
  foreach mins in array array[null,0,1,31,59,90,239,241,1440] loop
    begin
      perform public.set_stand_status(sa,'open',mins,'{}');
      raise exception 'Invalid minutes %', mins; exception when invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.set_stand_status(sa,'withdrawn',60,'{}');
    raise exception 'Invalid status'; exception when invalid_parameter_value then null;
  end;
  begin
    perform public.set_stand_status(sa,'open',60,array['missing']);
    raise exception 'Unknown item'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_stand_status(sa,'open',60,array['plate','plate']);
    raise exception 'Duplicate item'; exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_stand_status(sa,'rain',60,array['drink']);
    raise exception 'Items outside open state'; exception when invalid_parameter_value then null;
  end;
  foreach st in array array['rain','closed','sold_out','open'] loop
    foreach mins in array array[30,60,120,180,240] loop
      perform public.set_stand_status(sa,st,mins,'{}');
      assert (select status = st and "updatedAt" = t and "until" = t + make_interval(mins => mins)
              from public.stands where id = sa), 'Status or expiry mismatch';
    end loop;
  end loop;
  perform public.set_stand_status(sa,'open',60,array['drink']);
  reset role;
  set local role anon;
  assert (select status = 'open' and unavailable = array['drink'] from public.stands where id = sa);
  assert (select status = 'unknown' from public.stands where id = sb);
  reset role;

  -- Simulate one-hour status expiry, then a verification nearing expiry.
  update hola.cards set posted_at = t - interval '60 minutes' where id = sa;
  assert (select status = 'unknown' and "updatedAt" is null and "until" is null
          and unavailable = '{}' from public.stands where id = sa);
  update hola.cards set verified_at = t - interval '719 hours 55 minutes' where id = sb;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  assert (select array_agg(id) = array[sb] from public.my_stand);
  perform public.set_stand_status(sb,'open',240,'{}');
  assert (select "until" = t + interval '5 minutes' from public.stands where id = sb);
  reset role;
  update hola.cards set verified_at = t - interval '720 hours' where id = sb;
  set local role authenticated;
  assert not exists (select from public.my_stand);
  begin
    perform public.set_stand_status(sb,'open',60,'{}');
    raise exception 'Expired menu revived'; exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  perform public.withdraw_stand(sa);
  assert not exists (select from public.my_stand);
  assert not exists (select from public.stands where id = sa);
  begin
    perform public.set_stand_status(sa,'open',60,'{}');
    raise exception 'Withdrawn menu revived'; exception when insufficient_privilege then null;
  end;
  update hola.cards set state='open',minutes=60,posted_at=t where id=sa;
  assert not found, 'Direct reactivation';
  reset role;
  set local role anon;
  assert not exists (select from public.stands where id like key || '%'), 'Withdrawn or stale menu visible';
  reset role;
  begin
    perform hola.approve_stand(a,profile,t,t,key||'-6');
    raise exception 'Replayed withdrawn consent'; exception when invalid_parameter_value then null;
  end;
end
$checks$;
select 'PASS — publication, assignment, role isolation, expiry and withdrawal' as result;
rollback;
