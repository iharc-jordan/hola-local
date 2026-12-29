import { localClock, money, QUANTITY_LIMIT, statusOf, tally } from './logic.js';
import { playaDay, specialLabel, validPrice, validSpecialHours } from './special.js';

// Keep just the display fields. This private view has no contact or checkout path.
// Take a copy of both languages so an in-place owner edit cannot rewrite a quote.
const words = value => ({ es: value?.es || '', en: value?.en || '' });
const lineItem = item => ({
  id: item.id, name: words(item.name), detail: words(item.detail), price: item.price, meal: !!item.meal
});
const validItem = item => typeof item?.id === 'string' && item.id &&
  typeof item?.name?.es === 'string' && item.name.es.trim() && validPrice(item.price);

function menuCopy(stand) {
  if (typeof stand?.id !== 'string' || !stand.id || !stand.name || !Array.isArray(stand.items) ||
      stand.items.length > 60 || new Set(stand.items.map(item => item?.id)).size !== stand.items.length) return null;
  return {
    id: stand.id, name: stand.name, kind: stand.kind, art: stand.art,
    tagline: words(stand.tagline), landmark: words(stand.landmark), hours: words(stand.hours),
    payments: Array.isArray(stand.payments) ? [...stand.payments] : [],
    status: stand.status, until: stand.until, updatedAt: stand.updatedAt,
    specialHours: Array.isArray(stand.specialHours) ? stand.specialHours.map(entry => ({ ...entry })) : [],
    unavailable: Array.isArray(stand.unavailable) ? [...stand.unavailable] : [],
    items: stand.items.filter(validItem).map(lineItem)
  };
}

const changedText = (a, b) => (a?.es || '') !== (b?.es || '') || (a?.en || '') !== (b?.en || '');
const sold = (status, id) => status.state === 'sold_out' || status.unavailable.includes(id);

// Compare against the customer's last accepted unit prices, never against the
// previous poll. No polling, storage, navigation or delivery actions live here.
export function trialQuote(stand, selection, expiresAt, now = Date.now()) {
  if (!(Date.parse(expiresAt) > now) || !stand || !Array.isArray(stand.items)) return null;
  const status = statusOf(stand, { offline: false, demo: false }, now);
  const menu = new Map(stand.items.filter(validItem).map(item => [item.id, item]));
  const quantities = new Map();
  const changes = [];
  for (const [id, { item: before, amount }] of selection) {
    if (!Number.isInteger(amount) || amount < 1 || amount > QUANTITY_LIMIT || before?.id !== id) continue;
    const after = menu.get(id);
    const reason = !after ? 'removed' : sold(status, id) ? 'sold' :
      changedText(before.name, after.name) || changedText(before.detail, after.detail) ||
      !!before.meal !== !!after.meal ? 'item' : before.price !== after.price ? 'price' : null;
    if (reason) changes.push({ id, amount, before, after, reason });
    if (after && reason !== 'sold') quantities.set(id, amount);
  }
  // A rain closure pauses the handoff while preserving the estimate. Explicitly
  // sold-out or removed lines are excluded even before the customer accepts.
  const estimate = tally(stand, { paused: false, unavailable: [] }, quantities);
  return { ...estimate, status, changes, canShow: !status.paused && !changes.length && estimate.count > 0 };
}

export function acceptTrialQuote(quote) {
  const next = new Map();
  for (const { item, amount } of quote?.lines || []) next.set(item.id, { item: lineItem(item), amount });
  return next;
}

function el(tag, cls, ...children) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false && child !== '') node.append(child);
  }
  return node;
}
function mark(node, key) {
  node.dataset.trial = key;
  return node;
}
const paragraph = (cls, text) => el('p', cls, text);
const amountLabel = amount => money(amount) + ' MXN';
const alertNode = (cls, text) => {
  const node = paragraph(cls, text);
  node.setAttribute('role', 'status');
  return node;
};

export function trialMenu({ stand, lang, expiresAt }) {
  const page = mark(el('section', 'tm-page'), 'menu');
  const id = stand?.id;
  const deadline = Date.parse(expiresAt);
  let locale = lang === 'en' ? 'en' : 'es';
  let current, quote, timer, lastModel, changes, summary;
  let active = true;
  let card = false;
  let takeaway = false;
  let selection = new Map();
  const rows = new Map();
  const t = (es, en) => locale === 'en' ? en : es;
  const local = words => words?.[locale] || words?.es || words?.en || '';
  const lock = () => el('p', 'tm-private',
    t('Prueba privada · No es un pedido real', 'Private test · not a real order'),
    active && el('span', '', t('La prueba termina a las ', 'Test ends at ') + localClock(deadline) +
      t(' (hora de Playa)', ' (Playa time)')));
  const stopped = () => !(deadline > Date.now());

  function end(gone = false) {
    if (!active) return;
    active = false;
    window.clearTimeout(timer);
    selection.clear();
    rows.clear();
    current = quote = changes = summary = lastModel = null;
    const text = gone ? t('Este menú ya no está disponible.', 'This menu is no longer available.') :
      t('Terminó la prueba privada.', 'This private test has ended.');
    page.replaceChildren(lock(), mark(el('h1', 'tm-title', text), 'ended'));
  }

  function action(key, cls, label, run) {
    const control = mark(el('button', 'tm-btn ' + cls, label), key);
    control.type = 'button';
    control.addEventListener('click', () => {
      if (!active || !control.isConnected || !page.contains(control) || control.disabled) return;
      // Recheck the clock on every tap. A backgrounded tab may have missed its timeout.
      refresh();
      if (active && page.contains(control) && !control.disabled) run();
    });
    return control;
  }

  function focus(node) {
    node.tabIndex = -1;
    node.focus({ preventScroll: true });
    node.scrollIntoView?.({ block: ['card', 'changes'].includes(node.dataset.trial) ? 'start' : 'nearest' });
  }

  function statusPanel(now) {
    const state = quote.status;
    const names = {
      open: t('Abierto', 'Open'), unknown: t('Sin confirmar', 'Unconfirmed'),
      rain: t('Pausa por lluvia', 'Rain pause'), sold_out: t('Agotado', 'Sold out'),
      closed: state.scheduled ? t('Cerrado por horario', 'Closed per schedule') : t('Cerrado', 'Closed')
    };
    const nextDay = state.until && playaDay(state.until) > playaDay(now);
    const stamp = state.until ? [
      t('Hasta ', 'Until ') + localClock(state.until) + (nextDay ? t(' de mañana', ' tomorrow') : ''),
      t('Aviso de las ', 'Updated ') + localClock(state.checked)
    ].join(' · ') : state.scheduled ? t('Horario especial de hoy', 'Today’s special hours') :
      t('Sin aviso vigente. Confirma antes de ir.', 'No current update. Check before going.');
    const panel = mark(el('div', 'tm-status ' + (state.open ? 'tm-open' : state.paused ? 'tm-paused' : 'tm-unknown'),
      el('strong', '', names[state.state]), el('span', '', stamp)), 'status');
    panel.setAttribute('role', 'status');
    return panel;
  }

  function business(now) {
    const today = playaDay(now);
    const paymentNames = {
      cash: t('Efectivo', 'Cash'), card: t('Tarjeta', 'Card'), transfer: t('Transferencia', 'Transfer')
    };
    const payments = current.payments.filter(key => Object.hasOwn(paymentNames, key)).map(key => paymentNames[key]);
    const special = validSpecialHours(current.specialHours, now);
    const art = ['tacos', 'corn', 'ice', 'wash'].includes(current.art) ? current.art : 'stand';
    const picture = el('img', 'tm-art');
    picture.alt = '';
    picture.src = './art/' + art + '.png';
    const facts = el('dl', 'tm-facts');
    function fact(label, value, cls) {
      if (value) facts.append(el('div', cls, el('dt', '', label), el('dd', '', value)));
    }
    fact(t('Referencia', 'Look for'), local(current.landmark));
    for (const entry of special) {
      const day = entry.day === today ? t('Hoy', 'Today') :
        entry.day < today ? t('Desde ayer', 'From yesterday') : t('Mañana', 'Tomorrow');
      fact(day, specialLabel(entry, locale), 'tm-special');
    }
    fact(t('Horario habitual', 'Regular hours'), local(current.hours));
    fact(t('Pago', 'Payment'), payments.join(' · '));
    const title = el('h1', 'tm-title', current.name);
    title.translate = false;
    const tagline = local(current.tagline);
    return el('header', 'tm-business',
      el('div', 'tm-cover', picture, el('div', 'tm-name', title, tagline && paragraph('', tagline))),
      el('div', 'tm-business-body', statusPanel(now), facts, paragraph('tm-hint',
        t('Hora de Playa del Carmen', 'Playa del Carmen time'))));
  }

  function stepper(item, label) {
    const amount = mark(el('strong', 'tm-quantity'), 'quantity');
    const move = delta => {
      const row = selection.get(item.id);
      const n = (row?.amount || 0) + delta;
      if (n < 0 || n > QUANTITY_LIMIT || (delta > 0 && (quote.status.paused || sold(quote.status, item.id)))) return;
      if (n === 0) selection.delete(item.id);
      else selection.set(item.id, { item: row?.item || lineItem(item), amount: n });
      const focused = document.activeElement;
      updateBasket();
      if (active && focused?.disabled) (n ? minus : plus).focus({ preventScroll: true });
    };
    const minus = action('minus', 'tm-minus', '−', () => move(-1));
    const plus = action('plus', 'tm-plus', '+', () => move(1));
    minus.setAttribute('aria-label', t('Quitar uno de ', 'Remove one ') + label);
    plus.setAttribute('aria-label', t('Agregar uno de ', 'Add one ') + label);
    const box = el('div', 'tm-stepper', minus, amount, plus);
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    return { box, amount, minus, plus };
  }

  function itemRow(item) {
    const label = local(item.name);
    const unavailable = sold(quote.status, item.id);
    const detail = local(item.detail);
    const price = el('strong', 'tm-price', money(item.price));
    const marker = unavailable ? el('span', 'tm-label tm-unavailable', t('Agotado', 'Sold out')) :
      item.meal ? el('span', 'tm-label', t('Comida para 1', 'Meal for one')) : null;
    const controls = stepper(item, label);
    const row = el('li', 'tm-item',
      el('div', 'tm-food', el('h3', '', label), detail && paragraph('tm-hint', detail), marker),
      el('div', 'tm-choice', price, controls.box));
    row.dataset.trialItem = item.id;
    rows.set(item.id, { row, unavailable, ...controls });
    return row;
  }

  function changeLine({ amount, before, after, reason }) {
    const name = item => amount + ' × ' + local(item.name);
    if (reason === 'sold' || reason === 'removed') return el('li', '',
      el('strong', '', name(before)), paragraph('', reason === 'sold' ?
        t('Agotado. Se quitará del pedido.', 'Sold out. Will be removed.') :
        t('Ya no está en el menú. Se quitará del pedido.', 'Off the menu. Will be removed.')));
    if (reason === 'price') return el('li', '', el('strong', '', name(before)),
      paragraph('', money(before.price) + ' → ' + money(after.price) + t(' por unidad', ' each')));
    // If only the other translation changed, show it too. The customer's
    // English screen and the Spanish ticket must describe the same choice.
    const other = locale === 'en' ? 'es' : 'en';
    const describe = (item, key) => {
      const primary = local(item[key]);
      const alternate = item[key][other];
      return before[key][other] !== after[key][other] && alternate && alternate !== primary ?
        [primary, alternate].filter(Boolean).join(' / ') : primary;
    };
    const description = item => [amount + ' × ' + describe(item, 'name'), money(item.price),
      describe(item, 'detail'), item.meal && t('Comida para 1', 'Meal for one')].filter(Boolean).join(' · ');
    return el('li', '', el('strong', '', t('Cambió el artículo', 'Item changed')),
      paragraph('', t('Antes · ', 'Before · ') + description(before)),
      paragraph('', t('Ahora · ', 'Now · ') + description(after)));
  }

  function showChanges() {
    const review = mark(el('section', 'tm-change',
      el('h2', '', t('Cambió tu selección', 'Your selection changed')),
      paragraph('', t('Revisa los cambios. El total ya refleja los precios y las cantidades disponibles.',
        'Review the changes. Your total already reflects new prices and available quantities.')),
      el('ul', '', quote.changes.map(changeLine)),
      action('accept', 'tm-solid', t('Aceptar cambios', 'Accept changes'), () => {
        selection = acceptTrialQuote(quote);
        updateBasket();
        if (active) focus(selection.size ? summary.box : page.querySelector('.tm-panel h2'));
      })), 'changes');
    review.setAttribute('aria-live', 'polite');
    return review;
  }

  function basketBar() {
    const count = mark(el('span', ''), 'count');
    const total = mark(el('strong', 'tm-total'), 'total');
    const text = el('div', 'tm-estimate', count, total);
    text.setAttribute('role', 'status');
    text.setAttribute('aria-atomic', 'true');
    const clear = action('clear', 'tm-text', t('Vaciar', 'Clear'), () => {
      selection.clear();
      takeaway = false;
      updateBasket();
      if (active) focus(page.querySelector('.tm-panel h2'));
    });
    const review = action('review', 'tm-solid', '', () => {
      if (quote.changes.length) return focus(changes.firstElementChild);
      if (!quote.canShow) return;
      card = true;
      drawCard();
    });
    const box = el('div', 'tm-summary', text, clear, review);
    return { box, count, total, clear, review };
  }

  function updateBasket() {
    if (!selection.size) takeaway = false;
    quote = trialQuote(current, selection, expiresAt);
    if (!quote) return end();
    const { count, total, status, canShow } = quote;
    for (const [id, controls] of rows) {
      const n = selection.get(id)?.amount || 0;
      controls.row.classList.toggle('tm-selected', !!n && !controls.unavailable);
      controls.amount.textContent = String(controls.unavailable ? 0 : n);
      controls.minus.disabled = !n || controls.unavailable;
      controls.plus.disabled = controls.unavailable || status.paused || n >= QUANTITY_LIMIT;
    }
    const pending = quote.changes.length > 0;
    changes.replaceChildren(...(pending ? [showChanges()] : []));
    summary.box.classList.toggle('tm-ready', !!selection.size);
    summary.count.textContent = count + (count === 1 ? t(' artículo', ' item') : t(' artículos', ' items'));
    summary.total.textContent = amountLabel(total);
    summary.clear.disabled = !selection.size;
    summary.review.disabled = !pending && !canShow;
    summary.review.textContent = pending ? t('Revisar cambios', 'Review changes') :
      status.paused ? t('En pausa', 'Paused') : t('Mostrar en español', 'Show in Spanish');
  }

  function drawMenu(now, interrupted = false) {
    const focused = page.contains(document.activeElement) ? document.activeElement : null;
    const focusedItem = focused?.closest('[data-trial-item]')?.dataset.trialItem;
    card = false;
    rows.clear();
    const laundry = current.kind === 'laundry';
    const heading = laundry ? t('Servicios', 'Services') : t('Menú', 'Menu');
    const instructions = quote.status.paused ?
      t('Por ahora solo puedes consultar los precios.', 'Ordering is paused. You can still view prices.') :
      t('Usa + para elegir cantidades. Todos los precios están en pesos mexicanos.',
        'Use + to choose quantities. All prices are in Mexican pesos.');
    const menu = el('section', 'tm-panel', el('h2', '', heading), paragraph('tm-hint', instructions));
    changes = el('div', 'tm-changes');
    menu.append(changes);
    if (current.items.length) menu.append(el('ul', 'tm-items', current.items.map(itemRow)));
    else menu.append(paragraph('tm-empty', t('Aún no hay precios publicados.', 'No prices listed yet.')));
    summary = basketBar();
    const message = interrupted && !quote.changes.length && alertNode('tm-note',
      t('Cambió el menú o el aviso del negocio. Revisa tu selección.', 'The menu or status changed. Check your selection.'));
    const order = el('div', 'tm-layout', business(now), menu);
    page.replaceChildren(lock(), ...(message ? [message] : []), order, summary.box);
    updateBasket();
    if (!active) return;
    if (interrupted) focus(changes.firstElementChild || message);
    else if (focused?.dataset.trial) {
      const key = focused.dataset.trial;
      const target = focusedItem ? rows.get(focusedItem)?.[key] : page.querySelector('[data-trial="' + key + '"]');
      if (target && !target.disabled) target.focus({ preventScroll: true });
    }
  }

  function drawCard() {
    if (stopped()) return end();
    const service = current.kind === 'laundry';
    const prompt = () => service ? 'Hola, ¿me confirma estos servicios?' :
      takeaway ? 'Hola, para llevar, por favor.' : 'Hola, ¿me da lo siguiente, por favor?';
    const request = paragraph('tm-request', prompt());
    const ticket = mark(el('section', 'tm-ticket',
      paragraph('tm-stamp', 'Prueba privada · No es un pedido real'),
      el('h1', 'tm-title', current.name), request,
      el('ul', 'tm-lines', quote.lines.map(({ item, amount, subtotal }) =>
        el('li', '', el('span', '', amount + ' × ' + item.name.es), el('strong', '', money(subtotal))))),
      el('p', 'tm-bill', el('span', '', 'Total estimado'), el('strong', '', amountLabel(quote.total))),
      paragraph('tm-confirm', '¿Me confirma disponibilidad y precio? ¡Gracias!')), 'card');
    ticket.lang = 'es-MX';
    ticket.translate = false;
    const back = action('back', 'tm-solid', t('Cambiar cantidades', 'Edit quantities'), () => {
      drawMenu(Date.now());
      if (active) focus(summary.box);
    });
    const check = mark(el('input', ''), 'takeaway');
    check.type = 'checkbox';
    check.checked = takeaway;
    check.autocomplete = 'off';
    check.addEventListener('change', () => {
      if (!active || !check.isConnected) return;
      refresh();
      if (!active || !page.contains(check)) return;
      takeaway = check.checked;
      request.textContent = prompt();
    });
    const controls = el('div', 'tm-card-controls',
      !service && el('label', 'tm-toggle', check, t('Para llevar', 'To go')), back);
    const wrapper = el('div', 'tm-card-view', ticket, controls, paragraph('tm-hint',
      t('Solo es una prueba. No se envía ni se guarda tu pedido.',
        'Practice only. Your order stays on this screen and isn’t saved.')));
    rows.clear();
    changes = summary = null;
    page.replaceChildren(...(locale === 'en' ? [lock()] : []), wrapper);
    focus(ticket);
  }

  function schedule(now) {
    window.clearTimeout(timer);
    // The next minute covers Playa midnight and overnight schedule transitions.
    const next = Math.min(deadline, quote.status.until || Infinity, now + 60000 - now % 60000);
    timer = window.setTimeout(() => {
      if (!page.isConnected) return end();
      refresh();
    }, Math.max(1, next - now));
  }

  function refresh(nextStand, nextLanguage) {
    if (!active) return;
    const now = Date.now();
    if (!(deadline > now)) return end();
    if (arguments.length) {
      const next = menuCopy(nextStand);
      if (!next || next.id !== id) return end(true);
      current = next;
    }
    const oldLanguage = locale;
    locale = (nextLanguage ?? locale) === 'en' ? 'en' : 'es';
    page.lang = locale === 'en' ? 'en' : 'es-MX';
    quote = trialQuote(current, selection, expiresAt, now);
    const model = JSON.stringify([current, quote.status, playaDay(now), validSpecialHours(current.specialHours, now)]);
    const changed = model !== lastModel;
    lastModel = model;
    if (changed) drawMenu(now, card);
    else if (locale !== oldLanguage) {
      if (card && quote.canShow) drawCard();
      else drawMenu(now);
    }
    if (active) schedule(now);
  }

  page.update = (nextStand, nextLanguage = locale) => refresh(nextStand, nextLanguage);
  page.dispose = () => end();
  page.update(stand, lang);
  return page;
}
