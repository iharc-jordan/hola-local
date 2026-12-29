import { COUNTER_LINES, PEOPLE_LIMIT, QUANTITY_LIMIT, wholePesos, counterName,
  counterBill, counterReceipt, money } from './logic.js';
import { el, t, lang, local, button, icon, dialog, close, title, copy, stepper, toast } from './ui.js';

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

const preferences = [
  { es: 'Sin cebolla, por favor.', en: 'No onions, please.' },
  { es: 'Sin cilantro, por favor.', en: 'No cilantro, please.' },
  { es: 'Con la salsa aparte, por favor.', en: 'Salsa on the side, please.' },
  { es: 'Sin picante, por favor.', en: 'No spice, please.' },
  { es: 'Para llevar, por favor.', en: 'To go, please.' }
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
  const payment = el('input', { ...privateInput, class: 'cash-entry', inputmode: 'numeric', maxlength: 24,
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
  update();
  return el('div', 'cash-panel', el('label', 'field', t('Pago en efectivo', 'Paying with cash'), pesos(payment)),
    bills, line);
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

function composer() {
  const root = el('div', 'composer');
  function clearOrder() {
    dialog(t('¿Borrar este pedido?', 'Clear this order?'),
      el('div', 'stack',
        el('p', '', t('Se borrarán los platillos, las preferencias y los cálculos.',
          'This clears your items, preferences and calculations.')),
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
      t('Tu pedido solo está en esta pestaña. Recargar la página lo borra. El enlace comparte solo la herramienta.',
        'Your order stays in this tab. Reloading clears it. Sharing the link sends only the tool.'));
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
      review(), splitPanel(), cashPanel(), notesPanel());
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
  const phrasesButton = button('counter-tab', t('Frases', 'Phrases'), () => switchMode(false), 'chat');
  const orderButton = button('counter-tab', t('Armar pedido', 'Build an order'), () => switchMode(true), 'menu');
  function switchMode(build) {
    orderMode = build;
    phrasesButton.setAttribute('aria-pressed', String(!build));
    orderButton.setAttribute('aria-pressed', String(build));
    view.replaceChildren(build ? composer() : phrasebook());
  }
  switchMode(orderMode);
  return el('div', 'counter-tool',
    el('div', 'counter-intro',
      el('div', '', el('h1', 'heading', el('span', 'swash', t('Al pedir', 'At the counter'))),
        el('p', 'lead', t('Úsalo en cualquier puesto, aunque no esté en la guía. Funciona sin internet si dejas la página abierta.',
          'Use this at any stand, even one outside the guide. It works offline while this page stays open.'))),
      el('div', { class: 'counter-tabs', role: 'group', 'aria-label': t('Herramientas', 'Tools') },
        phrasesButton, orderButton)),
    view);
}
