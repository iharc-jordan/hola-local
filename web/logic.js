// Pricing, status and sharing are deliberately independent of DOM and network state.
export const PEOPLE_LIMIT = 12;
export const QUANTITY_LIMIT = 24;
export const DURATIONS = [30, 60, 120, 180, 240];
export const STATES = ['open', 'sold_out', 'rain', 'closed'];
export const ZONE = 'America/Cancun';

export function localClock(time) {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(time));
}

export function localDate(time, lang) {
  if (!Number.isFinite(Date.parse(time))) return '—';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'es-MX', {
    timeZone: ZONE, day: 'numeric', month: 'short', year: 'numeric'
  }).format(new Date(time));
}

export function money(pesos) {
  return '$' + Number(pesos).toLocaleString('es-MX');
}

export function statusOf(stand, { offline, demo }, now = Date.now()) {
  const until = Date.parse(stand.until);
  const checked = Date.parse(stand.updatedAt);
  if ((offline && !demo) || !STATES.includes(stand.status) ||
      !Number.isFinite(until) || !Number.isFinite(checked) ||
      checked > now + 60_000 || checked >= until || now >= until) {
    return { state: 'unknown', open: false, paused: false, unavailable: [] };
  }

  return {
    state: stand.status, open: stand.status === 'open', paused: stand.status !== 'open',
    unavailable: stand.status === 'open' ? (stand.unavailable || []) : [],
    until, checked
  };
}

const normalize = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (s) => normalize(s).trim().split(/\s+/).filter(Boolean);
const translated = (texts) => [texts?.es, texts?.en].join(' ');

export function matches(stand, query) {
  const haystack = normalize([
    stand.name, translated(stand.tagline), translated(stand.landmark),
    ...stand.items.flatMap(item => [translated(item.name), translated(item.detail)])
  ].join(' '));
  return words(query).every(part => haystack.includes(part));
}

export function meal(stand, status, people, query = '') {
  if (status.paused || stand.kind !== 'food' || !Number.isInteger(people) ||
      people < 1 || people > PEOPLE_LIMIT) return null;
  const choices = stand.items.filter(i => i.meal &&
    Number.isSafeInteger(i.price) && i.price > 0);
  const wanted = words(query);
  const found = choices.filter(item =>
    wanted.some(term => normalize(translated(item.name)).includes(term)));
  const available = found.length ? found : choices;
  const item = available.filter(i => !status.unavailable.includes(i.id))
    .sort((a, b) => a.price - b.price)[0];
  return item ? { item, count: people, total: item.price * people } : null;
}

const rank = status => status.open ? 0 : status.paused ? 2 : 1;

// Keep a stable feed order among ties. Payment and active status are independent.
export function findOptions(feed, filters = {}, now = Date.now()) {
  const { query = '', kind = 'all', saved = null, cash = false,
    open = false, budget = null } = filters;
  return feed.stands
    .filter(s => (kind === 'all' || s.kind === kind) && (!saved || saved.has(s.id)) &&
      (!cash || s.payments.includes('cash')) && matches(s, query))
    .map(stand => {
      const status = statusOf(stand, feed, now);
      const deal = budget ? meal(stand, status, budget.people, query) : null;
      return { stand, status, deal };
    })
    .filter(row => (!open || row.status.open) &&
      (!budget || (row.deal && row.deal.total <= budget.limit)))
    .sort((a, b) => rank(a.status) - rank(b.status));
}

export function alternative(feed, stand, filters, now = Date.now()) {
  const others = findOptions(feed, {
    kind: stand.kind, budget: stand.kind === 'food' ? filters.budget : null,
    cash: filters.cash, open: filters.open
  }, now);
  return others.find(row => row.stand.id !== stand.id && !row.status.paused &&
    row.stand.items.some(i => !row.status.unavailable.includes(i.id))) || null;
}

export function tally(stand, status, quantities) {
  const lines = [];
  let count = 0;
  let total = 0;
  for (const item of stand.items) {
    const amount = quantities.get(item.id);
    if (status.paused || status.unavailable.includes(item.id) ||
      !Number.isInteger(amount) || amount < 1 || amount > QUANTITY_LIMIT ||
      !Number.isSafeInteger(item.price) || item.price < 0) continue;
    lines.push({ item, amount, subtotal: amount * item.price });
    count += amount;
    total += amount * item.price;
  }
  return { lines, total, count };
}

export function spanishMessage(stand, cart, takeaway = false, demo = false) {
  if (!cart.count) return '';
  const service = stand.kind === 'laundry';
  return [
    demo ? 'EJEMPLO · Sin pedidos reales' : null,
    stand.name,
    service ? 'Hola, ¿me podría confirmar estos servicios?' :
      'Hola, ¿me podría preparar lo siguiente' + (takeaway ? ' para llevar' : '') + '?',
    ...cart.lines.map(line => line.amount + ' × ' + line.item.name.es + ' · ' + money(line.subtotal)),
    'Total estimado ' + money(cart.total) + ' MXN.',
    '¿Me confirma disponibilidad y precio? ¡Gracias!'
  ].filter(Boolean).join('\n');
}

export function whatsappLink(stand, feed, text) {
  if (feed.demo || feed.offline || !/^[1-9]\d{7,14}$/.test(stand.whatsapp || '') || !text) return null;
  return 'https://wa.me/' + stand.whatsapp + '?text=' + encodeURIComponent(text);
}

export function directionsLink(stand, feed) {
  if (feed.demo || feed.offline || !stand.mapsUrl) return null;
  try {
    const u = new URL(stand.mapsUrl);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (['maps.apple.com', 'maps.app.goo.gl', 'maps.google.com'].includes(u.hostname) ||
      (['google.com', 'www.google.com', 'www.google.com.mx'].includes(u.hostname) &&
        /^\/maps(?:\/|$)/.test(u.pathname))) return u.href;
  } catch { /* Ignore malformed links. */ }
  return null;
}

// Only an explicit sample route may apply simulated owner changes.
export function simulated(feed, changes) {
  if (!feed.demo) return feed;
  const stands = feed.stands
    .filter(s => !changes.get(s.id)?.withdrawn)
    .map(s => {
      const change = changes.get(s.id);
      if (!change || !STATES.includes(change.status) || !Array.isArray(change.unavailable)) return s;
      return { ...s, status: change.status, until: change.until,
        updatedAt: change.updatedAt, unavailable: change.unavailable };
    });
  return { ...feed, stands };
}

export function projectStand(s) {
  // Limit exported records to the public, owner-facing listing.
  return {
    id: s.id, name: s.name, kind: s.kind, art: s.art, tagline: s.tagline,
    landmark: s.landmark, hours: s.hours, payments: s.payments, mapsUrl: s.mapsUrl,
    whatsapp: s.whatsapp, verifiedAt: s.verifiedAt, status: s.status,
    until: s.until, updatedAt: s.updatedAt, unavailable: s.unavailable,
    items: s.items.map(({ id, name, detail, price, meal }) => ({ id, name, detail, price, meal }))
  };
}
