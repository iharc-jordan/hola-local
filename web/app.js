import { localClock, localDate, money, statusOf, selectedMenu, bestMenuItem, findOptions, alternative, tally, quoteChanges,
  whatsappLink, directionsLink, spanishMessage, simulated, PEOPLE_LIMIT, QUANTITY_LIMIT } from './logic.js';
import { el, button, iconButton, externalLink, icon, art, title, label, lang, setLanguage, t, local,
  toast, close, dialog, modalVisible, stepper, shareTools, copy, storageRead, storageWrite } from './ui.js';
import { ownerPage } from './owners.js';
import { cleanDelivery } from './delivery.js';
import { playaDay, validSpecialHours, specialLabel } from './special.js';
// Load the counter with the page. It remains available if the signal drops at a stand.
import { counterPage } from './counter.js';

const main = document.querySelector('#main');
const header = document.querySelector('#header');
const notice = document.querySelector('#notice');
const footer = document.querySelector('#footer');
const freshFilters = () => ({ query: '', kind: 'all', cash: false, open: false, budget: null });
let filters = freshFilters();
let api;
let route = readRoute();
let baseFeed = null;
let feed = null;
let run = 0;
let loadingPage = null;
let lastRefresh = 0;
let lastDetail = null;
let refreshing;
let pendingRefresh = false;
let actionVersion = 0;
let lastPulse = '';
let lastMenu = null;
let changes = route.counter ? new Map() : readSamples();
let favorites = new Set();
const baskets = new Map();
const retired = new Map();
let updates;

// Owners signal public changes from a separate page. Never exchange credentials or a basket here.
function listenForListings() {
  if (updates || !window.BroadcastChannel) return;
  try {
    updates = new window.BroadcastChannel('hola-local.public');
    updates.onmessage = ({ data }) => {
      if (data?.removed && typeof data.removed === 'string') {
        forgetStand(data.removed);
      } else if (data?.refresh && !route.demo && !route.owner && !route.counter) {
        if (document.hidden || navigator.onLine === false || loadingPage === run) pendingRefresh = true;
        else reload(false, true);
      }
    };
  } catch { /* Some private browsers disable cross-tab messaging. */ }
}

function readSamples() {
  const rows = storageRead('samples').filter(x => Array.isArray(x) && x.length === 2 &&
    typeof x[0] === 'string' && x[0].startsWith('demo-') && x[1] && typeof x[1] === 'object' && !Array.isArray(x[1]));
  return new Map(rows);
}

function readRoute() {
  const query = new URLSearchParams(location.search);
  const installed = query.get('home') === '1' && query.get('counter') === '1';
  const fallback = installed && /^en(?:-|$)/i.test(navigator.language) ? 'en' : 'es';
  setLanguage(query.get('lang') || fallback);
  if (query.get('owner') === '1' && query.get('demo') !== '1') return { manage: true };
  if (query.get('counter') === '1') return { counter: true, demo: false };
  return {
    stand: query.get('stand'), owner: query.get('owner') === '1',
    welcome: query.get('welcome') === '1', demo: query.get('demo') === '1',
    saved: query.get('saved') === '1', sample: query.get('sample')
  };
}

const managementURL = () => '/manage.html?lang=' + lang;
const managementLink = (cls, ...children) => el('a', { href: managementURL(), class: cls }, children);
function shopLink() {
  const shop = managementLink('nav-link shop-nav', icon('store'),
    el('span', 'nav-text', t('Mi negocio', 'My business')));
  shop.setAttribute('aria-label', t('Mi negocio', 'My business'));
  return shop;
}

function openManagement() {
  // Keep old printed owner links useful. Only language belongs on the new login page.
  run++;
  const titleText = t('Mi negocio', 'My business');
  pageTitle(titleText);
  header.replaceChildren(brand());
  notice.replaceChildren();
  notice.hidden = true;
  footer.replaceChildren();
  main.replaceChildren(el('section', 'entry narrow', title(titleText),
    managementLink('button primary', t('Abrir mi negocio', 'Open my business'), icon('right'))));
  location.replace(managementURL());
}

function href(to = {}) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  if (to.counter) url.searchParams.set('counter', '1');
  else if (to.owner) {
    url.searchParams.set('owner', '1');
    if (to.demo && to.sample) url.searchParams.set('sample', to.sample);
  }
  else if (to.stand) url.searchParams.set('stand', to.stand);
  else if (to.welcome) url.searchParams.set('welcome', '1');
  else if (to.saved) url.searchParams.set('saved', '1');
  url.searchParams.set('lang', to.lang || lang);
  if (!to.counter && (to.demo ?? route.demo)) url.searchParams.set('demo', '1');
  return url.href;
}

function navigate(to, replace = false) {
  history[replace ? 'replaceState' : 'pushState']({}, '', href(to));
  routeChanged();
}

function link(to, cls, ...children) {
  return el('a', { class: cls, href: href(to), onclick: event => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.shiftKey ||
      event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (cls === 'brand') filters = freshFilters();
    navigate(to);
  } }, children);
}

function routeChanged() {
  run++;
  actionVersion++;
  if (modalVisible()) close();
  const previous = route;
  route = readRoute();
  if (route.manage) return openManagement();
  if (route.counter) {
    // A feed response from a page the user already left must not replace the editor.
    render();
    return;
  }
  if (previous.counter) changes = readSamples();
  if (previous.owner !== route.owner ||
      (previous.saved !== route.saved && !route.stand && !previous.stand)) filters = freshFilters();
  // Entering an explicit sample link from an empty live feed keeps the current budget.
  // Leaving sample mode always rechecks the approved feed.
  if (!feed || previous.counter || (previous.demo !== route.demo && !(route.demo && feed.demo))) {
    loadPage();
    return;
  }
  render();
  tick();
}

function baseKey(demo) { return demo ? 'examples' : 'approved'; }
function savedKey() { return 'favorites.' + baseKey(feed.demo); }
function basketKey(stand) { return baseKey(feed.demo) + '.' + stand.id; }
function getBasket(stand) {
  const key = basketKey(stand);
  if (!baskets.has(key)) baskets.set(key, { quantities: new Map(), quoted: new Map() });
  return baskets.get(key);
}

function recordPrice(quoted, item) {
  quoted.set(item.id, { price: item.price, name: item.name.es });
}

function install(next, detailId = null) {
  listenForListings();
  if (!next.demo && retired.size) {
    // An old in-flight request cannot resurrect a withdrawal. Only a subsequent
    // public feed can confirm that an owner reactivated the same business.
    next = { ...next, stands: next.stands.filter(stand => {
      const removedAt = retired.get(stand.id);
      if (removedAt === undefined) return true;
      if (detailId || next.offline || run <= removedAt) return false;
      retired.delete(stand.id);
      return true;
    }) };
  }
  if (!route.demo && !next.offline) {
    const available = new Set(next.stands.map(s => baseKey(false) + '.' + s.id));
    for (const key of baskets.keys()) {
      if (key.startsWith(baseKey(false) + '.') && !available.has(key)) baskets.delete(key);
    }
  }
  const changed = feed?.demo !== next.demo;
  if (changed) filters = freshFilters();
  baseFeed = next;
  feed = simulated(baseFeed, changes);
  favorites = new Set(storageRead(savedKey()).filter(s => typeof s === 'string'));
  if (changed) lastPulse = '';
  if (detailId) lastDetail = { id: detailId, at: Date.now() };
  else {
    lastDetail = null;
    lastRefresh = Date.now();
  }
}

function commitDemo(id, patch) {
  if (!baseFeed.demo || !route.demo) return;
  if (id === null) changes.clear();
  else if (id.startsWith('demo-') && patch) changes.set(id, { ...changes.get(id), ...patch });
  if (patch?.withdrawn) baskets.delete(baseKey(true) + '.' + id);
  if (!storageWrite('samples', [...changes])) {
    toast(t('La prueba durará hasta que cierres la página.', 'The preview will last until this page closes.'));
  }
  feed = simulated(baseFeed, changes);
}

function forgetStand(id) {
  retired.set(id, run);
  if (!baseFeed || baseFeed.demo) return;
  if (route.stand === id) actionVersion++;
  baseFeed = { ...baseFeed, stands: baseFeed.stands.filter(s => s.id !== id) };
  feed = baseFeed;
  baskets.delete(baseKey(false) + '.' + id);
  favorites.delete(id);
  storageWrite(savedKey(), [...favorites]);
  if (browsing()) {
    if (modalVisible() && route.stand === id) close();
    repaintPage();
  }
}

function counterLink() {
  return link({ counter: true }, 'button counter-link', icon('chat', 19),
    t('Al pedir', 'At the counter'));
}

async function loadPage() {
  const started = ++run;
  loadingPage = started;
  // Remove old controls before switching between public and local-only data.
  header.replaceChildren(brand(), shopLink(), languageChoice());
  main.replaceChildren(el('div', 'entry', el('p', { role: 'status', class: 'lead' },
    t('Cargando el barrio…', 'Loading the neighborhood…')), counterLink()));
  footer.replaceChildren();
  notice.replaceChildren();
  notice.hidden = true;
  try {
    api ||= await import('./data.js');
    if (started !== run) return;
    const result = await api.loadFeed(route.demo);
    if (started !== run) return;
    if (route.demo && !result.demo) throw Error('Examples unavailable');
    install(result);
    render();
  } catch {
    if (started !== run) return;
    feed = baseFeed = null;
    header.replaceChildren(brand(), shopLink(), languageChoice());
    main.replaceChildren(el('div', 'entry narrow',
      title(t('No pudimos cargar el barrio', 'Could not load the neighborhood')),
      el('p', 'muted', t('Para revisar negocios y horarios necesitas internet. Mientras tanto, usa Al pedir con los precios del puesto.',
        'You need internet for listings and hours. You can still use the counter with prices from the sign.')),
      el('div', 'actions', button('button primary', t('Reintentar', 'Retry'), () => location.reload(), 'refresh')),
      counterLink(), phrases()));
  } finally {
    if (loadingPage === started) loadingPage = null;
  }
}

function visibleStand() {
  return !route.demo && !feed?.demo && feed?.stands.some(s => s.id === route.stand)
    ? route.stand : null;
}

function checkedAt(id) {
  return id && lastDetail?.id === id ? lastDetail.at : lastRefresh;
}

function browsing() {
  return !!feed && loadingPage !== run && !route.counter && !route.owner && !route.manage;
}

// Coalesce timer checks for the same page. A confirmed owner edit always gets
// a fresh read, even when a request started before the edit is still pending.
function reload(announce = false, force = false) {
  if (!browsing()) return Promise.resolve(false);
  const id = visibleStand();
  if (!force && refreshing?.run === run && refreshing.id === id) return refreshing.promise;
  const request = ++run;
  pendingRefresh = false;
  const promise = refreshFeed(request, id, announce).finally(() => {
    if (refreshing?.run === request) refreshing = null;
  });
  refreshing = { run: request, id, promise };
  return promise;
}

async function refreshFeed(request, id, announce) {
  const prev = JSON.stringify(feed);
  try {
    if (id) {
      const result = await api.loadStand(id);
      if (request !== run || retired.has(id)) return false;
      if (!result) {
        forgetStand(id);
        return false;
      }
      install({ ...baseFeed, offline: false,
        stands: baseFeed.stands.map(row => row.id === id ? result : row) }, id);
    } else {
      const result = await api.loadFeed(route.demo);
      if (request !== run || (route.demo && !result.demo)) return false;
      install(result);
    }
  } catch {
    if (request !== run) return false;
    install({ ...baseFeed, offline: true }, id);
  }
  const changed = JSON.stringify(feed) !== prev;
  if (changed || announce || lastMenu !== selectedMenu(feed, route.stand)) repaintPage();
  if (announce) {
    toast(feed.offline ? t('Sin conexión', 'Offline') : feed.demo
      ? t('Ejemplos actualizados', 'Examples refreshed') : t('Lista actualizada', 'List refreshed'));
  }
  return !feed.offline && !feed.demo;
}

function brand() {
  return link({}, 'brand', el('img', { src: './art/mark.png', alt: '', width: 42, height: 42 }), 'Hola Local');
}

function languageChoice() {
  const next = t('en', 'es');
  const caption = t('Switch to English', 'Cambiar a español');
  return button('language', next.toUpperCase(), () => navigate({ ...route, lang: next }, true),
    'globe', { 'aria-label': caption, title: caption, lang: next });
}

function pageTitle(name) {
  document.title = [name, 'Hola Local', 'Playa del Carmen'].join(' · ');
}

function shell() {
  document.querySelector('#skip').textContent = t('Ir al contenido', 'Skip to content');
  const saved = link({ saved: !route.saved }, 'nav-link save-nav',
    icon('heart', 20, route.saved), el('span', 'nav-text', t('Guardados', 'Saved')));
  saved.setAttribute('aria-label', route.saved ? t('Ver todos', 'Show all') : t('Guardados', 'Saved'));
  header.replaceChildren(brand(), el('nav', { 'aria-label': t('Principal', 'Main') },
    link({ welcome: true }, 'nav-link welcome-nav', icon('moon', 19), t('Primera noche', 'First night')),
    saved, shopLink(), languageChoice()));
  const banners = [];
  if (!route.counter && feed.demo && (!route.owner || route.demo)) {
    const practice = !route.owner && link({ owner: true, demo: true, sample: route.stand }, 'inline',
      t('Probar como negocio', 'Try as owner'), icon('right', 16));
    const published=route.demo?link({ demo: false }, 'inline', t('Ver negocios publicados', 'View live listings')):null;
    banners.push(el('div', 'banner',
      el('div', 'container notice-inner'+(practice&&published?' sample-note':''),
        icon('info', 17),
        el('span', '', t('Ejemplo · Negocios y precios ficticios. Sin pedidos reales.',
          'Sample · Fictional places and prices. No real orders.')),
        practice&&published?el('div','sample-actions',practice,published):published||practice)));
  }
  if (!route.counter && feed.offline && !route.owner) {
    banners.push(el('div', 'banner offline', el('div', 'container notice-inner',
      icon('info', 17), el('span', '', t('Sin conexión. Confirma precios y horarios antes de salir.',
        'Offline. Check prices and hours before leaving.')),
      button('inline', t('Reintentar', 'Retry'), () => reload(true)))));
  }
  notice.setAttribute('aria-label', t('Avisos', 'Notices'));
  notice.replaceChildren(...banners);
  notice.hidden = banners.length === 0;
  footer.replaceChildren(
    el('div', 'footer-links',
      el('span', 'footer-brand', 'Hola Local · Selvanova'),
      link({ counter: true }, 'text-button', t('Al pedir', 'At the counter')),
      link({ welcome: true }, 'text-button', t('Primera noche', 'First night')),
      managementLink('text-button', t('Gestionar mi negocio', 'Manage my business')),
      el('a', { class: 'text-button', href: './menu.html?lang=' + lang },
        t('Crear menú gratis', 'Free menu maker')),
      link({ owner: true, demo: true }, 'text-button', t('Probar con ejemplos', 'Try examples')),
      button('text-button', t('Cómo funciona', 'How it works'), guideInfo),
      button('text-button', t('Privacidad', 'Privacy'), privacy)));
}

function guideInfo() {
  dialog(t('Cómo funciona', 'How it works'), el('div', 'stack',
    el('p', '', t('Elige cuántas personas van a comer y tu presupuesto total en pesos. Cada opción incluye una comida por persona. Suma las bebidas y revisa el total antes de pedir.',
      'Choose a group size and a total budget in pesos. Each suggestion includes one meal per person. Add drinks and review the total before ordering.')),
    el('p', '', t('El negocio decide qué publica. Sus avisos en vivo duran hasta cuatro horas y tienen prioridad sobre el horario. Un horario por sí solo nunca cuenta como confirmación. Ocultamos la ficha a los 30 días sin revisión.',
      'Owners control their listings. Live updates last up to four hours and take priority over the schedule. Hours alone never confirm opening. Listings disappear after 30 days without review.')),
    el('p', '', t('Aparecer es gratis. Primero ves los negocios que confirmaron que están abiertos. Entre negocios con la misma disponibilidad rotamos el primer lugar cada día.',
      'Listings are free. Confirmed open places come first. Places with the same availability take turns appearing first each day.')),
    el('p', '', t('¿Falta un puesto? Abre Al pedir para armar tu tarjeta en español con los precios del letrero.',
      'At an unlisted stand? Open At the counter and use the prices on its sign to build a Spanish order card.')),
    counterLink(),
    el('p', '', t('¿Tienes un negocio? Activa tu ficha en persona con el QR de invitación y un código de seis dígitos. No necesitas correo.',
      'Run a business? Activate your listing in person with an invitation QR and a six-digit code. No email needed.')),
    managementLink('button quiet', t('Gestionar mi negocio', 'Manage my business'), icon('store'))));
}

function privacy() {
  dialog(t('Tus datos', 'Your data'), el('div', 'stack',
    el('p', '', t('Puedes consultar la guía sin cuenta ni ubicación. Los favoritos y las pruebas se guardan en este navegador. Los pedidos sin guardar se borran al recargar.',
      'Browse without an account or location access. Favorites and practice changes stay in this browser. Reloading clears unsaved drafts.')),
    el('p', '', t('Al pedir solo guarda un pedido si tú lo eliges. Quien use este perfil del navegador puede ver la fecha, el título, los artículos, las cantidades, los precios y tus preferencias. No se guardan el efectivo, el reparto ni artículos sin agregar. Borra tus pedidos en Pedidos guardados o elimina los datos del sitio.',
      'The counter saves an order only when you ask. Anyone using this browser profile can see the date, label, items, quantities, prices and requests. Cash, splits and unfinished items stay out of saved orders. Delete saved orders in the counter or clear site data.')),
    el('p', '', t('Si eliges Guardar sin conexión, este navegador guarda los archivos públicos de Al pedir y del editor sin datos. Puedes quitar esa copia desde Al pedir. Esto no borra tus pedidos guardados.',
      'If you choose Save offline, this browser keeps public files for the counter and blank editor. Remove that copy from the counter at any time. Your saved orders stay separate.')),
    el('p', '', t('Al compartir el enlace se abre la herramienta sin tu pedido. Confirma los precios en el puesto. No procesamos pedidos ni pagos.',
      'A shared link opens the tool without your order. Confirm prices at the stand. We do not process orders or payments.')),
    el('p', '', t('Vercel aloja la página y Supabase proporciona el menú y el acceso a negocios. Pueden registrar datos técnicos de la solicitud, como la dirección IP. No usamos publicidad ni rastreadores de terceros.',
      'Vercel hosts the page. Supabase provides the listing feed and owner sign-in. These providers may log technical information such as an IP address. We use no advertising or third-party tracking.')),
    el('p', '', t('Mapas, WhatsApp, Uber Eats y Rappi aplican sus propias políticas cuando los abres. WhatsApp recibe un borrador y tú eliges si lo envías. Las apps de entrega reciben solo el enlace del restaurante, sin tu selección ni tu presupuesto.',
      'Maps, WhatsApp, Uber Eats and Rappi apply their own policies when you open them. WhatsApp receives a draft and you decide whether to send it. Delivery apps open the restaurant link without your selection or budget.')),
    el('p', '', t('La activación en persona usa un QR de invitación y un código, sin correo. En Mi negocio puedes cambiar o retirar tu ficha y cerrar sesión. Si eliges recordar este dispositivo, tu sesión puede durar 30 días. Cierra sesión en equipos compartidos.',
      'In-person activation uses an invitation QR and code, with no email. In My business you can update or unlist your business and sign out. If you choose to remember this device, access can last 30 days. Sign out on shared devices.')),
    el('p', '', t('Para eliminar favoritos y pruebas de este navegador, borra los datos del sitio.',
      'Clear site data to remove favorites and practice changes from this browser.'))));
}

function back(to = {}) {
  return link(to, 'text-button back', icon('back', 18),
    to.saved ? t('Guardados', 'Saved') : 'Selvanova');
}

function heroLabel() {
  return el('div', 'locale',
    label('Playa del Carmen'), el('span', 'dot'),
    el('span', { 'data-clock': true }, localClock(Date.now())),
    iconButton('refresh', 'refresh', t('Actualizar', 'Refresh'), () => reload(true)));
}

function render(jump = true) {
  shell();
  main.className = 'container';
  if (route.counter) {
    const heading = t('Al pedir', 'At the counter');
    pageTitle(heading);
    main.replaceChildren(el('div', 'bar', back(),
      shareTools(href({ counter: true }), heading + ' · Hola Local')), counterPage());
  } else if (route.owner && route.demo) {
    pageTitle(t('Modo de prueba', 'Practice mode'));
    main.replaceChildren(back(), ownerPage({
      feed: baseFeed, changes, link, commitDemo, managementLink,
      sample: route.sample, selectSample: id => {
        route.sample = id;
        history.replaceState({}, '', href(route));
      }
    }));
  } else if (route.stand) {
    const stand = feed.stands.find(s => s.id === route.stand);
    if (!stand || (feed.demo && !route.demo)) unavailablePage();
    else standPage(stand);
  } else if (route.welcome) welcomePage();
  else homePage();
  lastPulse = pulse();
  lastMenu = selectedMenu(feed, route.stand);
  if (jump) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function repaintPage() {
  if (route.stand && modalVisible() && lastMenu !== selectedMenu(feed, route.stand)) {
    close();
    toast(t('El menú cambió. Revisa tu selección.', 'The menu changed. Check your selection.'));
  }
  const field = document.activeElement;
  const focused = field?.getAttribute('data-focus');
  const cursor = focused === 'search' ? field.selectionStart : null;
  render(false);
  if (!focused) return;
  const target = [...document.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === focused);
  target?.focus({ preventScroll: true });
  if (cursor != null && target) target.setSelectionRange(cursor, cursor);
}

function unavailablePage() {
  pageTitle(t('Ficha no disponible', 'Listing unavailable'));
  main.replaceChildren(back(), el('section', 'entry narrow',
    label('Selvanova'), title(t('Ficha no disponible', 'Listing unavailable')),
    el('p', 'lead', t('El enlace ya no está activo o no pudimos verificar los datos. Busca otra opción antes de salir.',
      'This link is inactive or we could not verify the details. Look for another option before heading out.')),
    link({}, 'button primary', t('Explorar el barrio', 'Explore the neighborhood'), icon('right')),
    counterLink()));
}

function favoriteButton(stand) {
  const liked = favorites.has(stand.id);
  const caption = (liked ? t('Quitar de guardados', 'Remove from saved') : t('Guardar', 'Save')) + ' · ' + stand.name;
  return iconButton('favorite', 'heart', caption, () => {
    if (liked) favorites.delete(stand.id); else favorites.add(stand.id);
    const persisted = storageWrite(savedKey(), [...favorites]);
    repaintPage();
    toast(!persisted ? t('El cambio solo dura en esta página', 'Only saved until you close this page')
      : liked ? t('Se quitó de guardados', 'Removed from saved') : t('Guardado en este navegador', 'Saved in this browser'));
  }, { 'aria-pressed': String(liked), 'data-focus': 'save-' + stand.id }, liked);
}

function statusLabel(status) {
  if (status.scheduled) return t('Hoy no abre', 'Scheduled closed');
  return ({
    open: t('Abierto', 'Open'), unknown: t('Sin confirmar', 'Unconfirmed'),
    closed: t('Cerrado', 'Closed'), rain: t('Pausa por lluvia', 'Rain break'),
    sold_out: t('Agotado', 'Sold out')
  })[status.state];
}

function badge(status) {
  return el('span', 'badge ' + status.state, el('i', ''),
    statusLabel(status) + (status.open ? t(' hasta ', ' until ') + localClock(status.until) : ''));
}

function payments(stand) {
  const names = {
    cash: t('Efectivo', 'Cash'), card: t('Tarjeta', 'Card'),
    transfer: t('Transferencia', 'Bank transfer')
  };
  return stand.payments.map(p => names[p]).filter(Boolean).join(' · ') || t('Consultar', 'Ask first');
}

function priceHint(stand, status) {
  if (status.paused) return t('Ver detalles', 'View details');
  const available = stand.items.filter(i => !status.unavailable.includes(i.id));
  const meals = available.filter(i => i.meal);
  if (!available.length) return t('Sin disponibilidad', 'Nothing available');
  const cheapest = Math.min(...(meals.length ? meals : available).map(i => i.price));
  return (meals.length ? t('Comida desde ', 'Meal from ') : t('Desde ', 'From ')) + money(cheapest);
}

function card(row) {
  const { stand, status, deal } = row;
  const match = !deal && bestMenuItem(stand, status, filters.query);
  const price = match && status.unavailable.includes(match.id) ? t('Agotado', 'Sold out') :
    match ? money(match.price) + ' MXN' : priceHint(stand, status);
  const to = { stand: stand.id, demo: feed.demo };
  const display = link(to, 'place-body',
    el('div', 'poster', art(stand)),
    el('div', 'place-copy',
      el('div', 'place-status', badge(status)),
      title(stand.name, 'h3'),
      deal
        ? el('p', 'deal', deal.count + ' × ' + local(deal.item.name))
        : el('p', 'tagline', local(match ? match.name : stand.tagline)),
      el('div', 'price-row', el('strong', '', deal ? money(deal.total) + ' MXN' : price), icon('right', 19))));
  return el('article', 'place', display, favoriteButton(stand));
}

function homePage() {
  pageTitle(route.saved ? t('Guardados', 'Saved') : 'Selvanova');
  const heading = route.saved ? title(t('Guardados', 'Saved')) :
    el('h1', 'heading', t('Hoy en ', 'Today in '), el('span', 'swash', 'Selvanova'));
  const intro = el('section', 'hero', el('div', '', heroLabel(), heading),
    el('div', 'finder-actions', counterLink(),
      button('button budget-trigger' + (filters.budget ? ' active' : ''), filters.budget
      ? t('Para ', 'For ') + filters.budget.people + ' · ' + money(filters.budget.limit)
      : t('¿Qué me alcanza?', 'Set a meal budget'), budgetSheet, 'wallet',
      { 'data-focus': 'budget' })));
  const query = el('input', { value: filters.query, type: 'search', autocomplete: 'off',
    'aria-label': t('Buscar en el barrio', 'Search neighborhood'), 'data-focus': 'search',
    placeholder: t('Buscar', 'Search'), maxlength: 100 });
  query.addEventListener('input', () => {
    filters.query = query.value;
    refreshCards();
  });
  const open = el('input', { type: 'checkbox', checked: filters.open });
  open.addEventListener('change', () => { filters.open = open.checked; refreshCards(); });
  const cash = el('input', { type: 'checkbox', checked: filters.cash });
  cash.addEventListener('change', () => { filters.cash = cash.checked; refreshCards(); });

  const kinds = [
    ['all', t('Todo', 'All')], ['food', t('Comida', 'Meals')],
    ['treat', t('Antojos', 'Treats')], ['laundry', t('Servicios', 'Services')]
  ];
  const categories = el('div', { class: 'categories', role: 'group',
    'aria-label': t('Categoría', 'Category') }, kinds.map(([kind, name]) =>
    button('category', name, () => {
      filters.kind = kind;
      if (kind !== 'food') filters.budget = null;
      repaintPage();
    }, null, { 'aria-pressed': String(filters.kind === kind), 'data-focus': 'kind-' + kind })));
  const checks = el('div', 'checks',
    el('label', 'check', open, el('span', '', t('Solo abiertos', 'Open now'))),
    el('label', 'check', cash, el('span', '', t('Efectivo', 'Cash'))));
  const search = el('div', 'search', icon('search', 18), query);
  const tools = el('section', 'filter-row', categories, checks, search);
  const grid = el('div', 'places');
  const count = el('h2', { class: 'sr-only', 'aria-live': 'polite' });

  function refreshCards() {
    const options = findOptions(feed, { ...filters, saved: route.saved ? favorites : null });
    count.textContent = options.length === 1 ? t('1 opción', '1 option') : options.length + t(' opciones', ' options');
    grid.replaceChildren(...options.map(card));
    if (!options.length) {
      const noFavorites = route.saved && !feed.stands.some(s => favorites.has(s.id));
      const hiddenSamples = feed.demo && feed.stands.length === 0 && baseFeed.stands.length > 0;
      const heading = hiddenSamples ? t('Ejemplos ocultos', 'Examples hidden') :
        noFavorites ? t('Guarda tus favoritos', 'Save a favorite') :
        t('Sin coincidencias', 'No matches');
      const detail = hiddenSamples ? t('Se retiraron los ejemplos en este navegador.',
        'Examples have been hidden in this browser.') :
        noFavorites ? t('Toca el corazón de un negocio para volver a verlo aquí.',
          'Tap the heart on a business to find it here again.') :
        filters.budget
          ? t('Prueba con otro presupuesto o cambia los filtros.', 'Try a different budget or change your filters.')
          : t('Prueba otro término o cambia los filtros.', 'Try another search or change the filters.');
      const action = hiddenSamples ? link({ owner: true, demo: true }, 'button quiet',
        t('Ir al modo de prueba', 'Go to practice mode')) :
        noFavorites ? link({}, 'button quiet', t('Ver negocios', 'Explore places')) :
        button('button quiet', t('Ver todo', 'Reset filters'), () => {
          filters = freshFilters();
          render(false);
        });
      grid.append(el('div', 'empty', icon(noFavorites ? 'heart' : 'search', 28), title(heading, 'h3'),
        el('p', 'muted', detail), action));
    }
  }

  const status = filters.budget && el('div', 'budget-note',
    el('p', '', t('Una comida por persona. Máximo ', 'One meal per person. Up to ') +
      money(filters.budget.limit) + t(' MXN en total.', ' MXN in total.')),
    button('text-button', t('Quitar presupuesto', 'Clear budget'), () => {
      filters.budget = null;
      repaintPage();
    }, 'close'));
  const firstNight = el('section', 'guide-invite', el('div', 'guide-mark', icon('moon', 30)),
    el('div', '', title(t('¿Recién llegaste?', 'Just arrived?'), 'h2'),
      el('p', '', t('Cómo pagar, pedir en español y encontrar otra opción.',
        'How to pay, order in Spanish and find a backup.'))),
    link({ welcome: true }, 'button quiet', t('Mi primera noche', 'My first night'), icon('right')));
  const business = !route.saved && el('section', 'business-invite',
    el('div', '', title(t('¿Tienes un negocio?', 'Run a local business?'), 'h2'),
      el('p', 'muted', t('Activa tu ficha gratis en persona con un QR y un código. Después puedes cambiar precios, horarios y disponibilidad desde tu teléfono.',
        'Activate a free listing in person with a QR and code. Then update prices, hours and availability from your phone.'))),
    managementLink('button primary', icon('store'), t('Gestionar mi negocio', 'Manage my business')));
  const caption = el('div', 'catalogue-note',
    el('small', '', t('Precios en pesos mexicanos. Horarios de Playa del Carmen.',
      'Prices in Mexican pesos. Times in Playa del Carmen.')),
    // A temporary fallback to examples should never lock a shared guide to demo mode.
    shareTools(href(), t('Selvanova en Hola Local', 'Selvanova on Hola Local')));
  refreshCards();
  main.replaceChildren(...[route.saved && back(), intro, tools, status, count, grid, caption, firstNight, business].filter(Boolean));
}

function setBudget(people, limit) {
  filters.kind = 'food';
  filters.budget = { people, limit };
  if (modalVisible()) close();
  if (route.welcome || route.stand) navigate({});
  else repaintPage();
}

function budgetSheet() {
  let people = filters.budget?.people || 2;
  const amount = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]{1,5}',
    'aria-label': t('Presupuesto total en pesos', 'Total budget in pesos'),
    maxlength: 24, required: true, value: filters.budget?.limit || 200 });
  const counter = el('span', 'budget-stepper');
  const labelPeople = t('Personas', 'People');
  const breakdown = el('div', { class: 'budget-breakdown', 'aria-live': 'polite' });
  const chips = el('div', 'amounts', [100, 200, 300, 500].map(value =>
    button('amount-chip', money(value), () => { amount.value = value; preview(); })));
  const commit = el('button', { type: 'submit', class: 'button primary' },
    t('Ver comidas', 'Show meals'), icon('right'));
  function preview() {
    const valid = /^\d{1,5}$/.test(amount.value) && Number(amount.value) > 0;
    const limit = Number(amount.value);
    commit.disabled = !valid;
    for (const node of chips.children) node.setAttribute('aria-pressed', String(node.textContent === money(limit)));
    if (!valid) {
      breakdown.textContent = t('Escribe un total entre $1 y $99,999 MXN.',
        'Enter a total from $1 to $99,999 MXN.');
      return;
    }
    const result = findOptions(feed, { ...filters, saved: route.saved ? favorites : null,
      kind: 'food', budget: { people, limit } });
    const found = result.length === 1 ? t('1 lugar', '1 place') :
      String(result.length) + t(' lugares', ' places');
    breakdown.replaceChildren(
      el('strong', '', money(Math.floor(limit / people)) + t(' por persona', ' per person')),
      el('span', '', found));
  }
  function updateCounter(n) {
    const dir = people < n ? 'plus' : 'minus';
    const focus = counter.contains(document.activeElement);
    people = n;
    counter.replaceChildren(stepper(people, 1, PEOPLE_LIMIT, labelPeople, updateCounter));
    if (focus) {
      const selected = counter.querySelector('[data-control="' + dir + '"]:enabled') ||
        counter.querySelector('button:enabled');
      selected?.focus({ preventScroll: true });
    }
    preview();
  }
  amount.addEventListener('input', preview);
  updateCounter(people);
  const form = el('form', { class: 'stack', onsubmit: event => {
    event.preventDefault();
    if (!commit.disabled) setBudget(people, Number(amount.value));
  } },
    el('p', 'muted', t('Calcula una comida por persona con el mismo platillo. Las bebidas y los extras van aparte.',
      'Allow for one main dish per person, all ordering the same dish. Drinks and extras are separate.')),
    filters.query.trim() && el('p', 'muted', t('Búsqueda', 'Search') + ' · ' + filters.query.trim()),
    el('div', 'count-line', labelPeople, counter),
    el('label', 'field', t('Presupuesto total', 'Total budget'),
      el('span', 'money-input', '$', amount, el('span', '', 'MXN'))),
    chips, breakdown, commit);
  dialog(t('Comer con presupuesto', 'Meal budget'), form);
}

function phrases() {
  const lines = [
    ['¿Qué tienen disponible?', 'What do you have available?'],
    ['¿Cuántos tacos trae la orden?', 'How many tacos come in one order?'],
    ['¿Puedo pagar con tarjeta?', 'Can I pay by card?'],
    ['¿Tienen cambio de doscientos?', 'Do you have change for a 200-peso bill?'],
    ['La salsa aparte, por favor.', 'Sauce on the side, please.'],
    ['Para llevar, por favor.', 'To go, please.']
  ];
  return el('section', 'phrase-block', title(t('Frases para compartir', 'At the counter'), 'h2'),
    el('dl', 'phrases', lines.flatMap(([es, en]) => [
      el('dt', { lang: 'es-MX' }, es),
      el('dd', { lang: 'en' }, en, iconButton('subtle', 'copy', t('Copiar', 'Copy') + ' ' + es,
        () => copy(es, t('Frase copiada', 'Phrase copied'))))
    ])));
}

function welcomePage() {
  const heading = t('Tu primera noche', 'Your first night');
  pageTitle(heading);
  const url = href({ welcome: true });
  main.replaceChildren(
    el('div', 'bar', back(), shareTools(url, heading + ' · Selvanova')),
    el('section', 'welcome-grid',
      el('div', 'welcome-copy',
        label('Selvanova · Playa del Carmen'),
        title(heading),
        el('p', 'lead', t('¿Dos personas y $200 pesos? Mira qué les alcanza y lleva el pedido en español.',
          'Two people and 200 pesos? See what fits and take your order along in Spanish.')),
        el('div', 'actions', button('button primary', t('Comer por $200', 'Meals within $200'), () => {
          filters = freshFilters();
          setBudget(2, 200);
        }, 'wallet'), button('button quiet', t('Ver abiertos', 'Show open places'), () => {
          filters = freshFilters();
          filters.open = true;
          navigate({});
        }, 'store'), counterLink()),
        el('div', 'poster welcome-poster', art({ art: 'stand' })),
        el('ol', 'guide-list',
          el('li', '', title(t('Antes de caminar', 'Before you walk'), 'h2'),
            el('p', '', t('Busca la referencia del lugar, la hora del último aviso y la forma de pago. Un horario habitual puede cambiar si llueve.',
              'Look for the landmark, the latest update and payment options. Rain can change the usual schedule.'))),
          el('li', '', title(t('Al pedir', 'When you order'), 'h2'),
            el('p', '', t('Elige las cantidades y enseña la tarjeta en el mostrador. Confirma el total en pesos con quien te atiende.',
              'Choose quantities and show the Spanish card at the counter. Confirm the peso total with the seller.'))),
          el('li', '', title(t('Si ya se acabó', 'If they sell out'), 'h2'),
            el('p', '', t('Al final del menú puedes encontrar otra opción del barrio. Revisa su aviso antes de salir.',
              'Look at the bottom of the menu for another local option. Check its update before heading out.'))))),
      el('div', 'welcome-side', phrases(),
        button('button quiet', t('Copiar enlace de bienvenida', 'Copy welcome link'), () => copy(url), 'copy'))));
}

function statusDetail(status) {
  if (status.scheduled) return t('Horario especial de hoy · Hora de Playa', 'Today’s special hours · Playa time');
  const stamp = feed.demo ? t('Aviso de ejemplo', 'Sample update') :
    t('Aviso del negocio', 'Owner update');
  if (!status.checked) {
    return t('Sin aviso vigente. Confirma antes de salir.', 'No current update. Check before you go.');
  }
  return stamp + ' · ' + localClock(status.checked) + t(' a ', ' to ') + localClock(status.until) +
    t(' · Hora local', ' · Local time');
}

// Check the exact listing before leaving this page, including the destination
// and the prices and availability shown on the customer's screen.
async function checkedAction(control, stand, runAction, contact = false) {
  if (!control.isConnected || control.disabled || route.stand !== stand.id) return;
  const id = stand.id;
  if (!feed.demo && !api.isCurrent(stand)) return forgetStand(id);
  const screen = selectedMenu(feed, id);
  if (!screen || screen !== lastMenu) {
    repaintPage();
    toast(t('El menú cambió. Revisa tu selección.', 'The menu changed. Check your selection.'));
    return;
  }
  if (!contact && (feed.demo || feed.offline || Date.now() - checkedAt(id) < 4000)) {
    runAction(stand);
    return;
  }
  if (feed.demo || feed.offline || navigator.onLine === false) return;
  const token = ++actionVersion;
  const sheet = control.closest('dialog');
  const previous = [...control.childNodes];
  control.disabled = true;
  control.setAttribute('aria-busy', 'true');
  control.textContent = t('Verificando…', 'Checking…');
  let verified;
  try { verified = await reload(false, contact); }
  finally {
    control.disabled = false;
    control.removeAttribute('aria-busy');
    control.replaceChildren(...previous);
  }
  if (!verified || token !== actionVersion || document.hidden || visibleStand() !== id || navigator.onLine === false) return;
  const fresh = feed.stands.find(row => row.id === id);
  if (!fresh || !api.isCurrent(fresh) || selectedMenu(feed, id) !== screen) {
    toast(t('La ficha cambió. Revisa los datos antes de continuar.',
      'The listing changed. Review the details before continuing.'));
    return;
  }
  if (!control.isConnected || (sheet && !sheet.open)) return;
  runAction(fresh);
}

function whatsappButton(cls, label, stand, message) {
  const initial = whatsappLink(stand, feed, message);
  if (!initial) return null;
  // Keep the recipient and draft out of links, including the long-press menu.
  // Same-tab navigation works after an async check without opening a blank popup.
  return button(cls + ' whatsapp-draft', label, event => checkedAction(event.currentTarget, stand, fresh => {
    const verified = whatsappLink(fresh, feed, message);
    if (verified && verified === initial) location.assign(verified);
  }, true), 'chat');
}

function deliveryOptions(stand) {
  if (feed.demo || feed.offline || !api.isCurrent(stand) || !['food', 'treat'].includes(stand.kind)) return null;
  const buttons = [];
  for (const [kind, provider] of [['uberEats', 'Uber Eats'], ['rappi', 'Rappi']]) {
    const initial = cleanDelivery(stand.channels?.[kind], kind);
    if (!initial) continue;
    buttons.push(button('button quiet delivery-option', provider, event =>
      checkedAction(event.currentTarget, stand, fresh => {
        const url = cleanDelivery(fresh.channels?.[kind], kind);
        if (url && url === initial) location.assign(url);
      }, true), 'up', { 'data-delivery': kind, 'aria-label': t('Abrir en ', 'Open on ') + provider }));
  }
  return !buttons.length ? null : el('section', 'delivery-options',
    title(t('A domicilio', 'Delivery'), 'h2'),
    el('p', 'muted', t('Cada app maneja precios, cargos y disponibilidad. Tu selección de aquí no se transfiere.',
      'Each app sets its own prices, fees and availability. Your selection here stays separate.')),
    el('div', 'actions', buttons));
}

function pickupMessage(stand, cart) {
  const laundry = stand.kind === 'laundry';
  return [stand.name,
    laundry ? 'Hola, ¿tienen disponibles estos servicios?' : 'Hola, ¿tienen lo siguiente para recoger?',
    ...cart.lines.map(line => line.amount + ' × ' + line.item.name.es + ' · ' + money(line.subtotal)),
    'Total estimado ' + money(cart.total) + ' MXN.',
    laundry ? '¿Me confirma el total y cuándo podría recoger mi ropa? ¡Gracias!' :
      '¿Me confirma el total y a qué hora podría pasar a recogerlo? ¡Gracias!'
  ].join('\n');
}

function standPage(stand) {
  pageTitle(stand.name);
  const status = statusOf(stand, feed);
  const { quantities: cart, quoted } = getBasket(stand);
  const service = stand.kind === 'laundry';
  const url = href({ stand: stand.id, demo: feed.demo });
  const directions = directionsLink(stand, feed);
  const waText = service ? 'Hola, ¿me confirma su horario, ubicación y precios de lavandería? ¡Gracias!' :
    'Hola, ¿aceptan pedidos para recoger? ¿Me confirma dónde están y si puedo consultar el total por aquí? ¡Gracias!';
  const wa = whatsappButton('button quiet', t('Consultar por WhatsApp', 'Ask on WhatsApp'), stand, waText);
  const controls = el('div', 'bar', back(),
    shareTools(url, stand.name + t(' en Hola Local', ' on Hola Local')));
  const now = Date.now(), today = playaDay(now);
  const exceptions = validSpecialHours(stand.specialHours, now);
  const extra = exceptions.map(entry => {
    const day = entry.day < today ? t('Desde ayer', 'Since yesterday')
      : entry.day === today ? t('Hoy', 'Today') : t('Mañana', 'Tomorrow');
    return ['clock', day + ' · ' + specialLabel(entry, lang)];
  });
  const facts = [
    ['pin', local(stand.landmark)], ...extra,
    ['clock', (extra.length ? t('Horario habitual · ', 'Regular hours · ') : '') + local(stand.hours)],
    ['wallet', payments(stand)]
  ];
  const detail = el('section', 'business',
    el('div', 'poster', art(stand), favoriteButton(stand)),
    el('div', 'business-copy',
      el('div', 'availability', badge(status), el('small', 'muted', statusDetail(status))),
      title(stand.name),
      el('p', 'lead', local(stand.tagline)),
      el('ul', 'facts', facts.filter(pair => pair[1]).map(([symbol, text]) =>
        el('li', '', icon(symbol, 19), text))),
      (directions || wa) && el('div', 'actions',
        directions && externalLink('button quiet', directions, icon('pin'), t('Cómo llegar', 'Directions')),
        wa),
      deliveryOptions(stand)));

  const list = el('div', 'menu-list');
  const orderBar = el('div', 'order-bar');
  const deal = filters.budget && findOptions(feed, { kind: 'food', budget: filters.budget, query: filters.query })
    .find(option => option.stand.id === stand.id)?.deal;
  const missing = [...cart.keys()].some(id => !stand.items.some(item => item.id === id) ||
    status.unavailable.includes(id) || status.paused);
  if (missing) {
    for (const id of [...cart.keys()]) {
      if (status.paused || !stand.items.some(item => item.id === id) || status.unavailable.includes(id)) {
        cart.delete(id);
        quoted.delete(id);
      }
    }
    toast(t('Se retiraron artículos que ya no están disponibles.',
      'Items no longer available were removed.'));
  }
  function updateMenu(focusId, direction) {
    const revised = quoteChanges(stand.items, cart, quoted);
    list.replaceChildren(...stand.items.map(item => {
      const unavailable = status.unavailable.includes(item.id);
      const qty = cart.get(item.id) || 0;
      const spanishName = lang === 'en' && item.name.es !== item.name.en ? item.name.es : null;
      const line = el('div', { class: 'menu-item' + (qty ? ' chosen' : '') +
        (unavailable ? ' unavailable' : ''), 'data-item': item.id },
        el('div', 'item-detail',
          title(local(item.name), 'h3'),
          spanishName && el('strong', { class: 'spanish-name', lang: 'es-MX' }, spanishName),
          el('p', 'muted', local(item.detail)),
          revised.includes(item) && el('p', 'changed-item',
            t('Antes', 'Previously') + ' · ' + quoted.get(item.id).name + ' · ' + money(quoted.get(item.id).price))),
        el('div', 'item-cost',
          el('strong', '', money(item.price)),
          unavailable ? el('span', 'out', t('Agotado', 'Sold out')) : !status.paused &&
            stepper(qty, 0, QUANTITY_LIMIT, local(item.name), next => {
              if (next < 1) { cart.delete(item.id); quoted.delete(item.id); }
              else {
                if (!cart.has(item.id)) recordPrice(quoted, item);
                cart.set(item.id, next);
              }
              updateMenu(item.id, next > qty ? 'plus' : 'minus');
            })));
      return line;
    }));
    if (focusId) {
      const line = [...list.children].find(line => line.dataset.item === focusId);
      const next = line?.querySelector('[data-control="' + direction + '"]:enabled')
        || line?.querySelector('button:enabled');
      next?.focus({ preventScroll: true });
    }
    const totals = tally(stand, status, cart);
    orderBar.replaceChildren();
    offer.hidden = !!totals.count || !deal;
    orderBar.hidden = !totals.count;
    main.classList.toggle('has-basket', totals.count > 0);
    if (!totals.count) return;
    const diff = filters.budget && stand.kind === 'food' ? filters.budget.limit - totals.total : null;
    const secondary = diff != null
      ? (diff < 0 ? money(-diff) + t(' de más', ' over budget') : money(diff) + t(' libres', ' left'))
      : t('Estimado', 'Estimate');
    const review = button('button primary', revised.length ? t('Revisar cambios', 'Review changes') :
      t('Mostrar en español', 'Show in Spanish'), event => checkedAction(event.currentTarget, stand, counterSheet), 'menu');
    orderBar.append(el('div', 'order-ready',
      el('div', '', el('strong', '', money(totals.total) + ' MXN'),
        el('small', revised.length || diff < 0 ? 'caution' : 'muted',
          revised.length ? t('Cambió el menú', 'Menu changed') : secondary)), review));
  }

  const offer = el('div', 'meal-callout');
  if (deal) offer.append(
    el('p', '', el('strong', '', deal.count + ' × ' + local(deal.item.name)),
      el('span', '', money(deal.total) + ' MXN')),
    button('text-button', t('Usar esta opción', 'Use this option'), () => {
      cart.set(deal.item.id, deal.count);
      recordPrice(quoted, deal.item);
      updateMenu(deal.item.id, 'plus');
    }, 'plus'));
  const backup = alternative(feed, stand, filters);
  const nextStand = backup && el('section', 'backup',
    label(t('Otra opción en Selvanova', 'Another option in Selvanova')),
    link({ stand: backup.stand.id, demo: feed.demo }, 'preview-row',
      art(backup.stand),
      el('div', '', title(backup.stand.name, 'h3'), badge(backup.status),
        el('p', 'muted', backup.deal ?
          backup.deal.count + ' × ' + local(backup.deal.item.name) + ' · ' + money(backup.deal.total) :
          priceHint(backup.stand, backup.status))), icon('right')));
  const menu = el('section', 'menu',
    el('div', 'menu-title', title(service ? t('Servicios', 'Services') : t('Menú', 'Menu'), 'h2'),
      el('span', 'eyebrow', 'MXN')),
    el('small', 'muted', (feed.demo ? t('Fecha de ejemplo', 'Sample date') :
      t('Menú confirmado', 'Menu confirmed')) + ' · ' + localDate(stand.verifiedAt, lang)),
    status.paused && el('p', 'paused-notice', t('Sin servicio por ahora. Puedes consultar los precios.',
      'Currently unavailable. You can still browse prices.')),
    status.paused && nextStand, offer, list,
    !status.paused && el('p', 'menu-help',
      t('Ajusta las cantidades y muestra la tarjeta. Confirma el total en el mostrador.',
        'Set quantities and show the card. Confirm the total at the counter.')),
    !status.paused && nextStand);
  main.replaceChildren(controls, el('div', 'detail-grid', detail, menu), orderBar);
  updateMenu();
}

function counterSheet(stand) {
  const current = statusOf(stand, feed);
  const { quantities: basket, quoted } = getBasket(stand);
  const cart = tally(stand, current, basket);
  if (!cart.count || cart.lines.length !== basket.size) {
    repaintPage();
    toast(t('Revisa la disponibilidad.', 'Check current availability.'));
    return;
  }
  const revised = quoteChanges(stand.items, basket, quoted);
  if (revised.length) {
    dialog(t('Cambió el menú', 'Menu changed'), el('div', 'stack',
      el('p', 'muted', t('Revisa los cambios por unidad antes de mostrar tu pedido.',
        'Check these changes per item before showing your order.')),
      revised.map(item => el('div', 'changed-quote',
        el('s', '', quoted.get(item.id).name + ' · ' + money(quoted.get(item.id).price)),
        el('strong', '', item.name.es + ' · ' + money(item.price)))),
      el('strong', '', t('Nuevo total', 'New total') + ' · ' + money(cart.total) + ' MXN'),
      button('button primary', t('Aceptar cambios', 'Accept changes'), () => {
        revised.forEach(item => recordPrice(quoted, item));
        close();
        repaintPage();
      }),
      button('button quiet', t('Volver al menú', 'Back to menu'), close)));
    return;
  }
  const service = stand.kind === 'laundry';
  const takeaway = el('input', { type: 'checkbox' });
  const handoff = el('div', 'handoff');
  const actions = el('div', 'actions');
  const body = el('div', 'stack',
    feed.demo && el('p', { class: 'sample-order', lang: 'es-MX' }, 'Ejemplo · Sin pedidos reales'),
    !feed.demo && feed.offline && el('p', 'caution',
      t('Sin conexión. Confirma precios y disponibilidad en el puesto.',
        'Offline. Check prices and availability at the stand.')),
    handoff,
    !service && el('label', 'takeaway', takeaway, t('Para llevar', 'To go')),
    el('p', 'muted', t('Muestra esta tarjeta. Confirma el precio con el negocio. No se ha enviado nada.',
      'Show this card. Confirm the price with the business. Nothing has been sent.')),
    actions, button('text-button', t('Cambiar cantidades', 'Edit quantities'), close, 'back'));
  function refresh() {
    const text = spanishMessage(stand, cart, takeaway.checked, feed.demo);
    const wa = whatsappButton('button primary', t('Borrador en WhatsApp', 'WhatsApp draft'),
      stand, pickupMessage(stand, cart));
    handoff.replaceChildren(el('div', { class: 'ticket', lang: 'es-MX' },
      label(stand.name),
      el('p', 'counter-heading', service ? 'Hola, ¿me confirma estos servicios?' :
        takeaway.checked ? 'Hola, para llevar, por favor.' : 'Hola, ¿me da lo siguiente, por favor?'),
      el('ul', '', cart.lines.map(({ item, amount, subtotal }) =>
        el('li', '', el('span', '', amount + ' × ' + item.name.es), el('strong', '', money(subtotal))))),
      el('div', 'ticket-total', el('span', '', 'Total estimado'),
        el('strong', '', money(cart.total) + ' MXN')),
      el('p', '', '¿Me confirma disponibilidad y precio? ¡Gracias!')));
    actions.replaceChildren(button('button quiet', t('Copiar', 'Copy'),
      event => checkedAction(event.currentTarget, stand,
        () => copy(text, t('Texto copiado', 'Text copied'))), 'copy'));
    if (wa) actions.append(wa,
      el('small', 'muted whatsapp-note', t('WhatsApp abre un borrador para confirmar el total y la hora de recogida. Tú decides si lo envías.',
        'WhatsApp opens a draft asking for the total and pickup time. You decide whether to send it.')));
  }
  takeaway.addEventListener('change', refresh);
  refresh();
  dialog(t('En el mostrador', 'At the counter'), body, 'order-sheet');
}

function pulse() {
  if (!feed) return '';
  const now = Date.now();
  return JSON.stringify([playaDay(now), feed.stands.map(s => {
    const status = statusOf(s, feed, now);
    return [s.id, status.state, status.scheduled, validSpecialHours(s.specialHours, now).length];
  })]);
}

function tick() {
  if (!browsing() || document.hidden) return;
  const now = Date.now();
  if (!feed.demo) for (const stand of feed.stands) {
    if (!api.isCurrent(stand)) forgetStand(stand.id);
  }
  document.querySelectorAll('[data-clock]').forEach(el => { el.textContent = localClock(now); });
  if (lastPulse !== pulse()) repaintPage();
  if (route.demo || navigator.onLine === false) return;
  const id = visibleStand();
  const age = now - checkedAt(id);
  if (pendingRefresh || age < 0 || age >= (id ? 15_000 : 60_000)) reload(false, pendingRefresh);
}

window.addEventListener('popstate', routeChanged);
function resume() {
  if (!browsing() || route.demo) return;
  pendingRefresh = true;
  tick();
}
window.addEventListener('online', resume);
window.addEventListener('pageshow', event => { if (event.persisted) resume(); });
window.addEventListener('offline', () => {
  if (!browsing()) return;
  actionVersion++;
  run++;
  feed = { ...feed, offline: true };
  repaintPage();
});
window.addEventListener('storage', event => {
  if (!browsing()) return;
  if (event.key === 'hola-local.samples' && feed.demo) {
    changes = readSamples();
    feed = simulated(baseFeed, changes);
    repaintPage();
  } else if (event.key === 'hola-local.' + savedKey()) {
    favorites = new Set(storageRead(savedKey()));
    repaintPage();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { actionVersion++; return; }
  const id = visibleStand();
  if (id && Date.now() - checkedAt(id) >= 5000) pendingRefresh = true;
  tick();
});
setInterval(tick, 5000);
if (route.manage) openManagement();
else if (route.counter) render();
else loadPage();
