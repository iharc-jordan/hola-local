
// Only confirmed server responses enter this ledger. Cash tendered, change,
// search text and unfinished baskets never leave this mounted view.
const LIMIT = 9_999_999_999;
const METHODS = ['cash', 'card', 'transfer'];
const CATEGORIES = ['supplies', 'transport', 'rent', 'utilities', 'labor', 'other'];
const ZONE = 'America/Cancun';
const words = {
  cash: ['Efectivo', 'Cash'], card: ['Tarjeta', 'Card'], transfer: ['Transferencia', 'Transfer'],
  supplies: ['Insumos', 'Supplies'], transport: ['Transporte', 'Transport'], rent: ['Renta', 'Rent'],
  utilities: ['Servicios', 'Utilities'], labor: ['Mano de obra', 'Labor'], other: ['Otro', 'Other'],
  sale: ['Venta', 'Sale'], expense: ['Gasto', 'Expense']
};
const label = (key, en) => words[key]?.[en ? 1 : 0] ?? '';
const integer = (x, min = 0, max = LIMIT) => Number.isSafeInteger(x) && x >= min && x <= max;

// One decimal separator, no implicit rounding, thousands separators or signs.
function parseCents(text) {
  if (typeof text !== 'string') return null;
  const parts = /^([0-9]{1,8})(?:[.,]([0-9]{1,2}))?$/.exec(text.trim());
  if (!parts) return null;
  const cents = Number(parts[1]) * 100 + Number((parts[2] || '').padEnd(2, '0'));
  return integer(cents) ? cents : null;
}

function decimal(cents) {
  if (!Number.isSafeInteger(cents)) return '';
  return (cents < 0 ? '-' : '') + Math.floor(Math.abs(cents) / 100) + '.' +
    String(Math.abs(cents) % 100).padStart(2, '0');
}

function formatMXN(cents, fixed = false) {
  if (!Number.isSafeInteger(cents)) return '—';
  const [whole, fraction] = decimal(Math.abs(cents)).split('.');
  return (cents < 0 ? '−' : '') + '$' + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') +
    (fixed || fraction !== '00' ? '.' + fraction : '');
}

function salesBasket(items, quantities) {
  if (!(quantities instanceof Map) || !Array.isArray(items) || quantities.size > 60) return null;
  let total = 0, count = 0;
  const lines = [], seen = new Set();
  for (const item of items) {
    if (!quantities.has(item.id)) continue;
    const quantity = quantities.get(item.id);
    if (seen.has(item.id) || !integer(quantity, 1, 99) || !integer(item.price, 1, 999_999)) return null;
    seen.add(item.id);
    const price = item.price * 100;
    total += price * quantity;
    if (!integer(total)) return null;
    count += quantity;
    lines.push({ item: item.id, quantity, price });
  }
  return lines.length === quantities.size ? { total, count, lines } : null;
}

function writeBody(action, active) {
  if (action.op === 'open') return !active && integer(action.opening) ? { op: 'open', opening: action.opening } : null;
  if (!active?.version || active.closedAt) return null;
  const { op, method, lines, category, amount, counted, entry } = action;
  const payload = { op, version: active.version };
  if (op === 'expense' && METHODS.includes(method) && CATEGORIES.includes(category) && integer(amount, 1))
    return { ...payload, method, category, amount };
  if (op === 'void' && active.entries.some(record => record.id === entry && !record.voidedAt))
    return { ...payload, entry };
  if (op === 'close' && (counted === null || integer(counted))) return { ...payload, counted };
  if (op !== 'sale' || !METHODS.includes(method) || !Array.isArray(lines) || !integer(lines.length, 1, 60)) return null;
  let sum = 0;
  const ids = new Set();
  for (const line of lines) {
    if (typeof line?.item !== 'string' || !line.item || ids.has(line.item) || !integer(line.quantity, 1, 99) ||
        !integer(line.price, 100, 99_999_900) || line.price % 100 !== 0) return null;
    ids.add(line.item);
    sum += line.quantity * line.price;
  }
  if (!integer(sum, 1)) return null;
  return { ...payload, method, lines: lines.map(({ item, price, quantity }) => ({ item, price, quantity })) };
}

// Never reuse an identifier for a different amount, method, shift or revision.
// An uncertain response blocks new writes. Retry reads first, then replays the
// identical submitted body against the server's per-account request history.
function salesSession({ book, perform, lang, uuid = () => crypto.randomUUID() }) {
  const en = lang === 'en';
  let current = book, busy = false, pending = null, stale = false;
  const problem = () => new Error(en ? 'Refresh and check the shift before continuing.' :
    'Actualiza y revisa el turno antes de continuar.');
  async function send(payload) {
    const next = await perform(payload);
    if (!next || !Array.isArray(next.recent) ||
        !(next.active === null || (next.active?.version && Array.isArray(next.active.entries)))) throw problem();
    current = next;
    stale = false;
    return next;
  }
  async function once(task) {
    if (busy) throw problem();
    busy = true;
    try { return await task(); } finally { busy = false; }
  }
  async function commit() {
    try {
      const result = await send(JSON.parse(pending));
      pending = null;
      return result;
    } catch (error) {
      // Client rejection is definitive. A timeout or missing response is not.
      const status = Number(error?.status);
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        pending = null;
        stale = status === 409;
      }
      throw error;
    }
  }
  return {
    get book() { return current; },
    get busy() { return busy; },
    get pending() { return pending ? JSON.parse(pending).op : null; },
    get stale() { return stale; },
    read: id => once(() => send(id ? { op: 'read', id } : { op: 'read' })),
    submit: action => once(async () => {
      if (pending || stale) throw problem();
      const payload = writeBody(action, current.active);
      if (!payload) throw problem();
      pending = JSON.stringify({ ...payload, requestId: uuid() });
      return commit();
    }),
    retry: () => once(async () => {
      if (!pending) throw problem();
      await send({ op: 'read' });
      return commit();
    })
  };
}

const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE, year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function localStamp(time) {
  if (!time || !Number.isFinite(Date.parse(time))) return '';
  const fields = Object.fromEntries(stamp.formatToParts(new Date(time)).map(part => [part.type, part.value]));
  return [fields.year, fields.month, fields.day].join('-') + ' ' + [fields.hour, fields.minute, fields.second].join(':');
}

function csvCell(value) {
  const clean = String(value ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');
  // Quoting does not neutralize spreadsheet formulas. Shield even signed
  // numeric fields and names with leading punctuation or invisible spacing.
  const risky = /^[\s\p{Cf}'"]*[=+\-@]/u.test(clean.normalize('NFKC'));
  return '"' + (risky ? "'" : '') + clean.replaceAll('"', '""') + '"';
}

function shiftCSV(shift, lang = 'es') {
  const en = lang === 'en';
  const t = (es, english) => en ? english : es;
  const rows = [en ?
    ['Shift', 'Playa time', 'Type', 'Method', 'Category', 'Item (ES)', 'Qty', 'Unit MXN', 'Original line MXN',
      'Sales MXN', 'Expenses MXN', 'Cash MXN', 'Entry', 'Voided at (Playa)'] :
    ['Turno', 'Hora de Playa', 'Tipo', 'Forma', 'Categoría', 'Artículo (ES)', 'Cantidad', 'Precio MXN', 'Línea original MXN',
      'Ventas MXN', 'Gastos MXN', 'Caja MXN', 'Movimiento', 'Anulado en Playa']];
  const balance = (title, cents, when) => {
    if (Number.isSafeInteger(cents))
      rows.push([shift.id, localStamp(when), title, '', '', '', '', '', '', '', '', decimal(cents), '', '']);
  };
  balance(t('Efectivo inicial', 'Opening cash'), shift.opening, shift.openedAt);
  for (const entry of [...shift.entries].reverse()) {
    const sale = entry.kind === 'sale';
    const lines = sale && entry.lines?.length ? entry.lines : [null];
    for (const [index, line] of lines.entries()) {
      const included = index === 0 ? decimal(entry.voidedAt ? 0 : entry.amount) : '';
      rows.push([shift.id, localStamp(entry.createdAt), label(entry.kind, en), label(entry.method, en),
        label(entry.category, en), line?.name, line?.quantity, decimal(line?.price),
        decimal(line ? line.quantity * line.price : entry.amount), sale ? included : '', sale ? '' : included,
        '', entry.id, localStamp(entry.voidedAt)]);
    }
  }
  balance(t('Efectivo esperado', 'Expected cash'), shift.expected, shift.closedAt);
  balance(t('Efectivo contado', 'Counted cash'), shift.counted, shift.closedAt);
  balance(t('Diferencia', 'Difference'), shift.difference, shift.closedAt);
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (typeof attrs === 'string') node.className = attrs;
  else for (const [key, value] of Object.entries(attrs || {})) {
    if (value !== null && value !== undefined) node.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== false && child !== null && child !== undefined) node.append(child);
  }
  return node;
}
const mark = name => ({ 'data-sd': name });
function button(key, title, handler, css = '') {
  const node = el('button', { type: 'button', class: 'sd-btn ' + css, ...mark(key) }, title);
  node.addEventListener('click', handler);
  return node;
}
const hint = text => el('p', 'sd-muted', text);
const money = amount => el('strong', 'sd-money', formatMXN(amount));
const folded = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let weekSequence = 0;

// Aggregates can exceed the per-entry limit. Reject incomplete days, missing
// payment methods and inconsistent totals instead of filling gaps with zeroes.
function salesWeek(report) {
  const valid = value => Number.isSafeInteger(value) && value >= 0;
  const date = day => {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
    const stamp = Date.parse(day + 'T12:00:00Z');
    return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === day ? stamp : NaN;
  };
  const columns = ['sales', 'expenses', 'saleCount', 'expenseCount'];
  const totals = row => row && columns.every(key => valid(row[key])) &&
    (row.sales === 0) === (row.saleCount === 0) && (row.expenses === 0) === (row.expenseCount === 0);
  const first = date(report?.from);
  if (!totals(report) || !Number.isFinite(first) || !Array.isArray(report.days) || report.days.length !== 7 ||
      !Array.isArray(report.items) || report.items.length > 5 ||
      date(report.through) !== first + 6 * 86400_000) return null;

  const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
  const days = [];
  for (const row of report.days) {
    if (!totals(row) || date(row.day) !== first + days.length * 86400_000) return null;
    days.push({ day: row.day, sales: row.sales, expenses: row.expenses,
      saleCount: row.saleCount, expenseCount: row.expenseCount });
  }
  if (columns.some(key => sum(days, key) !== report[key])) return null;
  const byMethod = {};
  for (const method of METHODS) {
    const entry = report.byMethod?.[method];
    if (!valid(entry?.sales) || !valid(entry?.expenses)) return null;
    byMethod[method] = { sales: entry.sales, expenses: entry.expenses };
  }
  if (['sales', 'expenses'].some(key => sum(Object.values(byMethod), key) !== report[key])) return null;

  const items = [];
  for (const entry of report.items) {
    if (typeof entry?.item !== 'string' || !entry.item || typeof entry.name !== 'string' || !entry.name.trim() ||
        !valid(entry.quantity) || !entry.quantity || !valid(entry.sales) || !entry.sales) return null;
    items.push({ item: entry.item, name: entry.name, quantity: entry.quantity, sales: entry.sales });
  }
  if (sum(items, 'sales') > report.sales) return null;
  items.sort((a, b) => b.quantity - a.quantity);
  const { from, through, sales, expenses, saleCount, expenseCount } = report;
  // Round the average to the nearest centavo without rounding other figures.
  const remainder = saleCount ? sales % saleCount : 0;
  const average = saleCount ? (sales - remainder) / saleCount + Number(2 * remainder >= saleCount) : null;
  return { from, through, sales, expenses, saleCount, expenseCount, average, days, byMethod, items };
}

// A second device can change a selection's price, name or portion. Preserve
// matching quantities, drop deleted items and require a fresh review before
// showing a new change calculation. Unselected changes need no interruption.
function reconcileSaleMenu(previous, latest, qty) {
  if (!Array.isArray(latest) || !latest.length) throw new Error('Missing menu');
  const current = new Map(latest.map(item => [item.id, item]));
  let changed = false;
  for (const id of qty.keys()) {
    const old = previous.find(item => item.id === id), next = current.get(id);
    if (!next) qty.delete(id);
    if (!old || !next || old.price !== next.price || ['es', 'en'].some(code =>
      old.name?.[code] !== next.name?.[code] || old.detail?.[code] !== next.detail?.[code])) changed = true;
  }
  return changed;
}

function salesDesk({ lang = 'es', profile, book, perform, onBack, loadWeek, loadProfile }) {
  const en = lang === 'en', t = (es, english) => en ? english : es;
  const tr = key => label(key, en);
  const root = el('section', { class: 'sd-desk', lang: t('es-MX', 'en'), ...mark('desk') });
  const ledger = salesSession({ book, perform, lang });
  const date = new Intl.DateTimeFormat(t('es-MX', 'en-US'), {
    timeZone: ZONE, day: 'numeric', month: 'short', year: 'numeric'
  });
  const stampOf = value => date.format(new Date(value)) + ' · ' + localStamp(value).slice(11, 16);
  const nameOf = item => item.name[en ? 'en' : 'es'] || item.name.es;
  const qty = new Map();
  let items = profile.items;
  const basket = () => salesBasket(items, qty);
  let initialMethod = METHODS.find(key => profile.payments?.includes(key)) || 'cash';
  const amountHint = t('Usa pesos de 0 a 99,999,999.99 con hasta dos decimales.',
    'Use 0 to 99,999,999.99 pesos, up to two decimal places.');
  const external = t('Cobra por tu cuenta. Aquí solo registras el pago recibido.',
    'Take payment separately. Only record the payment here.');
  const done = {
    open: t('Turno abierto.', 'Shift opened.'), sale: t('Venta registrada.', 'Sale recorded.'),
    expense: t('Gasto registrado.', 'Expense recorded.'), close: t('Turno cerrado.', 'Shift closed.'),
    void: t('Movimiento anulado.', 'Entry voided.')
  };
  let mode = 'sale', detail = null, search = '', limit = 8;
  let opening = '', cash = '', counted = '', cost = '', category = '';
  let method = initialMethod, expenseMethod = 'cash';
  let working = false, message = '', failure = '', finished = null, previousShift = null;
  let weekPanel;

  function modal(title, text, action, submit, dangerous = false) {
    if (working || root.querySelector('dialog')) return;
    const before = document.activeElement;
    const dialog = el('dialog', { class: 'sd-dialog', 'aria-label': title, ...mark('dialog') });
    const dismiss = () => {
      if (dialog.open && dialog.close) dialog.close();
      dialog.remove();
      before?.focus({ preventScroll: true });
    };
    const confirm = button('confirm', action, () => { dismiss(); submit(); },
      dangerous ? 'sd-danger' : 'sd-main-btn');
    const cancel = button('cancel', t('Volver', 'Go back'), dismiss);
    dialog.append(el('h2', '', title), el('div', 'sd-dialog-text', text), confirm, cancel);
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    root.append(dialog);
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    cancel.focus();
  }
  function resetBasket() {
    qty.clear();
    cash = search = '';
    method = initialMethod;
  }
  function resetDrafts() {
    resetBasket();
    opening = counted = cost = category = '';
    expenseMethod = 'cash';
    limit = 8;
  }
  function hasInput() { return !!(qty.size || cash || counted || opening || cost || category); }
  function back() {
    if (ledger.pending) {
      modal(t('Falta comprobar un movimiento', 'One entry is unconfirmed'),
        t('Al salir, revisa la actividad antes de registrar el movimiento otra vez.',
          'If you leave, check the activity before recording the entry again.'),
        t('Salir de todos modos', 'Leave anyway'), () => onBack(), true);
    } else if (hasInput()) {
      modal(t('¿Salir sin registrar?', 'Leave without recording?'),
        t('Se perderán las cantidades por registrar.', 'You’ll lose any amounts still being entered.'),
        t('Salir', 'Leave'), () => onBack(), true);
    } else onBack();
  }
  function go(next) {
    mode = next;
    message = failure = '';
    limit = 8;
    paint('workspace');
  }

  const changedQuote = t('El menú cambió. Revisa los artículos y el nuevo total antes de cobrar.',
    'The menu changed. Review the items and new total before taking payment.');
  async function refreshMenu() {
    if (!loadProfile) return false;
    const next = await loadProfile();
    if (!next || next.id !== profile.id || !Array.isArray(next.items) || !next.items.length)
      throw new Error(t('No pudimos comprobar tu menú.', 'Could not check your menu.'));
    const changed = reconcileSaleMenu(items, next.items, qty);
    profile = next;
    items = next.items;
    initialMethod = METHODS.find(key => profile.payments?.includes(key)) || 'cash';
    if (changed) {
      cash = search = '';
      if (mode === 'checkout') mode = 'sale';
    }
    return changed;
  }
  async function reviewSale() {
    if (working || ledger.pending || ledger.stale) return;
    if (!loadProfile) { go('checkout'); return; }
    working = true;
    message = failure = '';
    root.setAttribute('aria-busy', 'true');
    root.querySelectorAll('button,input').forEach(node => { node.disabled = true; });
    root.querySelector('[data-sd="working"]').textContent = t('Comprobando precios…', 'Checking prices…');
    try {
      if (await refreshMenu()) failure = changedQuote;
      else if (qty.size) mode = 'checkout';
    } catch (error) {
      failure = error?.message || t('No pudimos comprobar los precios.', 'Could not check the prices.');
    } finally {
      working = false;
      root.removeAttribute('aria-busy');
      paint(failure ? 'status' : 'workspace');
    }
  }

  async function run(action) {
    if (working) return;
    const read = action.op === 'read', retry = action.op === 'retry';
    if (!read && !retry && (ledger.stale || ledger.pending)) return;
    const op = retry ? ledger.pending : action.op;
    const shift = ledger.book.active?.id;
    if (!read && !retry) previousShift = shift;
    working = true;
    // A shift change or refresh supersedes both visible and in-flight reports.
    weekPanel?.remove();
    weekPanel = null;
    failure = message = '';
    root.setAttribute('aria-busy', 'true');
    root.querySelectorAll('button,input').forEach(node => { node.disabled = true; });
    root.querySelector('[data-sd="working"]').textContent = t('Consultando el turno…', 'Checking the shift…');
    try {
      const reviewed = read && !action.id && await refreshMenu();
      const next = await (read ? ledger.read(action.id) : retry ? ledger.retry() : ledger.submit(action));
      if (shift !== next.active?.id) { resetDrafts(); mode = 'sale'; }
      if (read) {
        if (action.id) {
          if (next.detail?.id !== action.id || !next.detail.closedAt)
            throw new Error(t('No se pudo abrir ese turno.', 'Could not open that shift.'));
          detail = next.detail;
          limit = 8;
        } else {
          detail = null;
          if (reviewed) failure = changedQuote;
          else message = t('Turno actualizado.', 'Shift refreshed.');
        }
      } else {
        message = done[op];
        detail = null;
        finished = op === 'close' ? next.recent.find(row => row.id === previousShift) : null;
        if (op === 'sale') { resetBasket(); mode = 'sale'; }
        if (op === 'expense') { cost = category = ''; mode = 'expense'; }
        if (op === 'close' || op === 'open') { resetDrafts(); mode = 'sale'; }
        previousShift = null;
      }
    } catch (error) {
      failure = error?.message || t('Revisa tu conexión.', 'Check your connection.');
      if (ledger.stale) {
        try {
          const pricesChanged = op === 'sale' && await refreshMenu();
          const next = await ledger.read();
          if (shift !== next.active?.id) resetDrafts();
          detail = null;
          mode = 'sale';
          failure += ' ' + t('Turno actualizado. Revisa los movimientos y precios antes de continuar.',
            'Shift refreshed. Check activity and prices before continuing.');
          if (pricesChanged) failure += ' ' + changedQuote;
        } catch {
          // Writes stay disabled until a fresh read succeeds.
        }
      }
    } finally {
      working = false;
      root.removeAttribute('aria-busy');
      paint('status');
    }
  }

  function input(key, title, raw, change) {
    const field = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off',
      spellcheck: 'false', placeholder: '0.00', ...mark(key), 'aria-label': title });
    field.value = raw;
    field.addEventListener('input', () => change(field.value));
    return el('label', 'sd-field', el('span', '', title), el('span', 'sd-input',
      el('span', { 'aria-hidden': 'true' }, '$'), field, el('span', 'sd-currency', 'MXN')));
  }
  function options(key, heading, values, selected, change) {
    const row = el('div', { class: 'sd-choices', role: 'group', 'aria-label': heading });
    for (const value of values) {
      const control = button(key + '-' + value, tr(value), () => {
        for (const option of row.children) option.setAttribute('aria-pressed', String(option === control));
        change(value);
      });
      control.setAttribute('aria-pressed', String(value === selected));
      row.append(control);
    }
    return el('div', 'sd-options', el('span', 'sd-label', heading), row);
  }
  function openShift() {
    const note = el('p', { class: 'sd-warning', 'aria-live': 'polite' });
    const amount = () => opening.trim() ? parseCents(opening) : 0;
    const submit = button('open', t('Abrir turno', 'Open shift'), () => {
      if (amount() !== null) run({ op: 'open', opening: amount() });
    }, 'sd-main-btn');
    const update = () => {
      submit.disabled = amount() === null;
      submit.textContent = t('Abrir turno', 'Open shift') + (submit.disabled ? '' : ' · ' + formatMXN(amount()));
      note.textContent = submit.disabled ? amountHint : '';
    };
    const field = input('opening', t('Efectivo inicial · opcional', 'Opening cash · optional'), opening,
      raw => { opening = raw; update(); });
    update();
    return el('section', 'sd-panel sd-form',
      el('h2', '', t('Empezar un turno', 'Start a shift')),
      hint(t('Cuenta el efectivo de la caja antes de la primera venta. Si empiezas sin cambio, deja el campo vacío.',
        'Count the cash in the drawer before your first sale. Leave blank to start at zero.')),
      field, note, submit);
  }


  function itemPicker() {
    const count = el('span', 'sd-pill');
    const tally = el('strong', { class: 'sd-money', ...mark('total') });
    const warning = el('p', { class: 'sd-warning', role: 'status' });
    const proceed = button('checkout', t('Revisar venta', 'Review sale'), reviewSale, 'sd-gold');
    const clear = button('clear', t('Vaciar', 'Clear'), () => {
      resetBasket(); paint('workspace');
    }, 'sd-link');
    const sum = () => {
      const quote = basket();
      proceed.disabled = !quote?.count;
      clear.hidden = qty.size === 0;
      count.textContent = quote?.count ? String(quote.count) : '';
      tally.textContent = quote ? formatMXN(quote.total) : '—';
      warning.textContent = quote ? '' : t('Reduce la cantidad. El máximo por venta es $99,999,999.99.',
        'Reduce quantities. The maximum sale is $99,999,999.99.');
    };
    const grid = el('div', 'sd-items');
    const noResults = hint(t('Sin coincidencias.', 'No matching items.'));
    const filter = el('input', { class: 'sd-search', type: 'search', autocomplete: 'off',
      placeholder: t('Buscar en el menú', 'Find a menu item'), 'aria-label': t('Buscar en el menú', 'Find a menu item'), ...mark('search') });
    filter.value = search;
    const matches = [];
    for (const item of items) {
      const caption = nameOf(item);
      const portion = item.detail?.[en ? 'en' : 'es'] || item.detail?.es || '';
      const info = el('div', 'sd-item-info', el('strong', '', caption),
        portion && el('small', '', portion), money(item.price * 100));
      const amount = el('span', { class: 'sd-count', 'aria-live': 'polite', ...mark('quantity-' + item.id) });
      const adjust = delta => {
        const value = (qty.get(item.id) || 0) + delta;
        if (!integer(value, 0, 99)) return;
        if (value) qty.set(item.id, value); else qty.delete(item.id);
        update(); sum();
        if (value === 0) plus.focus({ preventScroll: true });
        if (value === 99) minus.focus({ preventScroll: true });
      };
      const minus = button('minus-' + item.id, '−', () => adjust(-1), 'sd-step');
      const plus = button('plus-' + item.id, '+', () => adjust(1), 'sd-step sd-step-plus');
      minus.setAttribute('aria-label', t('Quitar uno de ', 'Remove one ') + caption);
      plus.setAttribute('aria-label', t('Agregar uno de ', 'Add one ') + caption);
      const row = el('div', 'sd-item', info, el('div', 'sd-stepper', minus, amount, plus));
      const update = () => {
        const number = qty.get(item.id) || 0;
        minus.disabled = number === 0;
        plus.disabled = number >= 99;
        amount.textContent = String(number);
        amount.setAttribute('aria-label', caption + ' · ' + number);
        row.classList.toggle('sd-selected', number > 0);
      };
      update();
      matches.push([row, folded(item.name.es + ' ' + (item.name.en || '') + ' ' + portion)]);
      grid.append(row);
    }
    const apply = () => {
      search = filter.value;
      const text = folded(search.trim());
      for (const [row, term] of matches) row.hidden = !term.includes(text);
      noResults.hidden = matches.some(([row]) => !row.hidden);
    };
    filter.addEventListener('input', apply);
    apply(); sum();
    return el('section', 'sd-panel sd-menu',
      el('div', 'sd-between', el('h2', '', t('¿Qué vendiste?', 'What did you sell?')), clear),
      items.length > 6 && filter, grid, noResults, warning,
      el('div', 'sd-cart', el('div', { class: 'sd-cart-value', 'aria-live': 'polite' }, count, tally), proceed));
  }

  function checkout() {
    const quote = basket();
    if (!quote?.count) return itemPicker();
    const change = el('p', { class: 'sd-change', role: 'status', ...mark('change') });
    const paid = input('cash', t('Recibiste en efectivo · opcional', 'Cash received · optional'),
      cash, raw => { cash = raw; update(); });
    const methods = options('method', t('¿Cómo te pagaron?', 'How did they pay?'), METHODS, method,
      value => {
        if (value === method) return;
        method = value;
        cash = '';
        paid.querySelector('input').value = '';
        update();
      });
    const pay = button('sale', t('Registrar venta pagada', 'Record paid sale') + ' · ' + formatMXN(quote.total),
      () => run({ op: 'sale', method, lines: quote.lines }), 'sd-main-btn');
    function update() {
      paid.hidden = method !== 'cash';
      const check = method === 'cash' && cash.trim() !== '';
      const received = check ? parseCents(cash) : quote.total;
      pay.disabled = received === null || received < quote.total;
      change.classList.toggle('sd-invalid', pay.disabled);
      change.textContent = !check ? '' : received === null ? amountHint :
        received < quote.total ? t('Faltan ', 'Still due ') + formatMXN(quote.total - received) :
        t('Cambio ', 'Change ') + formatMXN(received - quote.total);
    }
    update();
    return el('section', 'sd-panel sd-form',
      el('div', 'sd-between', el('h2', '', t('Revisar venta', 'Review sale')),
        button('edit', t('Editar', 'Edit'), () => go('sale'), 'sd-link')),
      el('div', 'sd-receipt', quote.lines.map(line =>
        pair(line.quantity + ' × ' + nameOf(items.find(x => x.id === line.item)), line.quantity * line.price)),
      pair('Total · MXN', quote.total, 'sd-total')),
      methods, paid, change, hint(external), pay);
  }

  function expense() {
    const warning = el('p', { class: 'sd-warning', role: 'status' });
    const amount = input('expense-amount', t('¿Cuánto pagaste?', 'How much did you pay?'), cost,
      raw => { cost = raw; update(); });
    const categories = options('category', t('Concepto', 'Category'), CATEGORIES, category,
      value => { category = value; update(); });
    const methods = options('expense-method', t('¿Cómo pagaste?', 'How did you pay?'), METHODS, expenseMethod,
      value => { expenseMethod = value; });
    const save = button('expense', '', () => {
      const value = parseCents(cost);
      if (value && category) run({ op: 'expense', amount: value, category, method: expenseMethod });
    }, 'sd-main-btn');
    function update() {
      const value = parseCents(cost);
      save.disabled = !value || !category;
      warning.textContent = cost.trim() && !value ? t('Escribe de $0.01 a $99,999,999.99.',
        'Enter $0.01 to $99,999,999.99.') : '';
      save.textContent = t('Registrar gasto', 'Record expense') + (value ? ' · ' + formatMXN(value) : '');
    }
    update();
    return el('section', 'sd-panel sd-form', el('h2', '', t('Gasto del negocio', 'Business expense')),
      amount, warning, categories, methods,
      hint(t('Registra solo lo que ya pagaste. El efectivo se resta de la caja.',
        'Only record expenses already paid. Cash expenses reduce the expected drawer amount.')), save);
  }

  function closeShift(shift) {
    const result = el('p', { class: 'sd-change', role: 'status', ...mark('difference') });
    const value = () => counted.trim() ? parseCents(counted) : null;
    const count = input('counted', t('Efectivo contado · opcional', 'Counted cash · optional'), counted,
      raw => { counted = raw; update(); });
    const close = button('close', t('Cerrar turno', 'Close shift'), () => {
      const amount = value();
      if (counted.trim() && amount === null) return;
      modal(t('¿Cerrar este turno?', 'Close this shift?'), [
        pair(t('Efectivo esperado', 'Expected cash'), shift.expected),
        amount === null ? hint(t('Sin conteo final.', 'No closing count.')) :
          [pair(t('Contado', 'Counted'), amount), pair(t('Diferencia', 'Difference'), amount - shift.expected)],
        (qty.size || cost || category) && el('p', 'sd-warning', t('Se perderán los movimientos sin registrar.',
          'Unsubmitted entries will be lost.')),
        hint(t('Después del cierre ya no podrás anular movimientos.', 'Entries cannot be voided after closing.'))
      ], t('Sí, cerrar turno', 'Yes, close shift'), () => run({ op: 'close', counted: amount }));
    });
    function update() {
      const amount = value();
      close.disabled = !!counted.trim() && amount === null;
      result.classList.toggle('sd-invalid', close.disabled);
      result.textContent = close.disabled ? amountHint : amount === null ? '' :
        t('Diferencia ', 'Difference ') + formatMXN(amount - shift.expected, true);
    }
    update();
    return el('section', 'sd-panel sd-form', el('h2', '', t('Cierre de caja', 'Close the drawer')),
      pair(t('Efectivo esperado', 'Expected cash'), shift.expected), count, result, close);
  }

  function pair(title, amount, cls = '') {
    return el('div', 'sd-pair ' + cls, el('span', '', title), money(amount));
  }
  const amountBlock = (title, amount) => el('div', 'sd-stat', el('span', '', title), money(amount));
  function stats(summary) {
    return el('div', 'sd-stats',
      amountBlock(t('Ventas', 'Sales') + ' · ' + summary.saleCount, summary.sales),
      amountBlock(t('Gastos', 'Expenses') + ' · ' + summary.expenseCount, summary.expenses));
  }
  function methodsTable(shift) {
    const heading = t('Por forma de pago', 'By payment method');
    return el('div', { class: 'sd-overflow', tabindex: '0', role: 'region', 'aria-label': heading },
      el('table', 'sd-table', el('caption', '', heading),
        el('thead', '', el('tr', '', [t('Forma', 'Method'), t('Ventas', 'Sales'), t('Gastos', 'Expenses')]
          .map(text => el('th', { scope: 'col' }, text)))),
        el('tbody', '', METHODS.map(key => el('tr', '',
          el('th', { scope: 'row' }, tr(key)),
          el('td', '', formatMXN(shift.byMethod[key].sales)),
          el('td', '', formatMXN(shift.byMethod[key].expenses)))))));
  }
  function overview(shift) {
    if (!shift) return el('section', { class: 'sd-hero', ...mark('overview') },
      el('p', 'sd-kicker', t('Sin turno abierto', 'No open shift')),
      el('h2', '', t('Tu caja, al día', 'Keep track of your till')),
      el('p', '', t('Registra lo que entra y sale. Solo tú ves estos movimientos.',
        'Track what comes in and goes out. Your entries stay private.')));
    return el('section', { class: 'sd-hero', ...mark('overview') },
      el('p', 'sd-kicker', (shift.closedAt ? t('Turno cerrado', 'Closed shift') : t('Turno abierto', 'Open shift')) +
        ' · ' + stampOf(shift.openedAt)),
      el('div', 'sd-balance', el('span', '', t('Efectivo esperado', 'Expected cash')),
        el('strong', { ...mark('expected') }, formatMXN(shift.expected, true))),
      stats(shift));
  }
  function today() {
    const now = ledger.book.today;
    if (!now) return el('section', 'sd-panel sd-form', el('h2', '', t('Hoy en Playa', 'Today in Playa')),
      hint(t('Actualiza para ver el día completo.', 'Refresh to see the full day.')));
    return el('section', { class: 'sd-panel sd-form', ...mark('today') },
      el('h2', '', now.day === localStamp(new Date().toISOString()).slice(0, 10)
        ? t('Hoy en Playa', 'Today in Playa') : t('Resumen diario', 'Daily totals')),
      hint(date.format(new Date(now.day + 'T12:00:00Z')) + t(' · Todos los turnos', ' · All shifts')),
      stats(now), el('details', 'sd-details',
        el('summary', '', t('Ver formas de pago', 'View payment methods')), methodsTable(now)));
  }

  function weekReport(report, reload) {
    const dateStamp = day => new Date(day + 'T12:00:00Z');
    const dayFormat = new Intl.DateTimeFormat(t('es-MX', 'en-US'), { timeZone: ZONE, day: 'numeric', month: 'short' });
    const range = date.format(dateStamp(report.from)) + ' – ' + date.format(dateStamp(report.through));
    const checked = localStamp(new Date(Date.now()).toISOString());
    const current = report.through === checked.slice(0, 10);
    const partial = current ? t('Hoy sigue en curso', 'Today is still in progress') :
      t('Actualiza para consultar el día de hoy', 'Refresh for today’s figures');
    const heading = t('Totales por día', 'Daily totals');
    const daily = el('div', { class: 'sd-overflow', tabindex: '0', role: 'region', 'aria-label': heading },
      el('table', { class: 'sd-table sd-week-days', ...mark('week-days') }, el('caption', '', heading),
        el('thead', '', el('tr', '', [t('Día', 'Day'), t('Ventas', 'Sales'), t('Gastos', 'Expenses')]
          .map(text => el('th', { scope: 'col' }, text)))),
        el('tbody', '', report.days.map(row => {
          const today = current && row.day === report.through;
          const caption = today ? t('Hoy', 'Today') : dayFormat.format(dateStamp(row.day));
          return el('tr', { class: today ? 'sd-week-today' : '', 'data-sd-day': row.day },
            el('th', { scope: 'row' }, el('time', { datetime: row.day }, caption)),
            el('td', '', formatMXN(row.sales)), el('td', '', formatMXN(row.expenses)));
        }))));
    const items = report.items.length ? el('div', { class: 'sd-week-rank', ...mark('week-items') },
      el('h3', '', t('Más vendidos por cantidad', 'Top items by quantity')),
      el('ol', '', report.items.map(item => el('li', '',
        el('strong', 'sd-week-qty', item.quantity + ' ×'),
        el('span', { translate: 'no' }, item.name), money(item.sales))))) :
      report.saleCount ? hint(t('Sin detalle de artículos para estas ventas.', 'No item details available for these sales.')) : null;
    const noSales = report.expenseCount ? t('No hay ventas registradas para estas fechas.', 'No sales recorded for these dates.') :
      t('No hay ventas ni gastos registrados para estas fechas.', 'No sales or expenses recorded for these dates.');
    return el('div', { class: 'sd-week-report', ...mark('week-report') },
      el('div', { role: 'status' }, el('p', 'sd-week-range', range),
        hint(partial + t(' · Consulta de las ', ' · Checked at ') + checked.slice(11, 16) + t(' en Playa', ' Playa time'))),
      stats(report),
      report.average === null ? hint(noSales) :
        el('div', { class: 'sd-pair', ...mark('week-average') },
          el('span', '', t('Promedio por venta', 'Average sale')),
          el('strong', 'sd-money', formatMXN(report.average, true))),
      items, daily,
      el('details', 'sd-details', el('summary', '', t('Formas de pago de los 7 días', 'Payment methods for all 7 days')),
        methodsTable(report)),
      button('week-refresh', t('Actualizar informe', 'Refresh report'), reload));
  }

  function week() {
    if (typeof loadWeek !== 'function' || ledger.pending || ledger.stale) return null;
    if (weekPanel) return weekPanel;
    const content = el('div', { class: 'sd-week-content', id: 'sd-week-' + (++weekSequence), hidden: '' });
    const sign = el('span', { 'aria-hidden': 'true' }, '+');
    const trigger = button('week', [t('Últimos 7 días', 'Last 7 days'), sign], () => {
      if (!mounted()) return;
      const expand = content.hidden;
      content.hidden = !expand;
      trigger.setAttribute('aria-expanded', String(expand));
      sign.textContent = expand ? '−' : '+';
      if (expand && cachedThrough !== localStamp(new Date(Date.now()).toISOString()).slice(0, 10)) readWeek();
    }, 'sd-week-trigger');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', content.id);
    const panel = el('section', 'sd-panel sd-week', el('h2', '', trigger), content);
    weekPanel = panel;
    const mounted = () => panel === weekPanel && panel.isConnected && !working;
    let loading = false, cachedThrough;
    async function readWeek() {
      if (loading || !mounted() || content.hidden) return;
      loading = true;
      cachedThrough = null;
      if (content.contains(document.activeElement)) trigger.focus({ preventScroll: true });
      content.setAttribute('aria-busy', 'true');
      content.replaceChildren(el('p', { class: 'sd-muted', role: 'status', ...mark('week-loading') },
        t('Consultando los últimos 7 días…', 'Loading the last 7 days…')));
      try {
        const result = await loadWeek();
        if (!mounted()) return;
        const report = salesWeek(result);
        if (!report) throw new Error();
        content.replaceChildren(weekReport(report, readWeek));
        cachedThrough = report.through;
      } catch {
        if (!mounted()) return;
        content.replaceChildren(el('p', { class: 'sd-warning', role: 'alert', ...mark('week-error') },
          t('No pudimos comprobar los totales de estos 7 días.', 'We couldn’t verify the totals for these 7 days.')),
        button('week-retry', t('Volver a intentar', 'Try again'), readWeek));
      } finally {
        loading = false;
        content.removeAttribute('aria-busy');
      }
    }
    return panel;
  }

  function exportFile(shift) {
    try {
      const file = new Blob([shiftCSV(shift, lang)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(file);
      const a = el('a', { href: url, download: 'hola-local-' + localStamp(shift.openedAt).slice(0, 10) +
        '-' + shift.id.slice(0, 8) + '.csv' });
      a.hidden = true;
      root.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      failure = t('No se pudo descargar el archivo.', 'The file could not be downloaded.');
      paint('status');
    }
  }
  function summary(shift) {
    return el('section', 'sd-panel sd-form',
      el('h2', '', t('Resumen del turno', 'Shift summary')),
      shift.closedAt && hint(t('Cierre ', 'Closed ') + stampOf(shift.closedAt)),
      methodsTable(shift), pair(t('Efectivo inicial', 'Opening cash'), shift.opening),
      pair(t('Ventas en efectivo', 'Cash sales'), shift.byMethod.cash.sales),
      pair(t('Gastos en efectivo', 'Cash expenses'), shift.byMethod.cash.expenses),
      pair(t('Efectivo esperado', 'Expected cash'), shift.expected, 'sd-total'),
      shift.counted !== null && pair(t('Efectivo contado', 'Counted cash'), shift.counted),
      shift.difference !== null && pair(t('Diferencia', 'Difference'), shift.difference),
      shift.closedAt && shift.counted === null && hint(t('Sin conteo final.', 'No closing count.')),
      button('csv', t('Descargar turno en CSV', 'Download shift CSV'), () => exportFile(shift)));
  }

  function voidEntry(entry) {
    const kind = entry.kind === 'sale' ? tr('sale') : tr(entry.category);
    modal(t('¿Anular este movimiento?', 'Void this entry?'), [
      pair(kind + ' · ' + tr(entry.method), entry.amount), hint(stampOf(entry.createdAt)),
      entry.lines.map(line => el('p', 'sd-small', line.quantity + ' × ' + line.name)),
      hint(t('Se excluirá de los totales. Esto no devuelve dinero.',
        'It will be excluded from totals. No money will be refunded.'))
    ], t('Anular movimiento', 'Void entry'), () => run({ op: 'void', entry: entry.id }), true);
  }
  function activity(shift, all) {
    const canVoid = !shift.closedAt && shift.id === ledger.book.active?.id && !ledger.pending && !ledger.stale;
    const visible = shift.entries.slice(0, all ? limit : 3);
    const rows = visible.map(entry => {
      const title = entry.kind === 'sale' ? tr('sale') : tr('expense') + ' · ' + tr(entry.category);
      const subtitle = localStamp(entry.createdAt).slice(5, 16) + ' · ' + tr(entry.method);
      const ask = canVoid && !entry.voidedAt && button('void-' + entry.id, t('Anular', 'Void'),
        () => voidEntry(entry), 'sd-link sd-warn-link');
      if (ask) ask.setAttribute('aria-label', t('Anular ', 'Void ') + title + ' · ' + subtitle + ' · ' + formatMXN(entry.amount));
      return el('li', { class: 'sd-entry' + (entry.voidedAt ? ' sd-voided' : ''), ...mark('entry-' + entry.id) },
        pair(title, entry.amount),
        entry.lines.length > 0 && el('div', 'sd-lines', entry.lines.map(line =>
          el('p', '', line.quantity + ' × ' + line.name + ' · ' + formatMXN(line.price)))),
        el('div', 'sd-between', el('span', 'sd-small', subtitle), ask,
          entry.voidedAt && el('span', 'sd-flag', t('Anulado', 'Voided'))));
    });
    return el('section', 'sd-panel sd-activity',
      el('h2', '', all ? t('Movimientos', 'Entries') : t('Actividad reciente', 'Recent activity')),
      rows.length ? el('ul', '', rows) : hint(t('Todavía no hay movimientos.', 'No entries yet.')),
      all && visible.length < shift.entries.length && button('more', t('Ver más', 'Show more'), () => {
        const last = visible.length;
        limit += 12;
        paint();
        const next = root.querySelectorAll('.sd-entry')[last];
        if (next) { next.tabIndex = -1; next.focus(); }
      }), !all && button('see-shift', t('Ver turno y cierre', 'View and close shift'), () => go('shift'), 'sd-link'));
  }

  function history() {
    const recent = ledger.book.recent;
    if (!recent.length) return null;
    const list = el('details', 'sd-panel sd-details sd-history',
      el('summary', { ...mark('history') }, t('Turnos cerrados', 'Closed shifts') + ' · ' + recent.length),
      recent.map(row => button('detail-' + row.id,
        [el('span', '', stampOf(row.openedAt)), el('small', '', t('Ventas ', 'Sales ') + formatMXN(row.sales) +
          t(' · Gastos ', ' · Expenses ') + formatMXN(row.expenses))],
        () => run({ op: 'read', id: row.id }), 'sd-history-link')));
    if (!ledger.book.active || detail) list.open = true;
    return list;
  }

  function tabs() {
    const values = [['sale', tr('sale')], ['expense', tr('expense')], ['shift', t('Turno', 'Shift')]];
    const controls = values.map(([key, title]) => {
      const control = button('tab-' + key, title, () => go(key));
      control.setAttribute('aria-pressed', String(mode === key || (mode === 'checkout' && key === 'sale')));
      return control;
    });
    return el('div', { class: 'sd-tabs', role: 'group', 'aria-label': t('Acciones del turno', 'Shift actions') }, controls);
  }

  function workspace(shift) {
    if (detail) return [button('return', t('← Volver a la caja', '← Back to till'),
      () => { detail = null; paint('workspace'); }, 'sd-link'), summary(detail), activity(detail, true)];
    if (!shift) return [
      finished && el('section', 'sd-panel sd-form', el('h2', '', t('Último cierre', 'Last close')),
        pair(t('Efectivo esperado', 'Expected cash'), finished.expected),
        finished.counted === null ? hint(t('Sin conteo final.', 'No closing count.')) :
          [pair(t('Efectivo contado', 'Counted cash'), finished.counted),
            pair(t('Diferencia', 'Difference'), finished.difference)],
        button('last-close', t('Ver cierre y CSV', 'View close and CSV'), () => run({ op: 'read', id: finished.id }))),
      openShift()
    ];
    return [tabs(), mode === 'checkout' ? checkout() : mode === 'expense' ? expense() :
      mode === 'shift' ? [summary(shift), closeShift(shift), activity(shift, true)] : itemPicker()];
  }
  function paint(focus) {
    const shift = detail || ledger.book.active;
    const blocked = ledger.pending || ledger.stale;
    const status = el('div', { class: 'sd-status', ...mark('status'), tabindex: '-1' },
      el('p', { class: 'sd-working', role: 'status', ...mark('working') }),
      failure && el('p', { class: 'sd-warning', role: 'alert', ...mark('error') }, failure),
      ledger.pending ? el('div', 'sd-retry',
        el('strong', '', t('No sabemos si se guardó.', 'We couldn’t confirm the update.')),
        hint(t('Comprobaremos el turno y reenviaremos la misma solicitud sin duplicar el movimiento.',
          'We’ll check the shift and resend the same request without recording the entry twice.')),
        button('retry', t('Comprobar y reintentar', 'Check and retry'), () => run({ op: 'retry' }), 'sd-main-btn')) :
      ledger.stale ? el('p', 'sd-warning', t('Actualiza el turno antes de continuar.', 'Refresh the shift before continuing.')) :
      message && el('p', { class: 'sd-success', role: 'status', ...mark('success') }, message));
    const main = el('div', { class: 'sd-workspace', ...mark('workspace'), tabindex: '-1' }, workspace(shift));
    if (blocked) main.querySelectorAll('button,input').forEach(node => { node.disabled = true; });
    root.replaceChildren(
      el('div', 'sd-between sd-nav',
        onBack ? button('back', t('← Mi negocio', '← My business'), back, 'sd-link') : el('span'),
        button('refresh', t('Actualizar', 'Refresh'), () => run({ op: 'read' }), 'sd-link')),
      el('header', 'sd-heading', el('p', 'sd-kicker', t('Registro privado · MXN', 'Private records · MXN')),
        el('h1', '', t('Ventas y gastos', 'Sales & expenses')), el('p', 'sd-name', profile.name)),
      status, el('div', 'sd-layout', overview(shift), main,
        el('div', { class: 'sd-aside', role: 'group', 'aria-label': t('Actividad y resúmenes', 'Activity and summaries') },
          shift && mode !== 'shift' && !detail && activity(shift, false),
          today(), week(), history(), hint(t('Hora de Playa del Carmen. Solo se muestran movimientos confirmados.',
            'Playa del Carmen time. Only confirmed entries are shown.')))));
    if (focus) {
      const target = focus === 'workspace' ? main : status;
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'start' });
    }
  }
  root.hasUnsavedChanges = () => !!(working || ledger.pending || hasInput());
  paint();
  return root;
}

export { salesDesk, salesSession, salesBasket, reconcileSaleMenu, salesWeek, parseCents, shiftCSV, formatMXN };
