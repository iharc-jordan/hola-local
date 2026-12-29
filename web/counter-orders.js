import { counterBill, counterName } from './logic.js';
import { playaDay } from './special.js';

export const ORDER_KEY = 'hola-local.counter-orders.v1';
export const ORDER_LIMIT = 8;

export const preferences = [
  { es: 'Sin cebolla, por favor.', en: 'No onions, please.' },
  { es: 'Sin cilantro, por favor.', en: 'No cilantro, please.' },
  { es: 'Con la salsa aparte, por favor.', en: 'Salsa on the side, please.' },
  { es: 'Sin picante, por favor.', en: 'No spice, please.' },
  { es: 'Para llevar, por favor.', en: 'To go, please.' }
];

export function orderLabel(raw) {
  if (typeof raw !== 'string') return null;
  if (!raw.trim()) return '';
  const label = counterName(raw);
  return label && Array.from(label).length <= 32 ? label : null;
}

// Build an explicit allowlist on both paths. Never serialize the calculator or an unfinished item.
function snapshot(day, rawLabel, entries, notes) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(day + 'T12:00:00Z');
  if (!Number.isFinite(date.getTime()) || day !== date.toISOString().slice(0, 10)) return null;
  const label = orderLabel(rawLabel);
  const bill = counterBill(entries);
  if (label === null || !bill?.lines.length || !Array.isArray(notes) || notes.length > preferences.length) return null;
  const chosen = preferences.map(note => note.es).filter(text => notes.includes(text));
  if (chosen.length !== notes.length) return null;
  return { day, label, entries: bill.lines.map(({ name, price, quantity }) => ({ name, price, quantity })),
    notes: chosen };
}

// Do not replace unreadable data on the next save. Deleting it requires a separate confirmation.
export function readOrders() {
  let raw;
  try { raw = localStorage.getItem(ORDER_KEY); }
  catch { return { error: 'blocked' }; }
  if (raw === null) return { orders: [] };
  if (raw.length > 256_000) return { error: 'unreadable' };
  try {
    const values = JSON.parse(raw);
    if (!Array.isArray(values) || values.length > ORDER_LIMIT) return { error: 'unreadable' };
    const orders = [];
    for (const row of values) {
      const order = row && snapshot(row.day, row.label, row.entries, row.notes);
      if (!order || Object.keys(row).length !== 4 ||
          row.entries.some(line => Object.keys(line).length !== 3)) return { error: 'unreadable' };
      orders.push(order);
    }
    return { orders };
  } catch { return { error: 'unreadable' }; }
}

function writeOrders(orders) {
  try {
    if (orders.length) localStorage.setItem(ORDER_KEY, JSON.stringify(orders));
    else localStorage.removeItem(ORDER_KEY);
    return null;
  } catch { return 'blocked'; }
}

export function saveOrder(label, entries, notes) {
  const next = snapshot(playaDay(), label, entries, notes);
  if (!next) return 'invalid';
  const { orders, error } = readOrders();
  if (error) return error;
  const sameOrder = orders.some(order => JSON.stringify({ ...order, day: next.day }) === JSON.stringify(next));
  if (sameOrder) return 'duplicate';
  if (orders.length >= ORDER_LIMIT) return 'full';
  return writeOrders([next, ...orders]);
}

// Recheck the specific saved copy immediately before loading or deleting. Another tab
// may have removed it or inserted a different favorite at the same position.
function lookup(order) {
  const { orders, error } = readOrders();
  if (error) return { error };
  const index = orders.findIndex(item => JSON.stringify(item) === JSON.stringify(order));
  return index === -1 ? { error: 'changed' } : { orders, index };
}

export function checkOrder(order) {
  return lookup(order).error || null;
}

export function removeOrder(order) {
  const { orders, index, error } = lookup(order);
  if (error) return error;
  orders.splice(index, 1);
  return writeOrders(orders);
}

export function removeUnreadableOrders() {
  return readOrders().error === 'unreadable' ? writeOrders([]) : 'changed';
}
