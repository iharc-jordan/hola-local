import { DURATIONS, STATES, localClock, localDate, money, statusOf, projectStand } from './logic.js';
import { art, button, close, dialog, el, icon, label, lang, local, t, title, toast } from './ui.js';
import { applyEdits, playaDay, priceInput, pricePatch, schedulePatch,
  specialLabel, validSchedule, validSpecialHours } from './special.js';

function exportListing(stand, isDemo) {
  const snapshot = { example: isDemo, currency: 'MXN', stand: projectStand(stand) };
  const specialHours = validSpecialHours(stand.specialHours);
  if (specialHours.length) snapshot.specialHours = specialHours;
  const text = JSON.stringify(snapshot, null, 2);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  const filename = (isDemo ? 'ejemplo-' : '') + stand.id.replace(/[^a-z0-9-]/gi, '') + '.json';
  const target = el('a', { href: url, download: filename });
  document.body.append(target);
  target.click();
  target.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const feedback = () => el('p', { class: 'error', role: 'alert' });
const formField = (name, input) => el('label', 'field', name, input);
const errorMessage = () => t('No se pudo guardar. Revisa la conexión e inténtalo de nuevo.',
  'Could not save. Check your connection and try again.');

const fullDate = day => localDate(day + 'T12:00:00Z', lang);
const priceCaption = () => t('Cambiar precio', 'Change price');
const hoursCaption = () => t('Horario especial', 'Special hours');
const passwordCaption = () => t('Cambiar contraseña', 'Change password');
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

export function ownerPage(ctx) {
  const { feed, sandbox, changes, api, commitDemo, reload, link, selectSample, forgetStand } = ctx;
  const frame = el('section', 'owner-area');
  let sampleId = feed.stands.find(s => s.id === ctx.sample)?.id || feed.stands[0]?.id;
  let owner = null;
  let statusDraft = null;
  let operation = 0;
  const active = n => frame.isConnected && operation === n;

  function menuMaker(compact = false) {
    return el('a', { class: compact ? 'text-button' : 'button budget-trigger',
      href: './menu.html?lang=' + (lang === 'en' ? 'en' : 'es'), target: '_blank', rel: 'noopener noreferrer' },
    icon('menu'), t('Crear mi menú gratis', 'Make a free menu'), icon('up',16));
  }

  function showLogin(error = '') {
    const email = el('input', { type: 'email', required: true, autocomplete: 'username',
      autocapitalize: 'off', spellcheck: 'false', maxlength: 254 });
    const password = el('input', { type: 'password', required: true, autocomplete: 'current-password' });
    const info = feedback();
    info.textContent = error;
    const enter = el('button', { type: 'submit', class: 'button primary' }, t('Entrar', 'Sign in'));
    const form = el('form', { class: 'owner-form', method: 'post' },
      formField(t('Correo', 'Email'), email),
      formField(t('Contraseña', 'Password'), password), info, enter);

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (enter.disabled) return;
      enter.disabled = true;
      info.textContent = t('Verificando…', 'Checking…');
      const request = ++operation;
      try {
        const result = await api.login(email.value.trim(), password.value);
        if (!active(request)) return;
        if (!result) throw Error();
        owner = result;
        editor();
      } catch {
        if (!active(request)) return;
        info.textContent = t('No pudimos entrar. Revisa tus datos, la conexión y el acceso de tu negocio.',
          'Could not sign in. Check your details, connection and business access.');
        enter.disabled = false;
      } finally { password.value = ''; }
    });
    frame.replaceChildren(
      el('div', 'entry narrow',
        label('Hola Local · Selvanova'),
        title(t('Mi negocio', 'My business')),
        el('p', 'muted', t('Haz un menú para imprimir o compartir como imagen. Sin registro y sin publicarlo.',
          'Make a menu to print or share as an image. No sign-up or automatic posting.')),
        menuMaker(),
        el('div', 'divider'),
        el('h2', '', t('Actualizar mi ficha', 'Update my listing')),
        el('p', 'muted', t('Entra con la cuenta autorizada para tu negocio.',
          'Sign in with the account approved for your business.')),
        form,
        el('div', 'divider'),
        el('h2', '', t('¿Quieres probar?', 'Want to try it?')),
        el('p', 'muted', t('Cambia un menú de ejemplo en tu teléfono. Puedes explorar sin cuenta.',
          'Try updating a sample menu on your phone without an account.')),
        link({ owner: true, demo: true }, 'button quiet', icon('store'),
          t('Probar con ejemplos', 'Try an example'))));
  }

  async function logout() {
    const request = ++operation;
    try {
      await api.logout();
      if (!active(request)) return;
      owner = null;
      statusDraft = null;
      showLogin();
    } catch {
      toast(t('No pudimos cerrar tu sesión. Vuelve a intentarlo.',
        'Could not sign you out. Please try again.'));
    }
  }

  function confirmWithdrawal(stand) {
    const result = feedback();
    const remove = button('button danger', t('Sí, retirar', 'Yes, unlist'), async () => {
      if (remove.disabled) return;
      remove.disabled = true;
      const request = ++operation;
      try {
        if (sandbox) {
          commitDemo(stand.id, { withdrawn: true });
        } else {
          await api.withdraw(stand.id);
          forgetStand(stand.id);
        }
        if (!active(request)) return;
        close();
        const explanation = sandbox
          ? t('Solo se ocultó el ejemplo en este navegador.', 'This example is hidden only in this browser.')
          : t('Para volver a aparecer tendrás que solicitar una nueva aprobación.',
            'To appear again, you will need a new approval.');
        frame.replaceChildren(el('div', 'entry narrow',
          label(stand.name), title(t('Ficha retirada', 'Listing removed')),
          el('p', 'lead', explanation),
          link({ demo: sandbox }, 'button primary', t('Volver al barrio', 'Back to the neighborhood')),
          sandbox ? resetButton() : null));
        if (!sandbox) await reload();
      } catch {
        if (!active(request)) return;
        remove.disabled = false;
        result.textContent = errorMessage();
      }
    });
    dialog(t('¿Retirar la ficha?', 'Unlist this business?'),
      el('div', 'stack',
        el('strong', '', stand.name),
        el('p', '', sandbox
          ? t('Se ocultará este ejemplo en tu navegador hasta que restablezcas los ejemplos.',
            'This sample will disappear in your browser until you reset the examples.')
          : t('La ficha dejará de ser pública. Los enlaces y códigos QR ya no mostrarán tu negocio. Para volver a aparecer necesitas una nueva aprobación.',
            'The listing will leave the public feed. Links and QR codes will stop showing your business. Returning requires a new approval.')),
        result, button('button quiet', t('Cancelar', 'Cancel'), close), remove));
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

  // Only one confirmed edit can run at a time. Existing live-status drafts
  // stay in memory so changing a price does not publish or erase an open shift.
  function openForm(kind, action, fields, submit, validate, alert = '') {
    const caption = { price: priceCaption, hours: hoursCaption, password: passwordCaption }[kind]();
    const save = el('button', { class: 'button primary', type: 'submit' }, icon('check'), action);
    const errors = feedback();
    errors.textContent = alert;
    const form = el('form', { class: 'owner-form', method: 'post' }, fields, errors, save);
    const sheet = dialog(caption, form);
    const preventClose = event => {
      if (sheet.contains(form) && (event.type === 'cancel' || event.target === sheet)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    const lock = busy => {
      frame.inert = form.inert = busy;
      form.setAttribute('aria-busy', String(busy));
      save.disabled = busy;
      save.replaceChildren(icon('check'), busy ? t('Guardando…', 'Saving…') : action);
      if (sheet.contains(form)) sheet.querySelector('.sheet-header button').disabled = busy;
      for (const type of ['cancel', 'click']) {
        if (busy) sheet.addEventListener(type, preventClose, true);
        else sheet.removeEventListener(type, preventClose, true);
      }
    };
    if (validate) {
      const check = () => {
        if (form.inert) return;
        errors.textContent = '';
        save.disabled = !validate();
      };
      form.addEventListener('input', check);
      form.addEventListener('change', check);
      save.disabled = !validate();
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (save.disabled || form.inert || !form.isConnected) return;
      lock(true);
      const request = ++operation;
      try {
        await submit(request, errors);
      } catch (error) {
        if (!active(request)) return;
        if (error.status === 401 || error.status === 403) {
          if (!sandbox) await api.logout();
          if (!active(request)) return;
          close();
          owner = statusDraft = null;
          showLogin(t('Vuelve a entrar para comprobar tu acceso.', 'Please sign in again to check your access.'));
        } else {
          // A timeout can happen after a write. Never retry the edit on the owner's behalf.
          errors.textContent = t('No pudimos confirmar el cambio. Revisa la conexión y consulta la ficha antes de repetirlo.',
            'We couldn’t confirm the change. Check your connection and listing before trying again.');
        }
      } finally {
        lock(false);
        if (!sheet.open && active(request)) {
          const focus = frame.querySelector('input[type=email]') || frame.querySelector('[data-edit="' + kind + '"]');
          focus?.focus({ preventScroll: true });
        }
      }
    });
    return sheet;
  }

  function editListing(stand, kind, selected, alert) {
    const price = kind === 'price';
    const options = price ? priceFields(stand, selected) : scheduleFields(stand);
    const save = price ? t('Guardar precio', 'Save price') : t('Guardar horario', 'Save hours');
    const context = el('p', 'eyebrow', stand.name + (sandbox ? t(' · Prueba', ' · Practice')
      : t(' · Se publica al guardar', ' · Public when saved')));
    openForm(kind, save, [context, ...options.fields], async request => {
      const values = options.read();
      if (!values) return;
      if (!price && options.dayOpened !== playaDay()) {
        editListing(stand, kind, null, t('Ya cambió la fecha en Playa. Elige el día de nuevo.',
          'It’s a new day in Playa. Select the date again.'));
        return;
      }
      if (sandbox) {
        commitDemo(stand.id, price ? pricePatch(stand, values) : schedulePatch(stand, values));
      } else {
        try {
          const updated = price ? await api.setItemPrice(stand.id, values)
            : await api.setSpecialHours(stand.id, values);
          if (!active(request)) return;
          if (updated?.id !== stand.id) throw Error('Mismatched business');
          owner = updated;
        } catch (error) {
          if (!price || error.status !== 409) throw error;
          const next = await api.currentOwner();
          if (!active(request)) return;
          if (next?.id !== stand.id) throw error;
          await reload();
          if (!active(request)) return;
          owner = next;
          editor();
          editListing(next, kind, values.item, t('El precio cambió. Revisa la ficha actual antes de guardar.',
            'The price changed. Review the current listing before saving.'));
          return;
        }
        await reload();
      }
      if (!active(request)) return;
      close();
      editor();
      toast(sandbox ? t('Guardado solo en este navegador', 'Saved in this browser only')
        : price ? t('Precio actualizado', 'Price updated') : t('Horario actualizado', 'Hours updated'));
    }, options.read, alert);
  }

  function editPassword() {
    if (sandbox || !owner) return;
    const password = autocomplete => el('input', { type: 'password', required: true, autocomplete,
      autocapitalize: 'off', spellcheck: 'false' });
    const current = password('current-password');
    const next = password('new-password');
    const confirm = password('new-password');
    const wipe = () => { current.value = next.value = confirm.value = ''; };
    const prompt = t('Usa al menos 12 caracteres. Al guardar tendrás que volver a entrar.',
      'Use at least 12 characters. You’ll sign in again after saving.');
    const fields = [el('small', 'muted', prompt),
      formField(t('Contraseña actual', 'Current password'), current),
      formField(t('Nueva contraseña', 'New password'), next),
      formField(t('Repite la contraseña nueva', 'Repeat new password'), confirm)];
    const sheet = openForm('password', t('Guardar contraseña', 'Save password'), fields, async (request, errors) => {
      if (Array.from(next.value).length < api.PASSWORD_MIN || next.value === current.value) {
        errors.textContent = t('Elige una contraseña distinta con al menos 12 caracteres.',
          'Choose a different password with at least 12 characters.');
        return;
      }
      if (next.value !== confirm.value) {
        errors.textContent = t('Las contraseñas nuevas no coinciden.', 'The new passwords do not match.');
        return;
      }
      try {
        const pending = api.changePassword(current.value, next.value);
        wipe();
        await pending;
        if (!active(request)) return;
        close();
        owner = statusDraft = null;
        showLogin();
        toast(t('Contraseña actualizada. Entra con la nueva.', 'Password changed. Sign in with your new one.'));
      } catch (error) {
        wipe();
        if (error.status === 401 || error.status === 403) throw error;
        errors.textContent = t('No pudimos confirmar el cambio. Revisa la contraseña actual y la nueva.',
          'Could not confirm the change. Check your current and new passwords.');
      }
    });
    sheet.addEventListener('close', wipe, { once: true });
  }

  function editor() {
    const source = sandbox ? feed.stands.find(s => s.id === sampleId) : owner;
    if (!source) {
      frame.replaceChildren(el('div', 'entry narrow', title(t('Sin ejemplos', 'No examples')),
        sandbox ? resetButton() : button('button quiet', t('Cerrar sesión', 'Sign out'), logout)));
      return;
    }
    const change = sandbox ? changes.get(source.id) : null;
    const edited = sandbox ? applyEdits(source, change) : source;
    const stand = STATES.includes(change?.status) && Array.isArray(change.unavailable)
      ? { ...edited, status: change.status, until: change.until, updatedAt: change.updatedAt,
        unavailable: change.unavailable.filter(id => source.items.some(i => i.id === id)) }
      : edited;
    const removed = !!change?.withdrawn;
    const status = statusOf({ ...stand, specialHours: [] }, { demo: sandbox, offline: false });
    const values = statusDraft || {
      status: status.state === 'unknown' ? 'open' : status.state,
      unavailable: new Set(status.unavailable), minutes: 120
    };
    statusDraft = values;
    const brief = el('div', 'owner-intro',
      label(sandbox ? t('Modo de prueba', 'Practice mode') : t('Mi negocio', 'My business')),
      title(stand.name),
      sandbox
        ? el('p', 'muted', t('Los cambios solo se ven en este navegador. No se publican.',
          'Only this browser shows these changes. Nothing is published.'))
        : el('p', 'muted', t('Menú confirmado el ', 'Menu confirmed on ') + localDate(stand.verifiedAt, lang)));
    if (sandbox) {
      const select = el('select', { 'aria-label': t('Ejemplo', 'Example') },
        feed.stands.map(s => el('option', { value: s.id, selected: s.id === sampleId }, s.name)));
      select.addEventListener('change', () => {
        sampleId = select.value;
        selectSample(sampleId);
        statusDraft = null;
        editor();
        frame.querySelector('select')?.focus({ preventScroll: true });
      });
      brief.append(select);
    }
    const preview = el('div', 'preview-row', art(stand),
      el('div', '', !removed && el('small', 'muted', t('Estado en vivo', 'Live status')),
        el('strong', '', removed ? t('Ficha retirada', 'Listing removed') : stateNames()[status.state]),
        status.checked && !removed && el('p', 'muted', t('Hasta las ', 'Until ') + localClock(status.until)),
        !removed && link({ stand: stand.id, demo: sandbox }, 'text-button', t('Ver ficha', 'View listing'), icon('up', 16))));
    brief.append(preview, menuMaker(true), sandbox ? resetButton() : button('button quiet', t('Cerrar sesión', 'Sign out'), logout));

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
      sandbox ? t('Guardar prueba', 'Save preview') : t('Publicar estado', 'Publish update'));
    const errors = feedback();
    const form = el('form', 'owner-form',
      stateList, inventory,
      formField(t('Mostrar durante', 'Show for'), duration),
      el('small', 'muted', t('Después se borran los avisos de apertura y de productos agotados. El menú sigue visible.',
        'Availability and sold-out notices expire after this time. Your menu stays visible.')),
      errors, save);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      const request = ++operation;
      const allGone = values.status === 'open' && stand.items.length > 0 &&
        stand.items.every(item => values.unavailable.has(item.id));
      const state = allGone ? 'sold_out' : values.status;
      const payload = { status: state, minutes: values.minutes,
        unavailable: state === 'open' ? Array.from(values.unavailable) : [] };
      errors.textContent = '';
      frame.inert = form.inert = true;
      frame.setAttribute('aria-busy', 'true');
      try {
        if (sandbox) {
          const now = Date.now();
          commitDemo(stand.id, { status: payload.status, updatedAt: new Date(now).toISOString(),
            until: new Date(now + payload.minutes * 60_000).toISOString(), unavailable: payload.unavailable });
        } else {
          const updated = await api.updateStand(stand.id, payload);
          if (!updated || updated.id !== stand.id) throw Error();
          owner = updated;
          await reload();
        }
        if (!active(request)) return;
        statusDraft = null;
        editor();
        toast(sandbox ? t('Guardado solo en este navegador', 'Saved in this browser only')
          : t('Estado publicado', 'Update published'));
        frame.querySelector('.preview-row')?.scrollIntoView({ block: 'nearest' });
      } catch {
        if (!active(request)) return;
        errors.textContent = errorMessage();
        save.disabled = false;
      } finally {
        frame.removeAttribute('aria-busy');
        frame.inert = form.inert = false;
      }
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
        !sandbox && button('text-button', passwordCaption(), editPassword, 'edit',
          { 'data-edit': 'password', 'aria-haspopup': 'dialog' }),
        button('text-button', t('Descargar mi ficha en JSON', 'Download my listing as JSON'),
          () => exportListing(stand, sandbox), 'download'),
        button('text-button caution', t('Retirar ficha', 'Unlist business'), () => confirmWithdrawal(stand))));
    frame.replaceChildren(brief, controls);
  }

  function stateNames() {
    return {
      open: t('Abierto', 'Open'), closed: t('Cerrado', 'Closed'),
      sold_out: t('Agotado', 'Sold out'), rain: t('Pausa por lluvia', 'Rain break'),
      unknown: t('Sin confirmar', 'Unconfirmed')
    };
  }

  if (sandbox) editor();
  else {
    const request = ++operation;
    frame.append(el('p', 'lead', t('Cargando…', 'Loading…')));
    Promise.resolve().then(async () => {
      try {
        owner = await api.currentOwner();
        if (!active(request)) return;
        if (owner) editor();
        else showLogin();
      } catch {
        if (active(request)) showLogin(t('No pudimos verificar tu sesión.', 'Could not verify your session.'));
      }
    });
  }
  return frame;
}
