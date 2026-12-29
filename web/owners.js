import { DURATIONS, STATES, localClock, localDate, money, statusOf, projectStand } from './logic.js';
import { art, button, close, dialog, el, icon, label, lang, local, t, title, toast } from './ui.js';

function exportListing(stand, isDemo) {
  const snapshot = { example: isDemo, currency: 'MXN', stand: projectStand(stand) };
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

export function ownerPage(ctx) {
  const { feed, sandbox, changes, api, commitDemo, reload, link, selectSample, forgetStand } = ctx;
  const frame = el('section', 'owner-area');
  let sampleId = feed.stands.find(s => s.id === ctx.sample)?.id || feed.stands[0]?.id;
  let owner = null;
  let statusDraft = null;
  let operation = 0;
  const active = n => frame.isConnected && operation === n;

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

  function editor() {
    const source = sandbox ? feed.stands.find(s => s.id === sampleId) : owner;
    if (!source) {
      frame.replaceChildren(el('div', 'entry narrow', title(t('Sin ejemplos', 'No examples')),
        sandbox ? resetButton() : button('button quiet', t('Cerrar sesión', 'Sign out'), logout)));
      return;
    }
    const change = sandbox ? changes.get(source.id) : null;
    const stand = change?.status ? { ...source, ...change } : source;
    const removed = !!change?.withdrawn;
    const status = statusOf(stand, { demo: sandbox, offline: false });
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
      el('div', '', el('strong', '', removed ? t('Ficha retirada', 'Listing removed') : stateNames()[status.state]),
        status.checked && !removed && el('p', 'muted', t('Hasta las ', 'Until ') + localClock(status.until)),
        !removed && link({ stand: stand.id, demo: sandbox }, 'text-button', t('Ver ficha', 'View listing'), icon('up', 16))));
    brief.append(preview, sandbox ? resetButton() : button('button quiet', t('Cerrar sesión', 'Sign out'), logout));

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
      const payload = { status: values.status, minutes: values.minutes,
        unavailable: values.status === 'open' ? Array.from(values.unavailable) : [] };
      errors.textContent = '';
      form.inert = true;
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
        form.inert = false;
      }
    });
    const controls = el('div', 'control-column', form,
      el('div', 'owner-tools',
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
