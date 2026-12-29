# Hola Local – Playa del Carmen

**Two people. 200 pesos. What can we order in Selvanova tonight?**

Hola Local is a bilingual neighborhood pilot for people who live here, people visiting and the small businesses that serve them. One SwiftUI app and a mobile website share menus and time-limited owner updates. The [counter tool](https://hola-local-playa.vercel.app/?counter=1&lang=en) works even at an unlisted food stand.

[En español](https://hola-local-playa.vercel.app/?lang=es) · [English](https://hola-local-playa.vercel.app/?lang=en) · [Probar como negocio](https://hola-local-playa.vercel.app/?owner=1&demo=1&lang=es) · [Guest example](https://hola-local-playa.vercel.app/?welcome=1&demo=1&lang=en)

**All four sample businesses are fictional.** Their prices and availability are simulated. They have no contact or directions links. The first owner-approved profiles will replace the sample feed. A direct link to a missing real menu never opens a substitute listing.

## Try it in one minute

- **At any stand** choose *Build an order* or *Armar pedido*. Enter the name and unit price from the sign. Two tacos at 35 pesos each cost 70 pesos. With 200 pesos, the change is 130. The Spanish order card leaves out the cash and the split.
- **Before losing signal** open the [counter](https://hola-local-playa.vercel.app/?counter=1&lang=en) while online. In a supporting browser tap *Save offline → Save tools*. Bookmark that counter URL. In Spanish, use *Guardar sin conexión → Guardar herramientas*. After verification, reopen it in the same browser for the phrasebook, calculator and blank menu maker. Use *Saved offline* to check or remove the copy. Listings, availability and owner sign-in need an internet connection.
- **For dinner** open the [examples](https://hola-local-playa.vercel.app/?demo=1&lang=en), set two people and 200 MXN, then choose Taquitos del Sol. Two orders of three tacos cost 150. Add two hibiscus drinks to reach 200. No payment or order is sent.
- **For a regular** save up to eight personal counter orders on this iPhone or browser. Check the prices against the sign before using a saved order again. Cash, the split and unfinished items stay out of storage. A linked menu also supports favorites and saved combinations in the iPhone app.
- **For an owner** [make a downloadable menu](https://hola-local-playa.vercel.app/menu.html?lang=es) with up to ten items in Spanish and optional English. Save an image for the counter and a JSON file to make changes later. Creating a menu runs in your browser. It does not publish or enroll the stand.
- **For an approved listing** try a rain break, an item sellout, a new price or a closure tomorrow. These practice changes stay in the demo. Approved owners use a [browser sign-in](https://hola-local-playa.vercel.app/?owner=1&lang=es) on their own phone.

An owner approves both languages and can export or withdraw the listing. Availability expires after 30 minutes to four hours. Future hours are plans. A real menu needs another review after 30 days. Listings with equal availability rotate daily in local time. There are no sponsored positions or commissions.

## Run locally

- With Node 24, run `node --test tests/*.test.mjs` from the repository root.
- Run `python -m http.server 8000 --bind 127.0.0.1 --directory web` and open [the local demo](http://127.0.0.1:8000/?demo=1&lang=en). Keeping a page open is enough for a single visit. The optional offline download also works after the page closes. The iPhone counter is bundled for offline use.
- For iPhone, open `ios/HolaLocal.xcodeproj` in Xcode 26. Choose the shared **HolaLocal** scheme and an iPhone simulator running iOS 17 or newer. Keep the sibling `web/` folder in place for the artwork and JSON. No third-party runtime dependencies are required.
- On a Mac run `swiftc ios/HolaLocal/Market.swift ios/Checks/MarketChecks.swift -o /tmp/market-checks && /tmp/market-checks` from the repository root. Run **Product → Test** in Xcode for the UI paths. The sample screens use debug-only environment variables and isolated fixtures.

## Data and distribution

- After changing web assets, run `node tools/offline-assets.mjs` and `node --test tests/*.test.mjs` before deploying `web/` from the domain root. The service worker checks the bytes of each public tool file during installation. Use HTTPS, keep LF line endings and avoid transformations that inject scripts into HTML. Test from a clean browser and again after disabling the test server. The offline cache has no menu data, logins or owner API responses. Browser storage can be cleared or evicted.
- [Operator setup](supabase/README.md) covers owner consent, verified access, publication, withdrawal, removal, exports and rollback-only database checks. The public client uses a publishable key. Row policies and grants keep assignments and review evidence private.
- For a separate deployment configure your own backend in `web/config.json`. Update the website URL, the security policy in `web/vercel.json`, the associated domain, Apple app ID and signed entitlements together. Never place administrative credentials or owner information in this repository.
- The manual [iPhone checks](.github/workflows/check.yml) run without credentials. The separate [internal archive](.github/workflows/internal.yml) requires the repository owner, reviewed commit on main, an isolated main-only environment and short-lived access to distribution material. Only an encrypted archive leaves the runner. Release operators remove the temporary environment inputs after every attempt. The App Store Connect key stays off GitHub.

## Artwork

The original drawings are under `tools/art` and `tools/identity`. The Fraunces family and custom static instance are distributed under the SIL Open Font License in the corresponding resource folders. All displayed dishes are illustrations.
