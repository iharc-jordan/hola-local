// Pricing, status and sharing are deliberately independent of DOM and network state.
import { applyEdits, validSpecialHours, playaDay } from './special.js';

export const PEOPLE_LIMIT = 12;
export const QUANTITY_LIMIT = 24;
export const COUNTER_LINES = 30;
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

// Parse the complete entry. Dropping punctuation would silently turn 12.50 into 1250.
export function wholePesos(raw, cash = false) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!(cash ? /^[0-9]{1,8}$/ : /^[0-9]{1,5}$/).test(value)) return null;
  return Number(value) || null;
}

export function counterName(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value.length > 180 || Array.from(value).length > 90 ||
      !/[\p{L}\p{N}]/u.test(value) || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)) return null;
  return value;
}

// The draft is a local arithmetic aid. Money handed over and split details never
// belong on the Spanish card that a customer shows to the person serving them.
export function counterBill(entries, people = 1, cash = '') {
  if (!Array.isArray(entries) || entries.length > COUNTER_LINES ||
      !Number.isInteger(people) || people < 1 || people > PEOPLE_LIMIT) return null;
  let total = 0;
  const lines = [];
  for (const row of entries) {
    const name = counterName(row?.name);
    if (!name || !Number.isInteger(row.price) || row.price < 1 || row.price > 99999 ||
      !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > QUANTITY_LIMIT) return null;
    const subtotal = row.price * row.quantity;
    lines.push({ name, price: row.price, quantity: row.quantity, subtotal });
    total += subtotal;
  }
  const tendered = wholePesos(cash, true);
  const change = tendered === null || !lines.length ? null : tendered - total;
  const remainder = total % people;
  const share = Math.floor(total / people);
  return {
    lines, total, change,
    split: { low: share, lowCount: people - remainder, high: share + 1, highCount: remainder }
  };
}

export function counterReceipt(bill, notes = []) {
  if (!bill?.lines.length) return '';
  return [
    'Hola, ¿me da lo siguiente, por favor?',
    ...bill.lines.map(line => line.quantity + ' × ' + line.name + ' · ' + money(line.subtotal)),
    ...notes,
    'Total estimado ' + money(bill.total) + ' MXN.',
    '¿Me confirma el total? ¡Gracias!'
  ].join('\n');
}

export function quoteChanges(items, quantities, quoted) {
  return items.filter(item => quantities.has(item.id) && quoted.has(item.id) &&
    (quoted.get(item.id).price !== item.price || quoted.get(item.id).name !== item.name.es));
}

export function statusOf(stand, { offline, demo }, now = Date.now()) {
  const until = Date.parse(stand.until);
  const checked = Date.parse(stand.updatedAt);
  if ((offline && !demo) || !STATES.includes(stand.status) ||
      !Number.isFinite(until) || !Number.isFinite(checked) ||
      checked > now + 60_000 || checked >= until || now >= until || until - checked > 14_401_000) {
    // Plans never infer opening. A current, explicit owner update takes precedence.
    if (stand.specialHours?.length && (!offline || demo)) {
      const today = playaDay(now);
      const exceptions = validSpecialHours(stand.specialHours, now);
      if (!exceptions.some(e => e.day < today) && exceptions.some(e => e.day === today && e.mode === 'closed')) {
        return { state: 'closed', scheduled: true, open: false, paused: true, unavailable: [] };
      }
    }
    return { state: 'unknown', open: false, paused: false, unavailable: [] };
  }

  const unavailable = stand.unavailable || [];
  const empty = stand.status === 'open' && stand.items?.length > 0 &&
    stand.items.every(item => unavailable.includes(item.id));
  const state = empty ? 'sold_out' : stand.status;
  return {
    state, open: state === 'open', paused: state !== 'open',
    unavailable: state === 'open' ? unavailable : [],
    until, checked
  };
}

// Only the listing being shown can invalidate a customer's handoff. A local
// clock transition can change its effective status even before the next fetch.
export function selectedMenu(feed, id, now = Date.now()) {
  if (!id) return null;
  const stand = feed?.stands.find(s => s.id === id);
  if (!stand) return null;
  const status = statusOf(stand, feed, now);
  return JSON.stringify([feed.demo, !feed.demo && feed.offline, stand, status.state, status.scheduled]);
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

// Match the intended dish before checking stock and price. An unavailable
// "mushroom quesadilla" must not turn into a cheaper squash blossom order.
export function bestMenuItem(stand, status, query = '', mealOnly = false) {
  if (status.paused) return null;
  const terms = [...new Set(words(query))];
  if (!terms.length && !mealOnly) return null;
  const choices = stand.items.filter(i => (!mealOnly || i.meal) &&
    Number.isSafeInteger(i.price) && i.price > 0);
  const ranked = choices.map(item => {
    const name = normalize(translated(item.name));
    const detail = normalize(translated(item.detail));
    let matched = 0, named = 0;
    for (const term of terms) {
      if (name.includes(term)) { named++; matched++; }
      else if (detail.includes(term)) matched++;
    }
    return { item, matched, named, sold: status.unavailable.includes(item.id) };
  });
  const [best] = ranked.sort((a, b) => b.matched - a.matched || b.named - a.named ||
    Number(a.sold) - Number(b.sold) || a.item.price - b.item.price);
  // Place and landmark searches can use the cheapest available meal. A regular
  // search card highlights a dish only if at least one term matched that dish.
  if (!best || (mealOnly ? best.sold : !best.matched)) return null;
  return best.item;
}

export function meal(stand, status, people, query = '') {
  if (stand.kind !== 'food' || !Number.isInteger(people) ||
      people < 1 || people > PEOPLE_LIMIT) return null;
  const item = bestMenuItem(stand, status, query, true);
  return item ? { item, count: people, total: item.price * people } : null;
}

const rank = status => status.open ? 0 : status.paused ? 2 : 1;

// Real vendors with the same status get a turn at the top, once per Playa day.
export function findOptions(feed, filters = {}, now = Date.now()) {
  const { query = '', kind = 'all', saved = null, cash = false,
    open = false, budget = null } = filters;
  const rows = feed.stands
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
  if (feed.demo || rows.length < 2) return rows;
  const days = Math.floor(Date.parse(playaDay(now) + "T00:00:00Z") / 86400000);
  return [0, 1, 2].flatMap(tier => {
    const same = rows.filter(r => rank(r.status) === tier);
    const start = same.length ? ((days % same.length) + same.length) % same.length : 0;
    return same.slice(start).concat(same.slice(0, start));
  });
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
  if (feed.demo || feed.offline || statusOf(stand, feed).paused || !/^[1-9]\d{7,14}$/.test(stand.whatsapp || '') || !text) return null;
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
      const edited = applyEdits(s, change);
      if (!change || !STATES.includes(change.status) || !Array.isArray(change.unavailable)) return edited;
      return { ...edited, status: change.status, until: change.until,
        updatedAt: change.updatedAt, unavailable: change.unavailable.filter(id => edited.items.some(i => i.id === id)) };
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
