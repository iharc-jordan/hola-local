# Hola Local – Playa del Carmen

**Two people, 200 pesos. What can we order in Selvanova tonight?**

A single bilingual iPhone app and responsive website for the neighborhood. Customers can plan a meal, check current prices or build a Spanish order card. A stand can maintain its own menu, announce a rain break and track a shift. The browser works on phones and laptops without an install.

**Private rehearsal.** The hosted site is for personal testing with fictional details. The four built-in examples have simulated prices and availability. Accounts in the current pilot use a separate private mode. They cannot place their test menus in the public directory. Do not enter real contact, customer or financial details here.

[Explore in Spanish](https://hola-local-playa.vercel.app/?demo=1&lang=es) · [Explore in English](https://hola-local-playa.vercel.app/?demo=1&lang=en) · [Try the sample owner controls](https://hola-local-playa.vercel.app/?owner=1&demo=1&lang=es) · [Mi negocio](https://hola-local-playa.vercel.app/manage.html?lang=es) · [Business sign-in](https://hola-local-playa.vercel.app/manage.html?lang=en)

## Try both sides

1. **Organizer.** Sign in under *My business*. Use your private activation once if this is your first visit. Choose *Add a business* in the iPhone app or *Set up a business* on the web. Enter a fictional landmark, hours, payment methods and example items. If you need a laptop, save the reviewed draft. It follows the organizer account for up to 48 hours.
2. **Handoff.** Review the card together. Create the private handoff QR. On another device, scan with the normal camera, then enter the six digits shown separately. No email, developer console or app install is required. The link lasts 20 minutes. An unclaimed setup can be resumed for up to 48 hours. Replacing a QR cancels its predecessor.
3. **Owner.** Choose a separate password. Check the data and accept the rehearsal. Save the displayed username and personal recovery code privately. Sign in to the same account on the iPhone app, mobile web or desktop. The organizer keeps a list of handoffs. The owner controls the menu and cash records.
4. **Customer.** The owner chooses *Test QR* to show a private menu on another phone. A customer can switch languages, choose quantities and show an order in Spanish. This link leaves out phone numbers, map and delivery links, credentials and business records. It ends after 20 minutes or earlier if disabled. Reopen *Test QR* to end a previous preview on any signed-in owner device. It never places orders.
5. **Operations.** Mark unavailable items, change a price, set today’s or tomorrow’s hours, or show one of four time-limited notices. Review a menu every 30 days. An owner can keep using the register and edit prices privately after hiding the listing.
6. **Recovery.** Owners keep their own recovery code. Optional in-person recovery is off by default and gives a trusted organizer significant power, including potential access to private records following a reset. It requires explicit authorization and the organizer's password. Revocation invalidates pending recovery QRs. Successful assisted recovery turns the option back off.

## Close a test shift

In *Sales & expenses* enter 200 MXN in cash before confirming *Open shift*. A blank amount opens at zero. Sell two tacos at 27 MXN each. A customer pays 100 MXN and gets 46 back. Record 18.50 MXN for supplies. The expected count is **235.50 MXN**. Compare the closing report with the shift CSV. Open *Last 7 days* for daily figures, average sale, top items by quantity and payment methods. The report uses Playa time, including today so far. These are register records. They do not process payments, report profit or issue tax invoices.

*Orders* includes editable examples of Uber Eats and Rappi restaurant links and bilingual WhatsApp reply templates. The practice preview checks the link format locally. It does not open a store, send a message, sync menus or import orders. On an independently configured public deployment an owner can approve restaurant links and an optional WhatsApp number. The customer confirms any handoff to a third-party service.

## Without an account

- **At any stand** choose *Build an order* or *Armar pedido*. Enter the name and unit price from the sign. Two tacos at 35 pesos each cost 70 pesos. With 200 pesos, the change is 130. The Spanish order card leaves out the cash and the split.
- **Before losing signal** open the [counter](https://hola-local-playa.vercel.app/?counter=1&lang=en) while online. In a supporting browser tap *Save offline → Save tools*. Bookmark that counter URL. In Spanish, use *Guardar sin conexión → Guardar herramientas*. After verification, reopen it in the same browser for the phrasebook, calculator and blank menu maker. Use *Saved offline* to check or remove the copy. Listings, availability and owner sign-in need an internet connection.
- **For dinner** open the [examples](https://hola-local-playa.vercel.app/?demo=1&lang=en), set two people and 200 MXN, then choose Taquitos del Sol. Two orders of three tacos cost 150. Add two hibiscus drinks to reach 200. No payment or order is sent.
- **For a regular** save up to eight personal counter orders on this iPhone or browser. Check the prices against the sign before using a saved order again. Cash, the split and unfinished items stay out of storage. A linked menu also supports favorites and saved combinations in the iPhone app.
- **For an owner** [make a downloadable menu](https://hola-local-playa.vercel.app/menu.html?lang=es) with up to ten items in Spanish and optional English. Save an image for the counter and a JSON file to make changes later. Creating a menu runs in your browser. It does not publish or enroll the stand.

## Development and verification

- With Node 24, run `node --test tests/*.test.mjs`. For the isolated database regression suite, follow [the in-memory test instructions](supabase/tests/README.md). The separate [operator guide](supabase/README.md) explains the trust boundaries, real Auth tests and deployment.
- Run `python -m http.server 8000 --bind 127.0.0.1 --directory web` for the [public demo](http://127.0.0.1:8000/?demo=1&lang=en). A static file server includes no private API. Full sign-in requires the HTTPS handler under `web/api` at the configured origin and the matching database service.
- Open `ios/HolaLocal.xcodeproj` in Xcode 26. Choose **HolaLocal** and an iPhone simulator running iOS 17 or newer. Keep the sibling `web/` folder for artwork and JSON. Use **Product → Test** for UI paths. The debug-only simulator scenes use fictional fixtures. The full CI run scans a QR from the simulator screen into the mobile browser flow and drives the native register against an isolated in-memory database with simulated Auth. Device and release builds omit all test transports.
- To check shared Swift logic on a Mac run `swiftc ios/HolaLocal/Market.swift ios/HolaLocal/StandSetupProfile.swift ios/HolaLocal/SalesBook.swift ios/Checks/MarketChecks.swift -o /tmp/market-checks && /tmp/market-checks`.
- After changing web assets, run `node tools/offline-assets.mjs` and the Node tests. The optional service worker validates a fixed list of public files. Keep LF line endings and serve exact bytes over HTTPS. Private management, sales and current listings require connectivity.
- The manual [iPhone checks](.github/workflows/check.yml) run without signing credentials. The separate [internal archive](.github/workflows/internal.yml) requires the repository owner, a reviewed main revision and a protected main-only environment. Only an encrypted archive leaves the runner. Remove temporary signing inputs promptly after every attempt. Keep App Store Connect keys off GitHub.

## Artwork and libraries

Original drawings live in `tools/art` and `tools/identity`. The Fraunces font is distributed under the SIL Open Font License in the resource folders. QR codes are rendered locally using [qrcode-generator](web/vendor/qrcode-LICENSE.txt) on the web and Core Image on iPhone. The web and server copies of the restaurant URL checker must remain identical.
