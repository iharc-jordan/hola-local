# Local desk regression

Use Node 24 and npm from the repository root. Install the pinned test dependency once, then run the second command whenever the desk, ledger or migrations change.

```sh
npm --prefix supabase/tests install --ignore-scripts --no-audit --no-fund --no-save --no-package-lock @electric-sql/pglite@0.3.16
node --test supabase/tests/desk.mjs
```

The tests run offline. Each case starts a fresh in-memory PostgreSQL database, checks for empty tables, applies the repository migrations and creates synthetic accounts. No Supabase project, environment variables, credentials, database server or open ports are required. The tests accept no target arguments and discard their own database on completion.

The suite exercises the actual desk handler and anonymous listing view, including handoff expiry, private previews, hidden menu changes, sales retries, seven-day totals in Playa time and account deletion.

Assisted recovery starts off unless the owner explicitly opts in. Tests cover both roles, password confirmation, revocation and removal of the original organizer. A self-service reset invalidates pending codes while keeping the owner's preference. Completing an assisted reset turns assistance off.

Auth is simulated and queries use one connection. Run the separate SQL policy suites and local service integration checks for real Auth, concurrent database sessions and the HTTP delivery layer.
