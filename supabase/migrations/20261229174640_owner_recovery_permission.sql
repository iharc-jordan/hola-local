-- A one-time delegation to the original organizer is optional.
-- The owner's own recovery code is independent and remains the default.
alter table hola.desk_accounts add column allow_assist boolean not null default false
  check (kind='owner' or not allow_assist);
