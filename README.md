# Hola Local · Playa del Carmen

A bilingual neighborhood pilot for Selvanova. One native iPhone app and a shareable mobile page use the same menu, prices and time-limited owner updates. Pick dinner for two within a peso budget and show an order in Spanish at the counter.

**The included menus are fictional.** They illustrate the workflow without attaching real phone numbers or directions. An actual listing needs owner consent and local verification. Purchases, payments and customer accounts are outside this pilot.

## Layout

- `ios/` contains the SwiftUI app, Xcode project and Foundation checks.
- `web/` contains the install-free companion, shared art, public client configuration and examples.
- `supabase/` contains Postgres migrations and rollback-only policy tests.
- `tools/` contains artwork sources and build helpers.

The customer feed uses a Supabase publishable key. Database grants and row policies keep assignments and evidence private. Owners can set availability for a limited interval or withdraw. The client does not get an administrative key.

## Development

With Node 24, run `node --test tests/*.test.mjs`. On macOS with recent Xcode, run `swiftc ios/HolaLocal/Market.swift ios/Checks/MarketChecks.swift -o /tmp/market-checks && /tmp/market-checks` from the repository root. Use the shared HolaLocal scheme in Xcode and keep the sibling web resources beside ios.

The Fraunces family and the custom static instance are distributed under the SIL Open Font License in the corresponding resource folders. The original illustrations are authored under `tools/art` and `tools/identity`. No vendor photos, personal notes or signing materials belong here.
