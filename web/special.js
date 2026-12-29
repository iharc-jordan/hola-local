// A schedule is a dated plan. Only the separate live update can say the stand is open.
const playa = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Cancun', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function calendar(now) {
  const parts = Object.fromEntries(playa.formatToParts(new Date(now)).map(p => [p.type, p.value]));
  const day = offset => new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + offset))
    .toISOString().slice(0, 10);
  return { day, clock: parts.hour + ':' + parts.minute };
}

export function playaDay(now = Date.now(), offset = 0) {
  return calendar(now).day(offset);
}

const validTime = time => typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
const validTimes = e => e.mode === 'hours'
  ? validTime(e.opens) && validTime(e.closes) && e.opens !== e.closes
  : (e.mode === 'closed' || e.mode === 'clear') && e.opens === null && e.closes === null;

export function validSchedule(entry, now = Date.now()) {
  if (!entry || !validTimes(entry)) return false;
  const { day } = calendar(now);
  return entry.day === day(0) || entry.day === day(1);
}

// Treat browser storage as untrusted. Carry an overnight interval only until its closing minute.
export function validSpecialHours(entries, now = Date.now()) {
  if (!Array.isArray(entries) || !entries.length) return [];
  const { day, clock } = calendar(now);
  const yesterday = day(-1), today = day(0), tomorrow = day(1);
  const byDate = new Map();
  for (const entry of entries) {
    if (!entry || !validTimes(entry) || entry.mode === 'clear') continue;
    const { day: date, mode, opens, closes } = entry;
    if (date === today || date === tomorrow ||
        (date === yesterday && mode === 'hours' && opens > closes && clock < closes)) {
      byDate.set(date, { day: date, mode, opens, closes });
    }
  }
  return [yesterday, today, tomorrow].map(date => byDate.get(date)).filter(Boolean);
}

export function specialLabel(entry, lang = 'es') {
  if (!entry || !validTimes(entry) || entry.mode === 'clear') {
    return lang === 'en' ? 'Regular hours' : 'Horario habitual';
  }
  if (entry.mode === 'closed') return lang === 'en' ? 'Closed' : 'Cerrado';
  const overnight = entry.closes < entry.opens;
  return entry.opens + ' – ' + entry.closes + (overnight ? (lang === 'en' ? ' (+1 day)' : ' (+1 día)') : '');
}

export const validPrice = value => Number.isInteger(value) && value >= 1 && value <= 999999;
export function priceInput(raw) {
  if (typeof raw !== 'string' || !/^\d{1,6}$/.test(raw.trim())) return null;
  return Number(raw) || null;
}

export function applyEdits(stand, change, now = Date.now()) {
  let result = stand;
  const prices = change?.prices;
  if (prices && typeof prices === 'object' && !Array.isArray(prices)) {
    const items = stand.items.map(item => Object.hasOwn(prices, item.id) && validPrice(prices[item.id])
      ? { ...item, price: prices[item.id] } : item);
    result = { ...result, items };
  }
  const entries = change?.specialHours ?? stand.specialHours;
  if (Array.isArray(entries)) result = { ...result, specialHours: validSpecialHours(entries, now) };
  return result;
}

export function pricePatch(stand, { item, expected, price }) {
  if (!validPrice(price) || !validPrice(expected)) throw Error('Invalid price');
  if (stand.items.find(i => i.id === item)?.price !== expected) throw Error('Price changed');
  return { prices: Object.fromEntries(stand.items.map(i => [i.id, i.id === item ? price : i.price])) };
}

export function schedulePatch(stand, entry, now = Date.now()) {
  if (!validSchedule(entry, now)) throw Error('Invalid schedule');
  const entries = validSpecialHours(stand.specialHours, now).filter(e => e.day !== entry.day);
  if (entry.mode !== 'clear') entries.push(entry);
  return { specialHours: validSpecialHours(entries, now) };
}
