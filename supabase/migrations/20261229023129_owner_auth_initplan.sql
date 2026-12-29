-- Resolve each JWT helper once per request statement. Keep the same owner/guest rules.
alter policy own_assignment on hola.owners
  using (user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') = 'false');
