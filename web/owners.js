import { DURATIONS, STATES, localClock, localDate, money, statusOf, projectStand, simulated } from './logic.js';
import { art, button, close, dialog, el, icon, label, lang, local, t, title, toast } from './ui.js';
import { playaDay, priceInput, pricePatch, schedulePatch,
  specialLabel, validSchedule, validSpecialHours } from './special.js';

function exportListing(stand) {
  const snapshot = { example: true, currency: 'MXN', stand: projectStand(stand) };
  const specialHours = validSpecialHours(stand.specialHours);
  if (specialHours.length) snapshot.specialHours = specialHours;
  const text = JSON.stringify(snapshot, null, 2);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  const filename = 'ejemplo-' + stand.id.replace(/[^a-z0-9-]/gi, '') + '.json';
  const target = el('a', { href: url, download: filename });
  document.body.append(target);
  target.click();
  target.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const feedback = () => el('p', { class: 'error', role: 'alert' });
const formField = (name, input) => el('label', 'field', name, input);

const fullDate = day => localDate(day + 'T12:00:00Z', lang);
const priceCaption = () => t('Cambiar precio', 'Change price');
const hoursCaption = () => t('Horario especial', 'Special hours');
const previewArea = () => el('div', { class: 'changed-quote', 'aria-live': 'polite', 'aria-atomic': 'true' });

function priceFields(stand, selected) {
  const item = el('select', {}, stand.items.map(i =>
    el('option', { value: i.id, selected: selected === i.id }, local(i.name))));
  const amount = el('input', { type: 'text', required: true, inputmode: 'numeric', autocomplete: 'off' });
  const preview = previewArea();
  item.addEventListener('change', () => { amount.value = ''; });
  return {
    fields: [
      formField(stand.kind === 'laundry' ? t('Servicio', 'Service') : t('Artículo', 'Item'), item),
      formField(t('Nuevo precio', 'New price'), el('span', 'money-input',
        el('span', { 'aria-hidden': true }, '$'), amount, el('span', '', 'MXN'))),
      preview
    ],
    read() {
      const row = stand.items.find(i => i.id === item.value);
      if (!row) return null;
      const price = priceInput(amount.value);
      const changed = price !== null && price !== row.price;
      const invalid = !!amount.value && price === null;
      const old = t('Precio actual ', 'Current price ') + money(row.price) + ' MXN';
      const advice = price === row.price
        ? t('El precio sigue igual.', 'The price is unchanged.')
        : t('Usa pesos enteros de $1 a $999,999.', 'Use whole pesos from $1 to $999,999.');
      amount.setAttribute('aria-invalid', String(invalid));
      preview.replaceChildren(el('span', 'muted', old),
        changed ? el('strong', '', local(row.name) + ' · ' + money(price) + ' MXN')
          : el('small', invalid ? 'error' : 'muted', advice));
      return changed ? { item: row.id, expected: row.price, price } : null;
    }
  };
}

function scheduleFields(stand) {
  const now = Date.now();
  const special = validSpecialHours(stand.specialHours, now);
  const dates = [playaDay(now), playaDay(now, 1)];
  const day = el('select', {}, dates.map((date, i) => el('option', { value: date },
    (i ? t('Mañana', 'Tomorrow') : t('Hoy', 'Today')) + ' · ' + fullDate(date))));
  const mode = el('select', {},
    el('option', { value: 'clear' }, t('Usar horario habitual', 'Use regular hours')),
    el('option', { value: 'hours' }, t('Cambiar las horas', 'Set different hours')),
    el('option', { value: 'closed' }, t('Cerrado todo el día', 'Closed all day')));
  const opens = el('input', { type: 'time', step: 60 });
  const closes = el('input', { type: 'time', step: 60 });
  const times = el('div', 'radio-grid', formField(t('Abre', 'Opens'), opens),
    formField(t('Cierra', 'Closes'), closes));
  const preview = previewArea();
  const saved = () => special.find(e => e.day === day.value);
  function setDay() {
    const entry = saved();
    mode.value = entry?.mode || 'clear';
    opens.value = entry?.opens || '';
    closes.value = entry?.closes || '';
  }
  setDay();
  day.addEventListener('change', setDay);
  return {
    fields: [
      el('small', 'muted', t('Solo para la fecha elegida. El estado en vivo tiene prioridad hasta que venza. Puedes cambiarlo por separado.',
        'For this date only. Live updates take priority until they expire. You can change them separately.')),
      formField(t('Fecha en Playa del Carmen', 'Date in Playa del Carmen'), day),
      formField(t('Horario', 'Schedule'), mode), times, preview
    ],
    dayOpened: dates[0],
    read() {
      const hours = mode.value === 'hours';
      times.hidden = !hours;
      opens.disabled = closes.disabled = !hours;
      const entry = { day: day.value, mode: mode.value,
        opens: hours ? opens.value : null, closes: hours ? closes.value : null };
      const before = saved();
      const regular = local(stand.hours);
      const current = before ? specialLabel(before, lang) : regular;
      const same = hours && !!opens.value && opens.value === closes.value;
      closes.setAttribute('aria-invalid', String(same));
      const valid = validSchedule(entry, now);
      const changed = entry.mode !== (before?.mode || 'clear') ||
        (hours && (entry.opens !== before?.opens || entry.closes !== before?.closes));
      preview.replaceChildren(el('span', 'muted', t('Actual · ', 'Current · ') + current));
      if (same) preview.append(el('small', 'error', t('La apertura y el cierre deben ser distintos.',
        'Opening and closing times must differ.')));
      else if (!valid) preview.append(el('small', 'muted', t('Indica las dos horas en horario de Playa.',
        'Enter both times in Playa del Carmen time.')));
      else if (changed) preview.append(el('strong', '', fullDate(day.value) + ' · ' +
        (entry.mode === 'clear' ? regular : specialLabel(entry, lang))));
      if (hours && valid && entry.opens > entry.closes) {
        preview.append(el('small', 'muted', t('El cierre es al día siguiente.', 'Closing is the following day.')));
      }
      return valid && changed ? entry : null;
    }
  };
}

// This page is a local practice space. The public guide never collects owner credentials.
export function ownerPage({ feed, changes, sample, selectSample, commitDemo, link, managementLink }) {
  const frame = el('section', 'owner-area');
  const manager = () => managementLink('text-button', icon('store'),
    t('Gestionar mi negocio', 'Manage my business'));
  if (!feed.demo || !feed.stands.length || feed.stands.some(s => !s.id.startsWith('demo-'))) {
    frame.append(manager());
    return frame;
  }
  let sampleId = feed.stands.find(s => s.id === sample)?.id || feed.stands[0].id;
  let statusDraft;

  function confirmWithdrawal(stand) {
    dialog(t('¿Retirar el ejemplo?', 'Hide this sample?'), el('div', 'stack',
      el('strong', '', stand.name),
      el('p', '', t('Solo se ocultará en este navegador. Puedes restablecer los ejemplos cuando quieras.',
        'It will be hidden in this browser only. You can restore the examples at any time.')),
      button('button quiet', t('Cancelar', 'Cancel'), close),
      button('button danger', t('Retirar ejemplo', 'Hide sample'), () => {
        commitDemo(stand.id, { withdrawn: true });
        close();
        statusDraft = null;
        frame.replaceChildren(el('div', 'entry narrow', label(stand.name),
          title(t('Ficha retirada', 'Listing removed')),
          el('p', '', t('Solo se ocultó el ejemplo en este navegador.',
            'This example is hidden only in this browser.')),
          link({ demo: true }, 'button primary', t('Volver al barrio', 'Back to the neighborhood')),
          resetButton()));
      })));
  }

  function resetButton() {
    return button('button quiet', t('Restablecer ejemplos', 'Reset examples'), () => {
      commitDemo(null);
      sampleId = feed.stands[0]?.id;
      selectSample(sampleId);
      statusDraft = null;
      editor();
      toast(t('Ejemplos restablecidos', 'Examples restored'));
    }, 'refresh');
  }

  function editListing(stand, kind, warning = '') {
    const price = kind === 'price';
    const options = price ? priceFields(stand) : scheduleFields(stand);
    const save = el('button', { type: 'submit', class: 'button primary' }, icon('check'),
      price ? t('Guardar precio de prueba', 'Save sample price') : t('Guardar horario de prueba', 'Save sample hours'));
    const errors = feedback();
    errors.textContent = warning;
    const form = el('form', 'owner-form', label(t('Modo de prueba', 'Practice mode')), options.fields, errors, save);
    function check() {
      errors.textContent = '';
      save.disabled = !options.read();
    }
    form.addEventListener('change', check);
    form.addEventListener('input', check);
    save.disabled = !options.read();
    form.addEventListener('submit', event => {
      event.preventDefault();
      const values = options.read();
      if (!values || save.disabled) return;
      if (!price && options.dayOpened !== playaDay()) {
        editListing(stand, kind, t('Ya cambió la fecha en Playa. Elige el día de nuevo.',
          'It’s a new day in Playa. Select the date again.'));
        return;
      }
      commitDemo(stand.id, price ? pricePatch(stand, values) : schedulePatch(stand, values));
      close();
      editor();
      frame.querySelector('[data-edit="' + kind + '"]')?.focus({ preventScroll: true });
      toast(t('Guardado solo en este navegador', 'Saved in this browser only'));
    });
    dialog(price ? priceCaption() : hoursCaption(), form);
  }

  function editor() {
    const source = feed.stands.find(s => s.id === sampleId);
    const removed = !!changes.get(source.id)?.withdrawn;
    const stand = simulated({ demo: true, stands: [source] }, changes).stands[0] || source;
    const status = statusOf({ ...stand, specialHours: [] }, { demo: true, offline: false });
    const values = statusDraft || {
      status: status.state === 'unknown' ? 'open' : status.state,
      unavailable: new Set(status.unavailable), minutes: 120
    };
    statusDraft = values;
    const select = el('select', { 'aria-label': t('Ejemplo', 'Example') },
      feed.stands.map(s => el('option', { value: s.id, selected: s.id === sampleId }, s.name)));
    select.addEventListener('change', () => {
      sampleId = select.value;
      selectSample(sampleId);
      statusDraft = null;
      editor();
      frame.querySelector('select')?.focus({ preventScroll: true });
    });
    const brief = el('div', 'owner-intro', label(t('Modo de prueba', 'Practice mode')),
      title(stand.name),
      el('p', 'muted', t('Los cambios solo se ven en este navegador. No se publican.',
        'Only this browser shows these changes. Nothing is published.')), select);
    const preview = el('div', 'preview-row', art(stand),
      el('div', '', !removed && el('small', 'muted', t('Estado en vivo', 'Live status')),
        el('strong', '', removed ? t('Ficha retirada', 'Listing removed') : stateNames()[status.state]),
        status.checked && !removed && el('p', 'muted', t('Hasta las ', 'Until ') + localClock(status.until)),
        !removed && link({ stand: stand.id, demo: true }, 'text-button', t('Ver ficha', 'View listing'), icon('up', 16))));
    brief.append(preview, resetButton(), manager(),
      el('a', { class: 'text-button', href: './menu.html?lang=' + lang, target: '_blank', rel: 'noopener noreferrer' },
        icon('menu'), t('Crear mi menú gratis', 'Make a free menu'), icon('up', 16)));

    if (removed) {
      frame.replaceChildren(brief, el('div', 'empty', title(t('Ejemplo retirado', 'Sample removed'), 'h2'),
        el('p', '', t('Prueba otro negocio o restablece todos los ejemplos.',
          'Try another business or reset the examples.'))));
      return;
    }

    const stateList = el('fieldset', 'radio-grid', el('legend', '', t('¿Cómo estás hoy?', 'How are things today?')));
    const inventory = el('fieldset', 'inventory',
      el('legend', '', t('Marca lo que se agotó', 'Mark sold-out items')),
      stand.items.map(item => {
        const input = el('input', { type: 'checkbox', checked: values.unavailable.has(item.id) });
        input.addEventListener('change', () => {
          if (input.checked) values.unavailable.add(item.id);
          else values.unavailable.delete(item.id);
        });
        return el('label', 'item-check', input, el('span', '', local(item.name)), money(item.price));
      }));
    const symbols = ['sun', 'menu', 'rain', 'moon'];
    function showInventory() { inventory.hidden = values.status !== 'open'; }
    for (const [index, state] of STATES.entries()) {
      const control = el('input', { type: 'radio', name: 'stand-state', value: state,
        checked: values.status === state });
      control.addEventListener('change', () => {
        values.status = state;
        showInventory();
      });
      stateList.append(el('label', 'state-choice', control,
        el('span', '', icon(symbols[index]), stateNames()[state])));
    }
    showInventory();
    const duration = el('select', {}, DURATIONS.map(n =>
      el('option', { value: n, selected: n === values.minutes },
        n < 60 ? n + ' min' : n / 60 + ' h')));
    duration.addEventListener('change', () => { values.minutes = Number(duration.value); });
    const save = el('button', { class: 'button primary', type: 'submit' }, icon('check'),
      t('Guardar prueba', 'Save preview'));
    const form = el('form', 'owner-form', stateList, inventory,
      formField(t('Mostrar durante', 'Show for'), duration),
      el('small', 'muted', t('Después se borran los avisos de apertura y de productos agotados. El menú sigue visible.',
        'Availability and sold-out notices expire after this time. Your menu stays visible.')), save);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const allGone = values.status === 'open' && stand.items.length &&
        stand.items.every(item => values.unavailable.has(item.id));
      const state = allGone ? 'sold_out' : values.status;
      const now = Date.now();
      commitDemo(stand.id, { status: state, updatedAt: new Date(now).toISOString(),
        until: new Date(now + values.minutes * 60_000).toISOString(),
        unavailable: state === 'open' ? [...values.unavailable] : [] });
      statusDraft = null;
      editor();
      toast(t('Guardado solo en este navegador', 'Saved in this browser only'));
      frame.querySelector('.preview-row')?.scrollIntoView({ block: 'nearest' });
    });
    const hours = validSpecialHours(stand.specialHours);
    const shortcuts = el('div', 'stack',
      el('div', { class: 'actions', role: 'group', 'aria-label': t('Editar ficha', 'Edit listing') },
        button('button quiet', priceCaption(), () => editListing(stand, 'price'), 'cash',
          { 'data-edit': 'price', 'aria-haspopup': 'dialog' }),
        button('button quiet', hoursCaption(), () => editListing(stand, 'hours'), 'clock',
          { 'data-edit': 'hours', 'aria-haspopup': 'dialog' })),
      hours.length > 0 && el('div', 'changed-quote', label(hoursCaption()),
        hours.map(e => el('small', '', fullDate(e.day) + ' · ' + specialLabel(e, lang)))));
    const controls = el('div', 'control-column', shortcuts, el('div', 'divider'), form,
      el('div', 'owner-tools',
        button('text-button', t('Descargar ejemplo en JSON', 'Download sample as JSON'),
          () => exportListing(stand), 'download'),
        button('text-button caution', t('Retirar ejemplo', 'Hide sample'), () => confirmWithdrawal(stand))));
    frame.replaceChildren(brief, controls);
  }

  function stateNames() {
    return {
      open: t('Abierto', 'Open'), closed: t('Cerrado', 'Closed'),
      sold_out: t('Agotado', 'Sold out'), rain: t('Pausa por lluvia', 'Rain break'),
      unknown: t('Sin confirmar', 'Unconfirmed')
    };
  }

  editor();
  return frame;
}
