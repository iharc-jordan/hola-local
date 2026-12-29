-- A private pilot uses all operational features without releasing businesses.
-- An organizer's practice stands do not appear in another organizer's roster.
alter table hola.desk_invites add column personal boolean not null default false
  check(not personal or practice);
alter table hola.desk_accounts add column sponsor uuid
  references hola.desk_accounts(user_id) on delete set null;
create index desk_owner_sponsor on hola.desk_accounts(sponsor);
create table hola.desk_views (
  stand_id text primary key references hola.cards(id) on delete cascade,
  digest text unique not null check(length(digest)=64),
  ends timestamptz not null
);
create index desk_view_expiry on hola.desk_views(ends);
alter table hola.desk_views enable row level security;
revoke all on hola.desk_views from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
