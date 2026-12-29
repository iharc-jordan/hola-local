import { COUNTER_LINES, PEOPLE_LIMIT, QUANTITY_LIMIT, wholePesos, counterName,
  counterBill, counterReceipt, money, localDate } from './logic.js';
import { el, t, lang, local, button, icon, iconButton, dialog, close, title, copy, stepper, toast } from './ui.js';
import { offlineButton } from './offline.js';
import { ORDER_KEY, ORDER_LIMIT, preferences, orderLabel, readOrders, saveOrder, checkOrder,
  removeOrder, removeUnreadableOrders } from './counter-orders.js';

// Keep the Spanish handoff legible even when the rest of the page is auto-translated.
const spanish = { lang: 'es-MX', translate: 'no' };

const popular = [
  { es: 'Taco al pastor', en: 'Al pastor pork taco' },
  { es: 'Quesadilla', en: 'Quesadilla' },
  { es: 'Agua de jamaica', en: 'Hibiscus drink' },
  { es: 'Marquesita', en: 'Crispy rolled crepe' },
  { es: 'Torta', en: 'Mexican sandwich' },
  { es: 'Paleta', en: 'Ice pop' },
  { es: 'Agua natural', en: 'Still water' },
  { es: 'Elote', en: 'Corn on the cob' }
];

const groups = [
  { es: 'Antes de pedir', en: 'Before you order', symbol: 'store', phrases: [
    { es: '¿Qué les queda?', en: 'What do you still have?' },
    { es: '¿Cuánto cuesta la orden?', en: 'How much is one order?' },
    { es: '¿Cuántos vienen en la orden?', en: 'How many come in an order?' },
    { es: '¿Me alcanza para dos personas?', en: 'Is that enough for two people?' },
    { es: '¿Cuánto tiempo tarda?', en: 'How long will it take?' },
    { es: '¿A qué hora cierran hoy?', en: 'What time do you close today?' }
  ] },
  { es: 'A tu gusto', en: 'How you like it', symbol: 'menu', phrases: [
    ...preferences,
    { es: '¿Cuándo puedo pasar a recogerlo?', en: 'When can I pick it up?' }
  ] },
  { es: 'Al pagar', en: 'Paying', symbol: 'wallet', phrases: [
    { es: '¿Puedo pagar con tarjeta?', en: 'Can I pay by card?' },
    { es: '¿Aceptan transferencia?', en: 'Can I pay by bank transfer?' },
    { es: '¿Tienen cambio de doscientos?', en: 'Do you have change for a 200-peso bill?' },
    { es: '¿Me lo puede escribir, por favor?', en: 'Could you write it down for me?' },
    { es: '¡Muchas gracias, estuvo muy rico!', en: 'Thanks so much, it was delicious!' }
  ] }
];

// Keep the draft in this tab's memory only, including across language and panel switches.
const blankItem = () => ({ name: '', rawPrice: '', quantity: 1 });
const blankBill = () => ({ entries: [], notes: new Set(), people: 1, cash: '' });
let draft = { ...blankBill(), pending: blankItem() };
let orderMode = false;

function phraseCard(phrase) {
  const quote = el('div', 'large-phrase',
    el('p', spanish, phrase.es),
    lang === 'en' && el('p', { lang: 'en', class: 'muted' }, phrase.en));
  dialog('Hola Local', el('div', 'stack', quote, el('div', 'actions',
    button('button quiet', t('Copiar frase', 'Copy phrase'),
      () => copy(phrase.es, t('Frase copiada', 'Phrase copied')), 'copy'),
    button('button primary', t('Listo', 'Done'), close, 'check'))), 'phrase-sheet');
}

function phrasebook() {
  return el('div', 'phrasebook',
    el('p', 'phrase-hint', icon('expand', 17),
      t('Toca una frase para mostrarla en grande.', 'Tap a phrase to show it in large Spanish text.')),
    el('div', 'phrase-groups', groups.map(group =>
      el('section', 'phrase-group', el('h2', '', icon(group.symbol, 21), local(group)),
        group.phrases.map(phrase =>
          el('button', { class: 'saying', type: 'button', onclick: () => phraseCard(phrase) },
            el('span', '', el('strong', spanish, phrase.es),
              lang === 'en' && el('span', { class: 'muted', lang: 'en' }, phrase.en)),
            icon('expand', 18)))))));
}

function spanishCard() {
  const bill = counterBill(draft.entries);
  if (!bill?.lines.length) return;
  const notes = preferences.filter(note => draft.notes.has(note.es)).map(note => note.es);
  const receipt = el('div', { class: 'ticket manual-ticket', ...spanish },
    el('p', 'counter-heading', 'Hola, ¿me da lo siguiente, por favor?'),
    el('ul', '', bill.lines.map(line =>
      el('li', '', el('span', '', line.quantity + ' × ' + line.name), el('strong', '', money(line.subtotal))))),
    notes.length > 0 && el('div', 'ticket-notes', notes.map(note => el('p', '', note))),
    el('div', 'ticket-total', el('span', '', 'Total estimado'),
      el('strong', '', money(bill.total) + ' MXN')),
    el('p', '', '¿Me confirma el total? ¡Gracias!'));
  dialog(el('span', spanish, 'Mi pedido'), el('div', 'stack', receipt, el('div', 'actions',
    button('button quiet', t('Copiar pedido', 'Copy order'),
      () => copy(counterReceipt(bill, notes), t('Pedido copiado', 'Order copied')), 'copy'),
    button('button primary', t('Listo', 'Done'), close, 'check'))), 'order-sheet');
}

function numberPicker(initial, min, max, caption, onChange) {
  const host = el('div', 'number-picker');
  function draw(value) {
    host.replaceChildren(stepper(value, min, max, caption, next => {
      const focused = host.contains(document.activeElement);
      draw(next);
      onChange(next);
      if (focused && host.isConnected) {
        const dir = next > value ? 'plus' : 'minus';
        const target = host.querySelector('[data-control="' + dir + '"]:enabled') ||
          host.querySelector('button:enabled');
        target?.focus({ preventScroll: true });
      }
    }));
  }
  draw(initial);
  return host;
}

const privateInput = { type: 'text', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false',
  'data-gramm': 'false', 'data-gramm_editor': 'false' };
const pesos = input => el('span', 'money-input', '$', input, el('span', '', 'MXN'));

function lineEditor(row, save, editing = false, remove) {
  const name = el('input', { ...privateInput, value: row.name, maxlength: 250, ...spanish,
    'aria-label': t('Nombre del platillo en español', 'Item name in Spanish'),
    placeholder: t('Ej. tacos de bistec', 'e.g. tacos de bistec'), class: 'entry-name' });
  const price = el('input', { ...privateInput, value: row.rawPrice, maxlength: 24,
    'aria-label': t('Precio por pieza u orden en pesos', 'Unit price in pesos'),
    inputmode: 'numeric', class: 'entry-price', placeholder: '0' });
  const options = !editing && el('div', 'popular',
    popular.map(item => el('button', { type: 'button', class: 'dish-choice', onclick: () => {
      row.name = name.value = item.es;
      validate();
      price.focus();
    } }, el('span', spanish, item.es),
    lang === 'en' && item.es !== item.en && el('small', { lang: 'en' }, item.en))));
  const qty = numberPicker(row.quantity, 1, QUANTITY_LIMIT, t('Cantidad', 'Quantity'),
    quantity => { row.quantity = quantity; validate(); });
  const error = el('p', { class: 'error', role: 'alert' });
  const submit = el('button', { type: 'submit', class: 'button add-line' });
  const limitReached = !editing && draft.entries.length >= COUNTER_LINES;

  function validate() {
    const label = counterName(row.name);
    const cost = wholePesos(row.rawPrice);
    const invalidName = !!row.name && !label;
    const invalidPrice = !!row.rawPrice && !cost;
    name.setAttribute('aria-invalid', String(invalidName));
    price.setAttribute('aria-invalid', String(invalidPrice));
    let message = '';
    if (limitReached) message = t('Límite de 30 renglones. Edita tu pedido para agregar otro.',
      '30-item limit. Remove a line to add another.');
    else if (invalidName) message = t('Escribe un nombre de 1 a 90 caracteres.',
      'Enter an item name between 1 and 90 characters.');
    else if (invalidPrice) message = t('Usa pesos enteros de $1 a $99,999. Escribe solo números.',
      'Use whole pesos from $1 to $99,999. Enter digits only.');
    if (error.textContent !== message) error.textContent = message;
    if (options) [...options.children].forEach((node, index) => {
      node.setAttribute('aria-pressed', String(popular[index].es === label));
    });
    submit.disabled = !!message || !label || !cost;
    const action = editing ? t('Guardar', 'Save') : t('Agregar al pedido', 'Add to order');
    submit.replaceChildren(icon(editing ? 'check' : 'plus', 19), action,
      ...(cost ? [' · ' + money(cost * row.quantity)] : []));
    return submit.disabled ? null : { name: label, price: cost, quantity: row.quantity };
  }

  name.addEventListener('input', () => { row.name = name.value; validate(); });
  price.addEventListener('input', () => { row.rawPrice = price.value; validate(); });
  name.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); price.focus(); }
  });
  validate();
  const form = el('form', { class: 'manual-form', autocomplete: 'off', onsubmit: event => {
    event.preventDefault();
    // Re-read visible values to handle input methods that commit only on submit.
    row.name = name.value;
    row.rawPrice = price.value;
    const line = validate();
    if (line) save(line);
  } },
    !editing && title(t('Del letrero al pedido', 'From the sign to your order'), 'h2'),
    !editing && el('p', 'muted',
      t('Elige un platillo o copia el nombre del menú en español. Usa el precio del puesto.',
        'Choose an item or copy its Spanish name from the menu. Use the price at the stand.')),
    options,
    el('label', 'field', t('Nombre en español', 'Item name in Spanish'), name),
    el('div', 'line-inputs',
      el('label', 'field', t('Precio unitario', 'Unit price'), pesos(price)),
      el('div', 'field', t('Cantidad', 'Quantity'), qty)),
    error, submit,
    editing && button('text-button caution', t('Quitar platillo', 'Remove item'), remove, 'bin'));
  return form;
}

function cashPanel() {
  const payment = el('input', { ...privateInput, class: 'cash-entry', inputmode: 'numeric', enterkeyhint: 'done', maxlength: 24,
    value: draft.cash, placeholder: t('Opcional', 'Optional'),
    'aria-label': t('Pago en efectivo en pesos', 'Paying with cash in pesos') });
  const line = el('p', { class: 'change-result', role: 'status' });
  const bills = el('div', 'amounts', [100, 200, 500, 1000].map(cash =>
    button('amount-chip', money(cash), () => { payment.value = String(cash); update(); })));
  function update() {
    draft.cash = payment.value;
    const { change } = counterBill(draft.entries, 1, draft.cash);
    const invalid = !!draft.cash && change === null;
    payment.setAttribute('aria-invalid', String(invalid));
    line.classList.toggle('caution', invalid || change < 0);
    for (const chip of bills.children) {
      chip.setAttribute('aria-pressed', String(chip.textContent === money(wholePesos(draft.cash, true))));
    }
    line.textContent = invalid
      ? t('Escribe solo números de 1 a 99,999,999 MXN.', 'Enter digits only, from 1 to 99,999,999 MXN.')
      : change === null ? '' : change === 0 ? t('Pago exacto', 'Exact payment')
      : (change < 0 ? t('Faltan ', 'Short by ') : t('Tu cambio ', 'Your change ')) +
        money(Math.abs(change)) + ' MXN';
  }
  payment.addEventListener('input', update);
  payment.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      payment.blur();
    }
  });
  update();
  return el('div', 'cash-panel', el('label', 'field', t('Pago en efectivo', 'Paying with cash'), pesos(payment)),
    line, bills);
}

function splitPanel() {
  const each = el('div', { class: 'split-result', role: 'status' });
  function update(people) {
    draft.people = people;
    const { total, split } = counterBill(draft.entries, people);
    each.replaceChildren();
    if (people === 1) return;
    const value = (total / people).toLocaleString('es-MX', {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    });
    each.append(el('strong', '', (split.highCount ? '≈ $' : '$') + value +
      t(' MXN por persona', ' MXN each')));
    if (split.highCount) {
      each.append(el('small', 'muted',
        t('En pesos enteros · ', 'In whole pesos · ') + split.highCount + ' × ' +
        money(split.high) + ' + ' + split.lowCount + ' × ' + money(split.low)));
    }
  }
  const people = numberPicker(draft.people, 1, PEOPLE_LIMIT, t('Personas', 'People'), update);
  update(draft.people);
  return el('div', 'split-panel', el('div', 'count-line', t('Dividir entre', 'Split between'), people), each);
}

function notesPanel() {
  return el('fieldset', 'order-notes', el('legend', '', t('Para todo el pedido', 'For the whole order')),
    preferences.map(note => {
      const control = el('input', { type: 'checkbox', autocomplete: 'off', checked: draft.notes.has(note.es) });
      control.addEventListener('change', () => {
        if (control.checked) draft.notes.add(note.es);
        else draft.notes.delete(note.es);
      });
      return el('label', 'item-check', control, local(note));
    }));
}

const libraryTitle = () => t('Pedidos guardados', 'Saved orders');
const savedTitle = order => order.label || order.entries[0].name;
const savedDate = order => t('Guardado el ', 'Saved ') + localDate(order.day + 'T12:00:00Z', lang);
const savedSummary = order => savedDate(order) + ' · ' + money(counterBill(order.entries).total) + ' MXN';
const saveError = reason => ({
  blocked: t('Este navegador no permite guardar o no tiene espacio. Puedes seguir usando el pedido.',
    'Browser storage is blocked or full. You can still use your order.'),
  unreadable: t('No se pudieron leer los pedidos guardados. Revisa Pedidos guardados para empezar de nuevo.',
    'Couldn’t read these orders. Open Saved orders to start over.'),
  full: t('Ya guardaste 8 pedidos. Borra uno en Pedidos guardados para hacer espacio.',
    'You’ve saved 8 orders. Remove one under Saved orders to make room.'),
  changed: t('El pedido cambió en otra pestaña. Vuelve a abrir Pedidos guardados.',
    'This order changed in another tab. Open Saved orders again.'),
  duplicate: t('Este pedido ya está guardado. Cambia el título para guardar otra copia.',
    'This order is already saved. Change the label to keep another copy.'),
  invalid: t('Revisa los datos del pedido.', 'Check your order details.')
})[reason];

function refreshSavedOrders(control = document.querySelector('.saved-counter-orders')) {
  if (!control) return;
  const { orders, error } = readOrders();
  control.hidden = !orders?.length && error !== 'unreadable';
  control.replaceChildren(icon('heart', 18, true), libraryTitle(),
    el('span', 'saved-count', orders?.length ?? '!'), icon('right', 18));
}

window.addEventListener('storage', event => {
  if (event.key === ORDER_KEY || event.key === null) refreshSavedOrders();
});

function orderDialog(name, content) {
  const sheet = dialog(name, content, 'saved-order-sheet');
  // Moving between saved orders replaces the contents of the same open sheet.
  const heading = sheet.querySelector('#sheet-title');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function saveForLater() {
  const bill = counterBill(draft.entries);
  if (!bill?.lines.length) return;
  const heading = t('¿Guardar este pedido?', 'Save this order?');
  const state = readOrders();
  if (state.error || state.orders.length >= ORDER_LIMIT) {
    refreshSavedOrders();
    orderDialog(heading, el('div', 'stack',
      el('p', '', saveError(state.error || 'full')),
      button('button quiet', t('Cerrar', 'Close'), close)));
    return;
  }
  const label = el('input', { ...privateInput, class: 'saved-label', maxlength: 100,
    placeholder: t('Ej. Tacos del sábado', 'e.g. Saturday tacos') });
  const error = el('p', { class: 'error', role: 'alert' });
  const confirm = button('button primary confirm-save', t('Guardar en este navegador', 'Save in this browser'), () => {
    if (!validate()) return;
    const problem = saveOrder(label.value, draft.entries, [...draft.notes]);
    refreshSavedOrders();
    if (problem) { error.textContent = saveError(problem); return; }
    close();
    toast(t('Pedido guardado en este navegador', 'Order saved in this browser'));
  }, 'heart');
  function validate() {
    confirm.disabled = orderLabel(label.value) === null;
    label.setAttribute('aria-invalid', String(confirm.disabled));
    error.textContent = confirm.disabled ? t('Escribe hasta 32 caracteres con letras o números.',
      'Use up to 32 characters including a letter or number.') : '';
    return !confirm.disabled;
  }
  label.addEventListener('input', validate);
  orderDialog(heading, el('div', 'stack',
    el('strong', '', t('Total', 'Total') + ' · ' + money(bill.total) + ' MXN'),
    el('label', 'field', t('Título opcional', 'Optional label'), label),
    el('p', 'muted', t('Solo se guarda aquí. Quien use este perfil del navegador podrá ver la fecha, el título, los platillos, las cantidades, los precios y las preferencias.',
      'This stays in your browser. Anyone using this profile can see the date, label, items, quantities, prices and preferences.')),
    el('p', 'muted', t('No se guardan el efectivo, el reparto ni lo que falte agregar. Puedes borrar cada pedido cuando quieras.',
      'Cash, splits and unfinished items stay out of saved orders. You can delete each order anytime.')),
    error, confirm, button('button quiet', t('Cancelar', 'Cancel'), close)));
}

function savedOrders(restore, message = '') {
  const { orders, error } = readOrders();
  const body = el('div', 'stack');
  const back = () => savedOrders(restore);
  if (message) body.append(el('p', { role: 'status', class: 'order-removed' }, message));
  if (error === 'unreadable') {
    body.append(el('p', '', t('No pudimos leer los pedidos. Puedes borrar solo estos datos para volver a guardar.',
      'We couldn’t read your saved orders. You can clear just these records to save again.')),
      button('button danger clear-unreadable', t('Borrar pedidos dañados', 'Clear unreadable orders'),
        () => confirmDeletion(null)));
  } else if (!orders?.length) {
    body.append(el('p', '', error ? saveError(error) : t('Usa “Guardar para otra visita” después de agregar un platillo.',
      'Save an order from your bill to use it again.')));
  } else {
    body.append(el('p', 'muted',
      t('Solo en este navegador. Elige un pedido y revisa los precios del puesto.',
        'Only in this browser. Choose an order and check prices at the stand.')),
      el('ul', 'saved-list', orders.map(order => {
        const first = order.entries[0];
        const extra = order.entries.length - 1;
        const preview = first.quantity + ' × ' + first.name;
        const open = button('open-saved', '', () => reviewPrices(order, restore, back));
        open.append(el('span', 'saved-caption',
          order.label && el('strong', { translate: 'no' }, order.label),
          el(order.label ? 'span' : 'strong', '', el('span', spanish, preview),
            extra > 0 && (' + ' + extra + t(' más', ' more'))),
          el('small', 'muted', savedSummary(order))), icon('right', 19));
        return el('li', '', open,
          iconButton('caution delete-saved', 'bin',
            t('Borrar', 'Delete') + ' · ' + savedTitle(order) + ' · ' + savedSummary(order), () => confirmDeletion(order)));
      })));
  }
  body.append(button('button quiet', t('Cerrar', 'Close'), close));
  orderDialog(libraryTitle(), body);

  function confirmDeletion(order) {
    const error = el('p', { class: 'error', role: 'alert' });
    orderDialog(order ? t('¿Borrar este pedido?', 'Delete this saved order?') :
      t('¿Borrar los pedidos dañados?', 'Clear unreadable orders?'), el('div', 'stack',
      order && el('strong', { translate: 'no' }, savedTitle(order)),
      order && el('p', 'muted', savedSummary(order)),
      el('p', '', t('No se puede deshacer. Tu pedido actual se conserva.',
        'This cannot be undone. Your current order stays open.')),
      error,
      button('button quiet', t('Cancelar', 'Cancel'), back),
      button('button danger confirm-delete', t('Borrar', 'Delete'), () => {
        const problem = order ? removeOrder(order) : removeUnreadableOrders();
        refreshSavedOrders();
        if (problem) { error.textContent = saveError(problem); return; }
        savedOrders(restore, t('Se borró de este navegador.', 'Deleted from this browser.'));
      }, 'bin')));
  }
}

function reviewPrices(order, restore, back) {
  const replacing = draft.entries.length > 0 || !!draft.pending.name || !!draft.pending.rawPrice ||
    draft.pending.quantity !== 1;
  const error = el('p', { class: 'error', role: 'alert' });
  const total = el('strong', { role: 'status', class: 'review-total' });
  const checked = el('input', { type: 'checkbox', class: 'checked-prices', autocomplete: 'off' });
  const prices = order.entries.map(item => el('input', { ...privateInput, class: 'review-price',
    inputmode: 'numeric', maxlength: 24, value: item.price,
    'aria-label': t('Precio unitario', 'Unit price') + ' · ' + item.name }));
  const amounts = () => JSON.stringify(prices.map(price => price.value));
  let checkedAmounts;
  const submit = button('button primary use-saved', replacing ?
    t('Reemplazar pedido actual', 'Replace current order') : t('Usar este pedido', 'Use this order'), () => {
    const entries = validate();
    if (!entries || !checked.checked) return;
    const problem = checkOrder(order);
    if (problem) { error.textContent = saveError(problem); return; }
    close();
    restore(entries, order.notes);
  });
  function validate() {
    const entries = order.entries.map((item, i) => {
      const price = wholePesos(prices[i].value);
      prices[i].setAttribute('aria-invalid', String(!price));
      return { ...item, price };
    });
    const bill = counterBill(entries);
    error.textContent = bill ? '' : t('Usa pesos enteros de $1 a $99,999 por unidad.',
      'Use whole pesos from $1 to $99,999 per item.');
    total.textContent = bill ? t('Total de hoy', 'Today’s total') + ' · ' + money(bill.total) + ' MXN' : '';
    if (!bill || checkedAmounts !== amounts()) checked.checked = false;
    checked.disabled = !bill;
    submit.disabled = !checked.checked;
    return bill && entries;
  }
  for (const price of prices) {
    price.addEventListener('input', validate);
    price.addEventListener('change', validate);
  }
  checked.addEventListener('change', () => { checkedAmounts = amounts(); validate(); });
  validate();
  orderDialog(t('Revisa los precios', 'Check today’s prices'), el('div', 'stack',
    order.label && el('strong', { translate: 'no' }, order.label),
    el('p', 'muted', savedDate(order) + '. ' + t('Compara cada precio unitario con el letrero y corrige lo que cambió. La copia guardada se conserva.',
      'Compare each unit price with the sign and change any that differ. Your saved copy stays as it was.')),
    el('ul', 'review-list', order.entries.map((item, index) =>
      el('li', '', el('label', '',
        el('span', 'saved-caption', el('strong', spanish, item.quantity + ' × ' + item.name),
          el('small', 'muted', t('Antes', 'Saved') + ' · ' + money(item.price) + t(' c/u', ' each'))),
        pesos(prices[index]))))),
    order.notes.length > 0 && el('p', 'muted',
      preferences.filter(note => order.notes.includes(note.es)).map(local).join(' ')),
    error, total,
    replacing && el('p', 'replace-warning', t('Al continuar se reemplazará tu pedido actual, incluso lo que falte agregar.',
      'Continuing replaces your current order, including any unfinished item.')),
    el('label', 'item-check', checked, t('Revisé todos los precios en el puesto.', 'I checked all prices at the stand.')),
    submit, button('button quiet', t('Volver a guardados', 'Back to saved orders'), back)));
}

function composer() {
  const root = el('div', 'composer');
  function clearOrder() {
    dialog(t('¿Borrar este pedido?', 'Clear this order?'),
      el('div', 'stack',
        el('p', '', t('Se borrarán los platillos, las preferencias y los cálculos. Tus pedidos guardados se conservan.',
          'This clears your items, preferences and calculations. Your saved orders stay in this browser.')),
        button('button quiet', t('Cancelar', 'Cancel'), close),
        button('button danger', t('Borrar pedido', 'Clear order'), () => {
          draft = { ...blankBill(), pending: blankItem() };
          close();
          draw();
          root.querySelector('.manual-form')?.scrollIntoView({ block: 'start' });
          toast(t('Pedido borrado', 'Order cleared'));
        })));
  }

  function removeLine(index) {
    draft.entries.splice(index, 1);
    if (!draft.entries.length) Object.assign(draft, blankBill());
    draw();
    toast(t('Se quitó el platillo', 'Item removed'));
  }

  function editLine(index) {
    const selected = draft.entries[index];
    const edit = { name: selected.name, rawPrice: String(selected.price), quantity: selected.quantity };
    const form = lineEditor(edit, updated => {
      draft.entries[index] = updated;
      close();
      draw(index, '.edit-line');
    }, true, () => { close(); removeLine(index); });
    dialog(t('Editar platillo', 'Edit item'), form);
  }

  function orderLine(line, index) {
    const edit = el('button', { type: 'button', class: 'edit-line', onclick: () => editLine(index),
      'aria-label': t('Editar', 'Edit') + ' · ' + line.name },
      el('strong', spanish, line.name), icon('edit', 17));
    const qty = stepper(line.quantity, 0, QUANTITY_LIMIT, line.name, next => {
      if (!next) { removeLine(index); return; }
      draft.entries[index].quantity = next;
      draw(index, next > line.quantity ? '[data-control=plus]' : '[data-control=minus]');
    });
    return el('li', 'manual-line', edit, el('div', 'manual-math',
      el('span', '', money(line.price) + ' × ' + line.quantity + ' = ', el('strong', '', money(line.subtotal))),
      qty));
  }

  function draw(index, focusSelector) {
    const bill = counterBill(draft.entries);
    const total = money(bill.total) + ' MXN';
    const form = lineEditor(draft.pending, selected => {
      draft.entries.push(selected);
      draft.pending = blankItem();
      draw();
      toast(t('Se agregó al pedido · ', 'Added to order · ') + money(counterBill(draft.entries).total) + ' MXN');
    });
    const summary = el('section', { class: 'manual-summary', tabindex: '-1' },
      el('div', 'receipt-heading', title(t('Tu pedido', 'Your order'), 'h2'),
        button('text-button caution', t('Vaciar', 'Clear'), clearOrder, 'bin')));
    const privacy = el('p', 'manual-privacy', icon('info', 17),
      t('Al recargar se borra el borrador. Solo se conservan los pedidos que guardes en este navegador. El enlace abre la herramienta sin tu pedido.',
        'Reloading clears the draft. Only orders you choose to save stay in this browser. Shared links open the tool without your order.'));
    const review = () => button('button primary show-manual',
      t('Mostrar en español', 'Show in Spanish'), spanishCard, 'chat');
    if (!bill.lines.length) {
      summary.append(el('div', 'receipt-empty', icon('menu', 36),
        el('p', '', t('Agrega un platillo para ver el total, dividir la cuenta y calcular el cambio.',
          'Add an item to see the total, split the bill and check your change.'))));
      root.replaceChildren(form, summary, privacy);
      return;
    }
    summary.append(
      el('ul', 'manual-lines', bill.lines.map(orderLine)),
      el('div', { class: 'manual-total', role: 'status' }, t('Total', 'Total'), el('strong', '', total)),
      review(), button('button quiet save-counter-order', t('Guardar para otra visita', 'Save for next time'),
        saveForLater, 'heart'), splitPanel(), cashPanel(), notesPanel());
    const jump = button('jump-bill', '', () => {
      summary.focus({ preventScroll: true });
      summary.scrollIntoView({ block: 'start' });
    });
    jump.append(el('strong', '', total), el('small', '', t('Ver cuenta', 'View bill')));
    const dock = el('div', 'counter-dock', jump, review());
    root.replaceChildren(form, summary, privacy, dock);
    if (index !== undefined) {
      const row = summary.querySelectorAll('.manual-line')[index];
      const target = row?.querySelector(focusSelector + ':enabled') || row?.querySelector('.edit-line');
      target?.focus({ preventScroll: true });
    }
  }
  draw();
  return root;
}

export function counterPage() {
  const view = el('div', 'counter-view');
  const saved = button('saved-counter-orders', '', () => savedOrders((entries, notes) => {
    draft = { ...blankBill(), entries, notes: new Set(notes), pending: blankItem() };
    switchMode(true);
    const summary = view.querySelector('.manual-summary');
    summary.focus({ preventScroll: true });
    summary.scrollIntoView({ block: 'start' });
  }));
  refreshSavedOrders(saved);
  const phrasesButton = button('counter-tab', t('Frases', 'Phrases'), () => switchMode(false), 'chat');
  const orderButton = button('counter-tab', t('Armar pedido', 'Build an order'), () => switchMode(true), 'menu');
  function switchMode(build) {
    orderMode = build;
    phrasesButton.setAttribute('aria-pressed', String(!build));
    orderButton.setAttribute('aria-pressed', String(build));
    view.replaceChildren(build ? composer() : phrasebook());
  }
  switchMode(orderMode);
  const lead = el('p', 'lead', t('Úsalo en cualquier puesto, aunque no esté en la guía. Funciona sin internet si dejas la página abierta.',
    'Use this at any stand, even one outside the guide. It works offline while this page stays open.'));
  return el('div', 'counter-tool',
    el('div', 'counter-intro',
      el('div', '', el('h1', 'heading', el('span', 'swash', t('Al pedir', 'At the counter'))),
        lead, offlineButton(lead)),
      el('div', 'counter-controls',
        el('div', { class: 'counter-tabs', role: 'group', 'aria-label': t('Herramientas', 'Tools') },
          phrasesButton, orderButton), saved)),
    view);
}
