import { DURATIONS, STATES, ZONE, localClock, localDate, money, statusOf } from './logic.js';
import { playaDay, priceInput, specialLabel, validSchedule, validSpecialHours } from './special.js';

// A posted closure from the schedule is distinct from a time-limited owner update.
export function standSummary(stand, expiresAt, now = Date.now()) {
  const current = statusOf(stand, { offline: false, demo: false }, now);
  const live = Number.isFinite(current.until);
  const expires = Date.parse(expiresAt);
  const minutes = live ? Math.round((current.until - current.checked) / 60_000) : null;
  const out = current.state === 'sold_out' ? stand.items.map(item => item.id) :
    stand.items.filter(item => current.unavailable.includes(item.id)).map(item => item.id);
  return {
    current, live, out, expires,
    renewSoon: expires - now <= 3 * 86400_000,
    expired: expires <= now,
    minutes: DURATIONS.includes(minutes) ? minutes : 120,
    day: playaDay(now), hours: validSpecialHours(stand.specialHours, now)
  };
}

// Only active, listed items can be sent as individually sold out. A fully empty
// menu has a separate public state, and a pause never carries item flags.
export function statusRequest(stand, status, minutes, unavailable) {
  if (!STATES.includes(status) || !DURATIONS.includes(minutes)) return null;
  const out = new Set(unavailable);
  const items = stand.items.filter(item => out.has(item.id)).map(item => item.id);
  const allGone = status === 'open' && items.length && items.length === stand.items.length;
  return { status: allGone ? 'sold_out' : status, minutes,
    unavailable: status === 'open' && !allGone ? items : [] };
}

function node(tag, attrs, ...children) {
  const element = document.createElement(tag);
  if (typeof attrs === 'string') element.className = attrs;
  else for (const [key, value] of Object.entries(attrs || {})) {
    if (value !== undefined && value !== null) element.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== false && child !== null && child !== undefined) element.append(child);
  }
  return element;
}

const paths = {
  open: 'M4 11v9h16v-9M3 11l2-7h14l2 7M3 11a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M10 20v-5h4v5',
  sold_out: 'M4 6h16v12H4zM8 9.5l8 5m0-5-8 5',
  rain: 'M6 14a4 4 0 0 1 0-8 6.3 6.3 0 0 1 12 1 3.5 3.5 0 0 1 0 7M8 13l-2 5m7-5-3 8m8-8-2 5',
  closed: 'M20.5 14.5A9 9 0 0 1 9.5 3.6 9 9 0 1 0 20.5 14.5Z',
  eye: 'M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m-7 4h3m4 0h.01',
  refresh: 'M20 9A8.5 8.5 0 1 0 20 16M20 3v6h-6',
  edit: 'M4 16l12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
  check: 'M4 12l5 5L20 6',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 8 0 0 1 16 0',
  close: 'M5 5l14 14M5 19 19 5',
  arrow: 'M4 12h16M14 6l6 6-6 6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
  tray: 'M2 17h20M4 14a8 8 0 0 1 16 0M12 6V3M4 20h16',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5m8-5v5M8 14h2m4 0h2m-8 3h2',
  sales: 'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM8 7h8M8 11h3m4 0h1M8 15h3m4 0h1',
  bag: 'M5 7h14l1 14H4zM9 10V6a3 3 0 1 1 6 0v4M9 15h6'
};
function svg(tag, attrs, ...children) {
  const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) shape.setAttribute(name, value);
  shape.append(...children);
  return shape;
}
const icon = (name, size = 19) => svg('svg', {
  viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
  'stroke-width': 1.85, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
}, svg('path', { d: paths[name] }));

// A small two-ink market stall, drawn locally so the owner page needs no remote assets.
function stall() {
  const path = (d, fill = 'none', stroke = 'currentColor', width = 2.5) =>
    svg('path', { d, fill, stroke, 'stroke-width': width });
  const gold = '#ffd052', paper = '#fcf8f0';
  return svg('svg', { class: 'od-stall', viewBox: '0 0 106 90', width: 106, height: 90,
    'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
    path('M9 81h88M17 81V34m72 47V34M16 58h74v6H16z', 'none', paper),
    path('M22 65h62v14H22z', gold, gold), path('M28 65v14m10-14v14m10-14v14m10-14v14m10-14v14m10-14v14'),
    path('M6 30l11-19h71l12 19v3a8 8 0 0 1-16 0 8 8 0 0 1-16 0 8 8 0 0 1-16 0 8 8 0 0 1-16 0 8 8 0 0 1-16 0Q6 46 6 30Z', paper, paper),
    path('M20 31l10-20h12l-6 20v2a8 8 0 0 1-16 0ZM52 31V11h12l4 20v2a8 8 0 0 1-16 0ZM84 31l-8-20h12l12 20v2a8 8 0 0 1-16 0Z', gold, gold),
    path('M30 56a11 8 0 0 1 22 0M41 47v-3M64 56v-9h10v9M10 49l-5-2m91 5 6-4', 'none', gold));
}

function action(label, symbol, handler, attributes, cls = 'od-light') {
  const control = node('button', { class: 'od-btn ' + cls, type: 'button', ...attributes },
    symbol && icon(symbol), node('span', '', label));
  control.addEventListener('click', handler);
  return control;
}

const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const marker = name => ({ 'data-od': name });
const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
const pressed = (button, value) => button.setAttribute('aria-pressed', String(value));
const paragraph = content => node('p', 'od-sub', content);
const alertBox = () => node('div', { class: 'od-error', role: 'alert' });
const inputOptions = { autocomplete: 'off', spellcheck: 'false' };
const fullDay = (day, lang) => localDate(day + 'T12:00:00Z', lang);

export function ownerDesk({ stand, lang, expiresAt, onStatus, onPrice, onHours,
  onEdit, onShare, onRenew, onAccount, onView, onRefresh, onSales, onChannels, practice = false }) {
  const en = lang === 'en';
  const t = (es, english) => en ? english : es;
  const local = value => value?.[lang] || value?.es || value?.en || '';
  const service = stand.kind === 'laundry';
  const full = {
    open: t('Abierto', 'Open'), sold_out: service ? t('Sin cupo', 'Fully booked') : t('Todo agotado', 'Sold out'),
    rain: t('Pausa por lluvia', 'Rain break'), closed: t('Cerrado', 'Closed')
  };
  const brief = { ...full, rain: t('Por lluvia', 'Rain break'),
    sold_out: service ? t('Sin cupo', 'Booked') : t('Agotado', 'Sold out') };
  const soldLabel = service ? t('Sin cupo', 'Booked') : t('Agotado', 'Sold out');
  const countOut = n => service ? n + t(' sin cupo', ' booked') :
    n + t(n === 1 ? ' agotado' : ' agotados', ' sold out');
  const duration = n => n < 60 ? n + ' min' : n / 60 + ' h';
  const clock = (time, now) => localClock(time) +
    (playaDay(time) > playaDay(now) ? t(' mañana', ' tomorrow') : '');
  const dateFormat = new Intl.DateTimeFormat(t('es-MX', 'en-US'), {
    timeZone: ZONE, weekday: 'short', day: 'numeric', month: 'short'
  });
  const root = node('div', { class: 'od-desk', lang: t('es-MX', 'en') });
  const sheet = node('dialog', 'od-sheet');
  let busy = false;
  let timer;
  let summary = standSummary(stand, expiresAt);
  let draft = cleanDraft();
  let pageSize = 10;
  let onlyOut = false;
  let modalCheck;
  let rows = [];

  function cleanDraft() {
    return { status: summary.live ? summary.current.state : null, minutes: summary.minutes,
      out: new Set(summary.out), dirty: false, stockChanged: false };
  }
  const request = () => statusRequest(stand, draft.status, draft.minutes, draft.out);
  const publishLabel = practice ? t('Guardar aviso', 'Save update') : t('Publicar aviso', 'Publish update');
  const refreshLabel = t('Actualizar', 'Refresh');
  const live = node('div', { class: 'od-live', ...marker('live'), role: 'region',
    'aria-label': t('Lo que ven tus clientes', 'What customers see') });
  const liveText = node('div', 'od-live-copy');
  const today = node('p', 'od-eyebrow');
  const name = node('h1', 'od-name', stand.name);
  const pageError = alertBox();
  const statusError = alertBox();
  const stockError = alertBox();
  const success = node('p', { class: 'od-success', role: 'status', ...marker('success') });
  const notice = node('div', 'od-notice');
  const info = node('p', 'od-plan');
  const badge = node('span', 'od-badge');
  const hours = node('div', 'od-schedule');
  const renewal = node('div', 'od-review');
  const body = node('div', 'od-main');
  const page = node('div', 'od-page');
  const todayStock = node('span', 'od-count');
  const stockHint = node('p', 'od-sub');
  const pendingCount = node('strong', 'od-pending-text');
  const list = node('ul', 'od-list');
  const results = node('p', { class: 'od-results', role: 'status' });
  const stockFind = node('input', { type: 'search', ...inputOptions, ...marker('search'),
    placeholder: t('Buscar por nombre', 'Search by name'), 'aria-label': t('Buscar en la lista', 'Search the list') });
  const searchWrap = node('label', 'od-search', icon('search'), stockFind);
  const modalTitle = t('Horario especial', 'Special hours');
  const changePrice = t('Cambiar precio', 'Change price');

  function clearError(box) {
    box.replaceChildren();
    box.removeAttribute('data-od');
  }
  function clearAlerts() {
    [pageError, statusError, stockError].forEach(clearError);
    success.remove();
  }
  function report(box, error, actionKind) {
    let message = t('No pudimos confirmar el cambio. Actualiza la ficha antes de intentarlo de nuevo.',
      'We couldn’t confirm the change. Refresh your listing before trying again.');
    if (error?.status === 409) message = actionKind === 'price'
      ? t('El precio cambió. Actualiza la ficha y revisa el nuevo precio antes de editar.',
        'The price changed elsewhere. Refresh the listing and check the new price before editing.')
      : t('La ficha cambió en otro lugar. Actualízala antes de publicar.',
        'The listing changed elsewhere. Refresh it before publishing.');
    if ([401, 403].includes(error?.status)) message = t('Vuelve a entrar para comprobar tu acceso.',
      'Sign in again to check your access.');
    if (error?.status === 429) message = t('Espera un momento y vuelve a intentarlo.',
      'Please wait a moment and try again.');
    box.setAttribute('data-od', 'error');
    box.replaceChildren(node('p', '', message),
      action(refreshLabel, 'refresh', () => { if (sheet.open) sheet.close(); visit(onRefresh); },
        marker('error-refresh'), 'od-link'));
  }
  async function visit(fn) {
    if (busy) return;
    clearAlerts();
    try { await fn(); }
    catch {
      pageError.setAttribute('data-od', 'error');
      pageError.textContent = t('No pudimos abrir esta sección. Revisa tu conexión.',
        'Couldn’t open that section. Check your connection.');
      pageError.scrollIntoView({ block: 'nearest' });
    }
  }

  const refresh = action(refreshLabel, 'refresh', () => visit(onRefresh),
    { ...marker('refresh'), title: refreshLabel, 'aria-label': refreshLabel }, 'od-refresh');
  const view = action(t('Ver ficha', 'View listing'), 'eye', () => visit(onView),
    { ...marker('view'), 'aria-label': t('Ver ficha pública', 'View public listing') });
  const share = action(t('Compartir QR', 'Share QR'), 'qr', () => visit(onShare),
    { ...marker('share'), 'aria-label': t('Compartir QR', 'Share QR') }, 'od-solid');
  if (practice) {
    view.hidden = true;
    share.classList.add('od-test-qr');
    share.setAttribute('aria-label', t('Probar vista del cliente', 'Try the customer view'));
    share.title = share.getAttribute('aria-label');
    const text = share.querySelector('span');
    if (text) text.textContent = t('QR de prueba','Test QR');
  }
  const header = node('header', 'od-top', node('div', 'od-title', today, name),
    node('div', 'od-shortcuts', view, share));
  const tools = node('div', 'od-business-tools');
  if (typeof onSales === 'function') {
    const sales = action(t('Ventas y gastos', 'Sales & expenses'), 'sales', () => visit(onSales),
      marker('sales'), 'od-sales');
    sales.append(icon('arrow', 17));
    tools.append(sales);
  }
  if (typeof onChannels === 'function') {
    tools.append(action(t('Pedidos', 'Order links'), 'bag', () => visit(onChannels),
      marker('channels'), 'od-channels'));
  }
  if (tools.childElementCount) header.append(tools);
  const modeButtons = STATES.map(status => action(brief[status], status, () => choose(status),
    { 'data-od-status': status, 'aria-label': full[status] }, 'od-mode'));
  const durationButtons = DURATIONS.map(minutes => action(duration(minutes), null, () => {
    if (busy) return;
    draft.minutes = minutes;
    markDraft();
  }, { 'data-od-minutes': minutes }, 'od-duration'));
  const publish = action(publishLabel, 'check', () => publishStatus(false), marker('publish'), 'od-publish');
  const stockPublish = action(publishLabel, 'check', () => publishStatus(true),
    marker('stock-publish'), 'od-publish');
  const undo = action(t('Deshacer', 'Reset'), null, () => {
    if (busy) return;
    clearAlerts();
    draft = cleanDraft();
    updateShift();
  }, marker('reset'), 'od-link');
  const stockLink = action(service ? t('Ver servicios', 'View services') : t('Ver existencias', 'View stock'), 'arrow', () => {
    inventory.focus({ preventScroll: true });
    inventory.scrollIntoView({ block: 'start' });
  }, marker('inventory-link'), 'od-link');
  live.append(liveText, stall(), refresh);
  const shift = node('section', 'od-card od-shift', live, node('div', 'od-controls',
    node('div', 'od-line', node('h2', '', t('Nuevo aviso', 'New update')), badge, undo),
    node('div', { class: 'od-modes', role: 'group', 'aria-label': t('Estado', 'Status') }, modeButtons),
    node('div', 'od-line', node('strong', 'od-small', t('Mostrar durante', 'Show for')), stockLink),
    node('div', { class: 'od-durations', role: 'group', 'aria-label': t('Duración', 'Duration') }, durationButtons),
    info, publish, statusError, notice));
  const hoursButton = action(t('Cambiar', 'Change'), 'edit', () => openHours(), {
    ...marker('hours'), 'aria-label': t('Cambiar horario especial', 'Change special hours') }, 'od-link');
  const renewButton = action(t('Revisar y renovar', 'Review and renew'), 'refresh', () => visit(onRenew), marker('renew'));
  const account = action(t('Cuenta y acceso', 'Account and access'), 'profile', () => visit(onAccount),
    marker('account'), 'od-link');
  const hoursNotice = node('div', 'od-notice');
  const support = node('aside', { class: 'od-support', 'aria-label': t('Horario y ficha', 'Hours and listing') },
    node('section', 'od-card od-details',
      node('div', 'od-line', node('h2', '', t('Horario', 'Hours')), hoursButton),
      hours, hoursNotice),
    node('section', 'od-card od-details', renewal,
      node('div', 'od-details-actions', renewButton, account)));

  const stockFilter = action(service ? t('Solo sin cupo', 'Booked only') : t('Solo agotados', 'Sold out only'), null, () => {
    onlyOut = !onlyOut;
    pageSize = 10;
    displayRows();
  }, marker('filter'), 'od-light');
  const edit = action(service ? t('Editar lista', 'Edit list') : t('Editar menú', 'Edit menu'),
    'edit', () => visit(onEdit), marker('edit'), 'od-link');
  const openForStock = action(t('Elegir abierto', 'Select open'), 'open', () => choose('open'),
    marker('stock-open'), 'od-light');
  const showMore = action(t('Mostrar más', 'Show more'), null, () => {
    const firstNew = pageSize;
    pageSize += 10;
    displayRows();
    rows.filter(row => !row.entry.hidden)[firstNew]?.cost.focus();
  }, marker('more'));
  const stockBar = node('div', 'od-stock-save', node('div', 'od-stock-line', pendingCount, stockPublish), stockError);
  const inventory = node('section', { class: 'od-card od-inventory', tabindex: '-1' },
    node('div', 'od-inventory-top', node('div', 'od-line',
      node('h2', '', service ? t('Servicios', 'Services') : t('Mi menú', 'My menu'), todayStock), edit),
    stockHint, openForStock, node('div', 'od-tools', searchWrap, stockFilter)),
    results, list, showMore, stockBar);
  stockFind.addEventListener('input', () => { pageSize = 10; displayRows(); });
  body.append(shift, support, inventory);
  page.append(header, pageError, body);
  root.append(page, sheet);

  function markDraft(stock = false) {
    clearAlerts();
    draft.dirty = true;
    if (stock) draft.stockChanged = true;
    updateShift();
  }

  function choose(status) {
    if (busy) return;
    draft.status = status;
    if (status === 'sold_out') draft.out = new Set(stand.items.map(item => item.id));
    if (status === 'open' && draft.out.size === stand.items.length) draft.out.clear();
    markDraft();
  }

  function updateLive(now) {
    const { current, live: confirmed, out, expired } = summary;
    today.classList.toggle('od-reminder', summary.renewSoon);
    text(today, summary.renewSoon ? (expired ? t('Revisión pendiente', 'Review needed') :
      t('Revisa antes del ', 'Review by ') + localDate(expiresAt, lang)) :
      'Playa del Carmen · ' + dateFormat.format(now));
    const state = expired ? 'unknown' : current.state;
    const shown = !expired && confirmed;
    const banner = shown ? (practice ? t('En la prueba', 'Test status') : t('Estado en vivo', 'Live status')) : t('En tu ficha', 'On your listing');
    const heading = expired ? t('Revisión pendiente', 'Review needed') :
      current.scheduled ? t('Cerrado por horario', 'Closed per schedule') :
      shown ? full[state] : t('Sin aviso en vivo', 'No live update');
    const detail = shown
      ? t('Hasta las ', 'Until ') + clock(current.until, now) +
        (state === 'open' && out.length ? ' · ' + countOut(out.length) : '') +
        ' · ' + t('Publicado ', 'Posted ') + localClock(current.checked)
      : expired ? t('Revisa la ficha para volver a aparecer.', 'Review your listing to appear again.') :
        current.scheduled ? t('Sin aviso en vivo. Rige el horario especial.', 'Special hours apply. No live update.') :
          t('Se usa tu horario habitual.', 'Regular hours apply.');
    live.dataset.state = shown ? state : 'unknown';
    liveText.replaceChildren(node('p', 'od-live-label', banner),
      node('strong', 'od-live-heading', heading), node('p', 'od-live-detail', detail));
  }

  function updateInfo() {
    const { day, hours: special, renewSoon, expired } = summary;
    const regular = local(stand.hours) || t('Consulta con el negocio', 'Check with the business');
    const known = Number.isFinite(summary.expires);
    const closesSoon = renewSoon && known;
    const label = specialDay => specialDay < day ? t('Desde ayer', 'Since yesterday') :
      specialDay === day ? t('Hoy', 'Today') : t('Mañana', 'Tomorrow');
    hours.replaceChildren(node('p', 'od-regular', regular),
      ...special.map(item => node('div', 'od-special',
        node('strong', '', label(item.day)), node('span', '', specialLabel(item, lang)))),
      !special.length ? paragraph(t('Sin cambios para hoy ni mañana.', 'No changes for today or tomorrow.')) :
        paragraph(t('Un aviso en vivo tiene prioridad.', 'Live updates take priority.')));
    renewal.classList.toggle('od-due', closesSoon);
    renewal.replaceChildren(node('h2', '', expired ? t('Renueva tu ficha', 'Renew your listing') :
      t('Tu ficha', 'Your listing')), paragraph(known ?
      (expired ? t('La revisión venció el ', 'Review expired on ') : t('Revisa antes del ', 'Review by ')) +
        localDate(expiresAt, lang) + ' · ' + localClock(summary.expires) + t(' en Playa', ' in Playa') :
      t('Confirma que tus datos están al día.', 'Confirm that your details are current.')));
    renewButton.classList.toggle('od-urgent', closesSoon);
    renewButton.classList.toggle('od-light', !closesSoon);
    hoursButton.disabled = expired;
  }

  function updateShift(now = Date.now()) {
    const payload = request();
    const publishing = busy && !sheet.open;
    modeButtons.forEach(button => pressed(button, button.dataset.odStatus === payload?.status));
    durationButtons.forEach(button => pressed(button, Number(button.dataset.odMinutes) === draft.minutes));
    badge.hidden = !draft.dirty;
    text(badge, t('Sin guardar', 'Unsaved'));
    undo.hidden = !draft.dirty;
    stockLink.hidden = !stand.items.length;
    const until = clock(now + draft.minutes * 60000, now);
    const plan = payload ? full[payload.status] + t(' hasta las ', ' until ') + until +
      (payload.unavailable.length ? ' · ' + countOut(payload.unavailable.length) : '') :
      t('Elige un estado para continuar.', 'Select a status to continue.');
    text(info, plan);
    const label = publishing ? t('Guardando…', 'Saving…') :
      summary.live && !draft.dirty ? t('Renovar aviso', 'Renew live update') : publishLabel;
    for (const button of [publish, stockPublish]) {
      button.disabled = !payload || summary.expired || !!publishing;
      text(button.querySelector('span'), label);
    }
    stockBar.hidden = !draft.stockChanged || !payload;
    text(pendingCount, plan);
    displayRows();
  }

  function buildRows() {
    const ids = new Set(stand.items.map(item => item.id));
    draft.out = new Set([...draft.out].filter(id => ids.has(id)));
    if (draft.status === 'sold_out') draft.out = ids;
    rows = stand.items.map(item => {
      const title = local(item.name);
      const cost = action(money(item.price), 'edit', () => openPrice(item), {
        'data-od-price': item.id, 'aria-label': changePrice + ' · ' + title + ' · ' + money(item.price) + ' MXN'
      }, 'od-price');
      const stock = node('input', { type: 'checkbox', autocomplete: 'off', 'data-od-stock': item.id,
        'aria-label': soldLabel + ' · ' + title });
      const state = node('span', 'od-item-stock');
      const rowNotice = node('div', 'od-notice');
      const entry = node('li', { class: 'od-item', 'data-od-id': item.id },
        node('div', 'od-item-copy', node('strong', '', title),
          node('div', 'od-meta', item.meal && node('span', 'od-meal', icon('tray', 15),
            t('Comida para 1', 'Meal for one')), state)),
        cost, node('label', 'od-check', stock, soldLabel), rowNotice);
      stock.addEventListener('change', () => {
        if (busy || stock.disabled) return;
        if (stock.checked) draft.out.add(item.id);
        else draft.out.delete(item.id);
        draft.status = draft.out.size === stand.items.length ? 'sold_out' : 'open';
        markDraft(true);
      });
      return { item, entry, cost, stock, state, rowNotice, words: fold([item.name?.es, item.name?.en].join(' ')) };
    });
    list.replaceChildren(...rows.map(row => row.entry));
  }

  function displayRows() {
    const canMark = draft.status === 'open' || draft.status === 'sold_out';
    const out = new Set(summary.out);
    const words = fold(stockFind.value).trim().split(/\s+/).filter(Boolean);
    const hasSearch = !!words.length;
    const count = rows.length;
    searchWrap.hidden = count <= 6 && !hasSearch;
    openForStock.hidden = canMark || !count || summary.expired;
    stockFilter.hidden = !count || (!canMark && !onlyOut);
    text(todayStock, String(count));
    pressed(stockFilter, onlyOut);
    const stockAdvice = service
      ? (canMark ? t('Marca los servicios sin cupo y guarda el aviso.', 'Check fully booked services, then save the update.') :
          t('Elige Abierto para marcar servicios sin cupo.', 'Select Open to mark fully booked services.'))
      : (canMark ? t('Marca lo agotado y guarda el aviso.', 'Check sold-out items, then save the update.') :
          t('Elige Abierto para marcar lo agotado.', 'Select Open to mark sold-out items.'));
    text(stockHint, !count ? t('Agrega opciones para mostrar precios.', 'Add items to display prices.') :
      t('Toca un precio para editarlo en MXN. ', 'Tap a price to edit it in MXN. ') + stockAdvice);
    let matched = 0;
    for (const { item, entry, cost, stock, state, words: name } of rows) {
      const checked = canMark && draft.out.has(item.id);
      stock.disabled = !canMark || summary.expired;
      cost.disabled = summary.expired;
      stock.checked = checked;
      const posted = out.has(item.id);
      const changed = canMark && posted !== checked;
      entry.classList.toggle('od-changing', changed);
      entry.classList.toggle('od-out', checked);
      state.dataset.stock = posted ? 'out' : 'in';
      text(state, changed ? t('Sin guardar', 'Unsaved') :
        summary.expired || !summary.live || !['open', 'sold_out'].includes(summary.current.state) ? '' :
          posted ? (service ? t('Ahora sin cupo', 'Fully booked now') : t('Ahora agotado', 'Sold out now')) :
            t('Disponible', 'Available'));
      const matches = (!onlyOut || checked) && words.every(word => name.includes(word));
      entry.hidden = !matches || ++matched > pageSize;
    }
    const empty = !matched && count > 0;
    text(results, empty ? t('No hay coincidencias.', 'No matches.') :
      hasSearch || onlyOut || matched > pageSize ? Math.min(matched, pageSize) + t(' de ', ' of ') + matched : '');
    showMore.hidden = matched <= pageSize;
  }

  function refreshClock() {
    clearTimeout(timer);
    const now = Date.now();
    const before = summary;
    summary = standSummary(stand, expiresAt, now);
    if (!draft.dirty && before.live !== summary.live) draft = cleanDraft();
    if (before.day !== summary.day || before.expired !== summary.expired ||
        before.renewSoon !== summary.renewSoon || before.hours.length !== summary.hours.length) updateInfo();
    if (before.live !== summary.live || before.expired !== summary.expired) success.remove();
    updateLive(now);
    updateShift(now);
    if (sheet.open && !busy) modalCheck?.();
    const boundaries = [now + 60000 - (now % 60000), summary.current.until, summary.expires];
    const next = Math.min(...boundaries.filter(when => when > now));
    timer = window.setTimeout(() => { if (root.isConnected) refreshClock(); }, next - now + 25);
  }

  function showSuccess(host, message) {
    host.append(success);
    text(success, message);
    success.scrollIntoView({ block: 'nearest' });
  }

  async function publishStatus(fromStock) {
    if (busy || sheet.open) return;
    refreshClock();
    const payload = request();
    if (!payload || summary.expired) return;
    const target = fromStock ? stockError : statusError;
    await commit('status', payload, target, null);
  }

  function savedCorrectly(type, payload, result) {
    if (result?.id !== stand.id || !Array.isArray(result.items)) return false;
    if (type === 'price') return result.items.find(i => i.id === payload.item)?.price === payload.price;
    if (type === 'hours') {
      const found = validSpecialHours(result.specialHours).find(value => value.day === payload.day);
      return payload.mode === 'clear' ? !found :
        found?.mode === payload.mode && found.opens === payload.opens && found.closes === payload.closes;
    }
    const posted = standSummary(result, expiresAt);
    return posted.live && posted.current.state === payload.status &&
      (payload.status !== 'open' || (posted.out.length === payload.unavailable.length &&
        posted.out.every(id => payload.unavailable.includes(id))));
  }

  async function commit(type, payload, errorBox, button) {
    if (busy) return;
    clearAlerts();
    clearError(errorBox);
    busy = true;
    page.inert = true;
    sheet.inert = true;
    root.setAttribute('aria-busy', 'true');
    const original = button?.textContent;
    if (button) {
      button.disabled = true;
      text(button, t('Guardando…', 'Saving…'));
    } else updateShift();
    let next;
    try {
      const save = { status: onStatus, price: onPrice, hours: onHours }[type];
      next = await save(payload);
      if (!root.isConnected) return;
      if (!savedCorrectly(type, payload, next)) throw new Error('Unconfirmed');
    } catch (error) {
      if (!root.isConnected) return;
      report(errorBox, error, type);
      if (error?.status === 409 && button) button.dataset.conflict = 'true';
      errorBox.scrollIntoView({ block: 'nearest' });
      return;
    } finally {
      busy = false;
      page.inert = false;
      sheet.inert = false;
      root.removeAttribute('aria-busy');
      if (button) {
        text(button, original);
        button.disabled = button.dataset.conflict === 'true';
      } else updateShift();
    }
    const old = stand;
    stand = next;
    summary = standSummary(stand, expiresAt);
    if (type === 'status' || !draft.dirty) draft = cleanDraft();
    if (sheet.open) sheet.close();
    modalCheck = null;
    text(name, stand.name);
    buildRows();
    updateInfo();
    refreshClock();
    if (type === 'status') {
      publish.focus({ preventScroll: true });
      showSuccess(notice, (practice ? t('Guardado en la prueba','Saved to test') : t('Publicado', 'Published')) + ' · ' + full[payload.status] +
        t(' hasta las ', ' until ') + clock(summary.current.until, Date.now()) +
        (payload.unavailable.length ? ' · ' + countOut(payload.unavailable.length) : ''));
    } else if (type === 'price') {
      const row = rows.find(row => row.item.id === payload.item);
      const message = local(row.item.name) + ' · ' + t('Precio guardado', 'Price saved') +
        ' · ' + money(payload.expected) + ' → ' + money(payload.price) + ' MXN';
      if (!row.entry.hidden) row.cost.focus({ preventScroll: true });
      showSuccess(row.entry.hidden ? notice : row.rowNotice, message);
    } else {
      hoursButton.focus({ preventScroll: true });
      const value = payload.mode === 'clear' ? local(old.hours) || specialLabel(payload, lang) : specialLabel(payload, lang);
      showSuccess(hoursNotice, t('Horario guardado', 'Hours saved') + ' · ' +
        fullDay(payload.day, lang) + ' · ' + value);
    }
  }

  sheet.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  sheet.addEventListener('close', () => {
    if (!sheet.open) {
      modalCheck = null;
      sheet.replaceChildren();
    }
  });

  function openEditor(type, title, controls, read, focus) {
    if (busy || sheet.open) return;
    clearAlerts();
    const errors = alertBox();
    const save = node('button', { type: 'submit', class: 'od-btn od-solid',
      ...marker(type + '-save') }, type === 'price'
        ? (practice ? t('Guardar precio', 'Save price') : t('Publicar precio', 'Publish price'))
        : (practice ? t('Guardar horario', 'Save hours') : t('Publicar horario', 'Publish hours')));
    const cancel = action(t('Cancelar', 'Cancel'), null, () => { if (!busy) sheet.close(); },
      marker('cancel'), 'od-light');
    function validate() {
      const payload = read();
      save.disabled = !payload || summary.expired || save.dataset.conflict === 'true';
      return save.disabled ? null : payload;
    }
    modalCheck = validate;
    function check() {
      if (busy) return;
      if (!save.dataset.conflict) clearError(errors);
      validate();
    }
    const form = node('form', 'od-form', controls, errors, node('div', 'od-form-buttons', cancel, save));
    form.addEventListener('input', check);
    form.addEventListener('change', check);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (busy || !sheet.open) return;
      const payload = validate();
      if (payload) commit(type, payload, errors, save);
    });
    sheet.setAttribute('aria-label', title);
    sheet.replaceChildren(node('div', 'od-line', node('h2', '', title),
      action('', 'close', () => { if (!busy) sheet.close(); }, { 'aria-label': t('Cerrar', 'Close') }, 'od-close')),
      form);
    validate();
    sheet.showModal();
    focus.focus();
  }

  function openPrice(item) {
    const value = node('input', { type: 'text', ...inputOptions, ...marker('price-input'),
      inputmode: 'numeric', maxlength: '24', placeholder: String(item.price) });
    const preview = node('p', { class: 'od-preview', role: 'status' });
    const controls = [
      node('div', 'od-current', node('strong', '', local(item.name)),
        paragraph(t('Precio actual', 'Current price') + ' · ' + money(item.price) + ' MXN')),
      node('label', 'od-field', t('Nuevo precio', 'New price'),
        node('span', 'od-money', '$', value, node('span', '', 'MXN'))),
      preview
    ];
    openEditor('price', changePrice, controls, () => {
      const price = priceInput(value.value);
      const invalid = !!value.value && !price;
      const changed = !!price && price !== item.price;
      value.setAttribute('aria-invalid', String(invalid));
      preview.classList.toggle('od-invalid', invalid);
      text(preview, changed ? money(item.price) + ' → ' + money(price) + ' MXN' :
        price === item.price ? t('El precio sigue igual.', 'The price is unchanged.') :
          t('Usa pesos enteros de $1 a $999,999.', 'Use whole pesos from $1 to $999,999.'));
      return changed ? { item: item.id, expected: item.price, price } : null;
    }, value);
  }

  function openHours() {
    const now = Date.now();
    const today = playaDay(now);
    const saved = validSpecialHours(stand.specialHours, now);
    const day = node('select', marker('day'), [today, playaDay(now, 1)].map((date, index) =>
      node('option', { value: date }, (index ? t('Mañana', 'Tomorrow') : t('Hoy', 'Today')) +
        ' · ' + fullDay(date, lang))));
    const mode = node('select', marker('mode'),
      node('option', { value: 'clear' }, t('Usar horario habitual', 'Use regular hours')),
      node('option', { value: 'hours' }, t('Cambiar horas', 'Set different hours')),
      node('option', { value: 'closed' }, t('Cerrado todo el día', 'Closed all day')));
    const field = (label, input) => node('label', 'od-field', label, input);
    const time = key => node('input', { type: 'time', step: '60', ...marker(key) });
    const opens = time('opens'), closes = time('closes');
    const times = node('div', 'od-times', field(t('Abre', 'Opens'), opens), field(t('Cierra', 'Closes'), closes));
    const preview = node('p', { class: 'od-preview', role: 'status' });
    const current = node('p', 'od-current');
    const previous = () => saved.find(entry => entry.day === day.value);
    const regular = local(stand.hours) || t('Horario habitual', 'Regular hours');
    function loadDay() {
      const entry = previous();
      text(current, t('Actual', 'Current') + ' · ' + (entry ? specialLabel(entry, lang) : regular));
      mode.value = entry?.mode || 'clear';
      opens.value = entry?.opens || '';
      closes.value = entry?.closes || '';
    }
    day.addEventListener('change', loadDay);
    loadDay();
    const controls = [
      paragraph(t('Solo para la fecha elegida. El aviso en vivo tiene prioridad hasta que venza.',
        'For this date only. A live update takes priority until it expires.')),
      field(t('Fecha en Playa del Carmen', 'Date in Playa del Carmen'), day),
      current, field(t('Horario', 'Hours'), mode), times, preview
    ];
    openEditor('hours', modalTitle, controls, () => {
      const custom = mode.value === 'hours';
      times.hidden = !custom;
      opens.disabled = closes.disabled = !custom;
      const entry = { day: day.value, mode: mode.value, opens: custom ? opens.value : null,
        closes: custom ? closes.value : null };
      const before = previous();
      const same = custom && !!entry.opens && entry.opens === entry.closes;
      const stale = today !== playaDay();
      const valid = !stale && validSchedule(entry);
      const changed = entry.mode !== (before?.mode || 'clear') ||
        (custom && (entry.opens !== before?.opens || entry.closes !== before?.closes));
      closes.setAttribute('aria-invalid', String(same));
      preview.classList.toggle('od-invalid', same || stale);
      text(preview, stale ? t('Cambió el día en Playa. Cierra y vuelve a elegir la fecha.',
        'It’s a new day in Playa. Reopen this window to choose the date again.') :
        same ? t('La apertura y el cierre deben ser distintos.', 'Opening and closing times must differ.') :
        !valid ? t('Indica las dos horas en horario de Playa.', 'Enter both times in Playa time.') :
        !changed ? t('Sin cambios.', 'No changes.') :
        fullDay(day.value, lang) + ' · ' + (entry.mode === 'clear' ? regular : specialLabel(entry, lang)));
      return changed && valid ? entry : null;
    }, day);
  }

  buildRows();
  updateInfo();
  refreshClock();
  return root;
}
