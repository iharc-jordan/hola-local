# Operating the Hola Local pilot

All businesses share a single feed. **A fresh installation contains zero businesses.** Demo listings belong in the client’s example mode. Never import them into a live feed.

## Deploy and check

1. Use an isolated Supabase project on PostgreSQL 15 or newer. As the database operator, apply [the stand schema](migrations/20261229022209_owner_approved_stands.sql) first and then [the owner policy update](migrations/20261229023129_owner_auth_initplan.sql). Skip versions already installed. Keep the Data API enabled for `public`. Leave `hola` out of the exposed schemas and any public replication feeds.
2. For an isolated test project, run the entire [policy test](tests/policies.sql) as `postgres` in **one** SQL Editor request. It creates temporary test identities inside a transaction, impersonates API roles, asserts allowed and forbidden operations and rolls back. Use a fresh test project without integrations that react to user creation. A failure aborts the transaction. Run `rollback;` if your SQL console leaves it open.
3. Run Supabase’s security and performance advisors. `hola.reviews` deliberately has RLS enabled with no client policies. Keep its contents operator-only. A fresh anonymous read of `public.stands` should return `[]`. Test the real login and owner flow separately with a nonproduction account.
4. Use invitation-only Auth for the pilot. Disable public signups and anonymous sign-ins. The client needs the project URL and a publishable key only. Never use a secret or service-role key in a client, QR, repository or handout.

The two views use the caller’s privileges and enforce the publication rules. Private tables use row level security. Only the assigned, signed-in owner can change status or withdraw. The assignment lives in the database, so changing profile metadata grants no access. See [Supabase Data API permissions](https://supabase.com/docs/guides/api/securing-your-api) and [row level security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Onboard one consenting business

First have the owner review the actual Spanish and English text, portions, prices, public location, pickup rules and contact route on their phone. Check the pin and WhatsApp destination with them. Omit a private address or personal number. Keep the owner’s approval record and reviewer identity in a separate private location. Assign a unique reference, for example `review-0001`. Confirm the owner’s permanent Auth account and copy its UUID from Authentication → Users. Never request their login credentials.

Prepare one UTF-8 JSON object without a byte order mark outside the repository. Keep it under 64 KiB after JSON serialization. Use **exactly** these fields. The runtime fields `verifiedAt`, `updatedAt`, `until`, `status` and `unavailable` are server-managed.

| Field | Format |
|---|---|
| `id` | Permanent slug of 1–64 lowercase ASCII letters, digits or hyphens. Start with a letter or digit. Reserve `demo-` for examples. |
| `name` | Public trading name, up to 120 characters. |
| `kind`, `art` | Choose `food`, `treat` or `laundry`. Choose `tacos`, `corn`, `ice`, `wash` or `stand`. |
| `tagline`, `landmark`, `hours` | Each is a bilingual object with exactly `es` and `en` nonempty strings up to 360 characters each. Usual hours are descriptive. |
| `payments` | Nonempty array of distinct values from `cash`, `card`, `transfer`. |
| `mapsUrl`, `whatsapp` | Both keys are required. Use JSON `null` for an omitted destination. Prefer a full HTTPS link under `maps.apple.com/` or `www.google.com/maps/`. Verify the destination in person. Use 8–15 international digits, no plus or leading zero, for an approved business WhatsApp. |
| `items` | Array of 1–60 objects. Each has a unique `id` using the slug syntax with underscores also allowed after the first character, bilingual `name` and `detail`, integer `price` of 1–999999 MXN per unit and boolean `meal`. Verify quantity and unit in both languages. |

Use a parameterized database client where possible. For the SQL Editor, encode the JSON locally first, so quotes in business copy cannot change the SQL. Base64 is reversible. Handle it like the original file. This PowerShell expression prints the encoded value.

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path -LiteralPath '.\reviewed.json').Path))
```

Replace the placeholders below with the UUID, encoded copy, actual verification and consent times including their UTC offsets, and a unique 3–80 character evidence reference. Use simple letters, digits and hyphens for references. Run as the operator. **Success publishes immediately.**

```sql
select hola.approve_stand(
  p_user_id      => '<auth-user-uuid>'::uuid,
  p_profile      => convert_from(decode('<base64-profile>', 'base64'), 'UTF8')::jsonb,
  p_verified_at  => '<verified-instant-with-offset>'::timestamptz,
  p_consented_at => '<consent-instant-with-offset>'::timestamptz,
  p_reference    => '<unique-review-reference>'
);
```

One owner can manage one stand. The call returns its ID. Verify the public view and owner’s identity on a second device. Hand over the stable menu link and an export of the approved copy. To correct or renew a listing, repeat the review with a new reference. Changes to the copy or reactivation after withdrawal require fresh permission. Each approval resets status to `unknown`. Review events are in `hola.reviews`. The underlying evidence stays separate.

## Client contract

Use the `apikey` header with a publishable key. For authenticated calls include `Authorization: Bearer <owner-access-token>`. For POST use `Content-Type: application/json`.

| Request under `/rest/v1/` | Result |
|---|---|
| `GET stands?select=*&order=id.asc` | Array of public profiles and the five runtime fields. No owner identifiers, emails or evidence references. |
| `GET my_stand?select=id` | Authenticated only. One ID object in an array, or `[]` when there is no current assignment. |
| `POST rpc/set_stand_status` with `{"p_id":"<slug>","p_status":"open","p_minutes":60,"p_unavailable":["<item-id>"]}` | Returns `true`. Status is `open`, `sold_out`, `closed` or `rain`. Duration is 30, 60, 120, 180 or 240 minutes. Use distinct menu IDs for unavailable items only while open, otherwise `[]`. |
| `POST rpc/withdraw_stand` with `{"p_id":"<slug>"}` | Returns `true`. Both views immediately omit the listing. Owner updates are disabled until a new review. |

Check for HTTP errors and re-fetch after changes. Do not cache live responses. Expired status becomes `unknown`, both status timestamps become null and unavailable items clear. The listing disappears 720 hours after verification. A status post never extends that deadline. On expiry, a failed refresh or a missing row, stop showing the previous live claim. Prior printouts and files already shared with others cannot be recalled.

## Export and remove

The operator can export the exact public copy, even after it has expired or been withdrawn. Give the verified owner only the JSON value in the `profile` field.

```sql
select profile from hola.cards where id = '<stand-id>';
```

For permanent removal, verify the owner, offer an export first and substitute their exact ID, Auth UUID and a new private evidence reference. Run this as one statement. It deletes the profile and assignment together and records removal. The UUID and slug must both match.

```sql
do $remove$
begin
  with removed as (
    delete from hola.cards c using hola.owners o
    where c.id = o.id and c.id = '<stand-id>' and o.user_id = '<auth-user-uuid>'::uuid
    returning c.id, o.user_id, c.verified_at, c.consented_at, c.state, c.posted_at
  )
  insert into hola.reviews(reference,stand_id,action,user_id,verified_at,consented_at,prior_withdrawal)
  select '<unique-removal-reference>', id, 'removed', user_id, verified_at, consented_at,
         case when state = 'withdrawn' then posted_at end
  from removed;
  if not found then raise exception 'No matching stand and owner'; end if;
end
$remove$;
```

Recheck the public URL and assignment, retire printed links, and revoke sessions before deleting a dedicated Auth user. Removing the assignment prevents a still-valid token from posting. The audit log keeps the reference, slug and dates. Deleting the Auth user nulls its UUID in that log. Follow the agreed retention policy for private records. Never transfer an old slug to an unrelated business.
