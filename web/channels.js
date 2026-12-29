import { cleanDelivery } from './delivery.js';

const services = { uberEats: 'Uber Eats', rappi: 'Rappi' };
const providers = Object.keys(services);
const allowed = kind => kind === 'food' || kind === 'treat';
const defaults = { uberEats: null, rappi: null };
const bilingual = language => (es, en) => language === 'en' ? en : es;

// Fictional storefronts for the local rehearsal. They are never rendered as links.
export const practiceExamples = Object.freeze({
  uberEats: 'https://www.ubereats.com/mx/store/ejemplo-hola-local/HolaLocalEjemplo0000',
  rappi: 'https://www.rappi.com.mx/restaurantes/000000000000000-ejemplo-hola-local'
});

export function practiceLinks(fields) {
  return providers.map(kind => {
    const value = fields?.[kind] ?? '';
    const address = cleanDelivery(value, kind);
    const empty = typeof value === 'string' && !value.trim();
    return { kind, address, invalid: !empty && !address, stripped: !!address && /[?#]/.test(value) };
  });
}

// Return only the two public addresses. Remove-only edits must also work
// when a business is hidden or has changed to a non-restaurant category.
export function channelChanges(saved, fields, canPublish) {
  const next = { ...defaults };
  const invalid = [], changed = [];
  for (const key of providers) {
    const old = cleanDelivery(saved?.[key], key);
    const value = fields?.[key];
    const blank = value === null || (typeof value === 'string' && !value.trim());
    const url = cleanDelivery(value, key);
    if ((!blank && !url) || (url && !canPublish && url !== old)) {
      invalid.push(key);
      continue;
    }
    next[key] = url;
    if (url !== old || (!!saved?.[key] && !old)) changed.push(key);
  }
  return { next, invalid, changed, needsConsent: changed.some(key => next[key] !== null) };
}

// Construct a public URL from the listing ID and language only. Never share
// management routes, QR activation tokens, or unsaved links from this form.
export function publicOrderLink(profile, publicUrl, lang, origin = globalThis.location?.origin) {
  const id = profile?.id;
  if (publicUrl === null || profile?.practice || (profile?.state && profile.state !== 'active') ||
      typeof id !== 'string' || !/^(?!demo-)[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return null;
  try {
    const page = new URL(publicUrl ?? (origin + '/?stand=' + id));
    if (page.protocol !== 'https:' || page.username || page.password || page.pathname !== '/' ||
        page.searchParams.get('stand') !== id ||
        (page.origin !== origin && page.origin !== 'https://hola-local-playa.vercel.app')) return null;
    return page.origin + '/?stand=' + id + '&lang=' + (lang === 'en' ? 'en' : 'es');
  } catch { return null; }
}

export function orderText(profile, mode, language) {
  const t = bilingual(language);
  const service = profile?.kind === 'laundry';
  if (mode === 'availability') return t(
    '¡Hola! ¿Qué necesitas y para qué hora? Te confirmo la disponibilidad y el total por aquí.',
    'Hi! What do you need and for what time? I’ll confirm availability and the total here.');
  if (mode === 'ready') return t(
    '¡Hola! Ya está listo tu pedido. ¿A qué hora pasas a recogerlo?',
    'Hi! Your order is ready for pickup. What time will you be here?');
  if (mode === 'unavailable') return t(
    'Gracias por escribir. Por ahora no está disponible. ¿Te puedo sugerir otra opción?',
    'Thanks for reaching out. That’s unavailable at the moment. Can I suggest another option?');
  if (service) return t(
    'Hola, ¿tienen disponibilidad? ¿Me confirma el total y cuándo podría recoger mi ropa?',
    'Hi, do you have availability? Could you confirm the total and when I can pick up my laundry?');
  const first = profile?.items?.[0]?.name;
  const item = first?.[language] || first?.es;
  return [t('Hola, ¿puedo hacer un pedido para recoger?', 'Hi, can I place an order for pickup?'),
    item && '1 × ' + item,
    t('¿Me confirma el total y a qué hora podría pasar? ¡Gracias!',
      'Could you confirm the total and pickup time? Thanks!')].filter(Boolean).join('\n');
}

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (typeof attrs === 'string') node.className = attrs;
  else for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}
const hook = key => ({ 'data-ch': key });
function button(key, title, action, cls = 'ch-soft') {
  const control = el('button', { ...hook(key), type: 'button', class: 'ch-button ' + cls }, title);
  control.addEventListener('click', action);
  return control;
}
const sub = text => el('p', 'ch-description', text);
const alert = () => el('p', { class: 'ch-error', role: 'alert' });

function linkInput(key, kind) {
  return el('input', { type: 'text', ...hook(key), inputmode: 'url', spellcheck: 'false',
    autocapitalize: 'none', autocorrect: 'off', autocomplete: 'off', translate: 'no',
    placeholder: kind === 'uberEats' ? 'https://www.ubereats.com/mx/store/…' :
      'https://www.rappi.com.mx/restaurantes/…' });
}

// This panel deliberately has no form, URLs to follow, storage, profile
// fields or save callback. Its only output is a local illustration.
function practicePanel(t) {
  const inputs = new Map();
  const preview = el('div', { ...hook('practice-preview'), class: 'ch-mock-links', role: 'status',
    'aria-atomic': 'true' });
  const example = button('practice-example', t('Usar ejemplo ficticio', 'Try fictional example'),
    () => replace(practiceExamples), 'ch-primary');
  const clear = button('practice-clear', t('Borrar todo', 'Clear both'), () => {
    replace(defaults);
    example.focus({ preventScroll: true });
  }, 'ch-remove');
  const panel = el('section', { ...hook('practice'), class: 'ch-panel ch-practice' },
    el('div', 'ch-panel-heading', el('h2', '', t('Prueba de entrega', 'Try delivery links')),
      el('span', 'ch-pill', t('Solo práctica', 'Practice only'))),
    sub(t('Usa el ejemplo o pega el enlace completo de un restaurante. Revisamos el formato en este dispositivo. Nada se abre, se envía ni se guarda.',
      'Try the example or paste a full restaurant link. This checks the format on this device. Nothing opens, gets sent or is saved.')),
    el('div', 'ch-row ch-practice-controls', example, clear));

  let lastShown;
  function render(changed = null, normalize = false) {
    const links = practiceLinks(Object.fromEntries([...inputs].map(([kind, field]) => [kind, field.input.value])));
    let filled = false;
    for (const { kind, address, invalid, stripped } of links) {
      const field = inputs.get(kind);
      const { input, feedback, remove } = field;
      if (changed === kind || !changed) field.cleaned = stripped || (normalize && field.cleaned && !!address);
      if (address && (normalize || stripped)) input.value = address;
      if (invalid && /[?#]/.test(input.value)) input.value = input.value.split(/[?#]/, 1)[0];
      const present = !!input.value;
      if (present) filled = true;
      remove.hidden = !present;
      input.setAttribute('aria-invalid', String(invalid));
      feedback.classList.toggle('ch-invalid', invalid);
      const info = invalid ? (kind === 'uberEats' ?
        t('Usa la página del restaurante en Uber Eats. Los enlaces de viajes o cortos no sirven.',
          'Use a full Uber Eats restaurant URL. Ride and short links won’t work.') :
        t('Usa la página completa del restaurante en rappi.com.mx.',
          'Use the full restaurant page on rappi.com.mx.')) :
        address ? (field.cleaned ? t('Formato válido. Se quitaron los parámetros del enlace.',
          'Valid format. Link parameters removed.') : t('Formato válido', 'Valid format')) :
          t('Sin enlace', 'No link');
      if (info !== feedback.textContent) feedback.textContent = info;
    }
    clear.disabled = !filled;
    const shown = links.filter(({ address }) => address).map(({ kind }) => kind);
    if (lastShown === shown.join(',')) return;
    lastShown = shown.join(',');
    preview.replaceChildren(...(shown.length ? shown.map(kind =>
      el('span', { ...hook('preview-' + kind), class: 'ch-mock-button', translate: 'no' }, services[kind])) :
      [sub(t('Sin enlaces válidos no aparecerían botones de entrega.',
        'No delivery buttons would appear without a valid link.'))]));
  }
  function replace(values) {
    for (const [kind, field] of inputs) field.input.value = values[kind] || '';
    render();
  }
  for (const kind of providers) {
    const input = linkInput('practice-' + kind, kind);
    const feedback = el('p', { class: 'ch-feedback', id: 'ch-practice-info-' + kind, role: 'status' });
    input.setAttribute('aria-describedby', feedback.id);
    const remove = button('practice-remove-' + kind, t('Quitar', 'Remove'), () => {
      input.value = '';
      render(kind);
      input.focus({ preventScroll: true });
    }, 'ch-remove');
    remove.setAttribute('aria-label', t('Quitar ', 'Remove ') + services[kind]);
    inputs.set(kind, { input, feedback, remove });
    input.addEventListener('input', () => render(kind));
    input.addEventListener('change', () => render(kind, true));
    panel.append(el('div', 'ch-provider', el('label', 'ch-url', el('strong', '', services[kind]), input),
      el('div', 'ch-practice-info', feedback, remove)));
  }
  panel.append(el('div', 'ch-mock',
    el('h3', '', t('Vista del cliente', 'Customer preview')),
    sub(t('Así se verían los botones. Aquí están inactivos.', 'These sample buttons are inactive.')),
    preview),
  sub(t('La prueba no verifica que exista una tienda. Cada app gestiona sus propios precios, pedidos y disponibilidad.',
    'This test can’t verify that a store exists. Each app manages its own prices, orders and availability.')));
  render();
  return panel;
}

export function channelsDesk({ lang, profile, channels, publicUrl, practice = false, onSave, onBack, onEdit }) {
  const t = bilingual(lang);
  const restaurant = allowed(profile.kind);
  const rehearsal = !!(practice || profile.practice);
  const active = !rehearsal && !!publicOrderLink(profile, publicUrl, lang);
  const canPublish = active && restaurant;
  const number = typeof profile.whatsapp === 'string' && /^[1-9]\d{7,14}$/.test(profile.whatsapp)
    ? '+' + profile.whatsapp : '';
  let saved = rehearsal ? defaults : channels || defaults;
  let dirty = false;
  let busy = false;
  const page = el('section', { class: 'ch-desk', lang: t('es-MX', 'en') });
  // The account and language buttons live outside this view.
  page.hasUnsavedChanges = () => dirty;
  const pageError = alert();
  const caution = el('div', { class: 'ch-leave', role: 'alert' });

  async function visit(action, discard = false) {
    if (busy) return;
    if (dirty && !discard) {
      const stay = button('stay', t('Seguir editando', 'Keep editing'), () => {
        caution.replaceChildren();
        const field = page.querySelector('input[aria-invalid="true"]') ??
          page.querySelector('.ch-provider:not([hidden]) input');
        field?.focus();
      });
      caution.replaceChildren(el('strong', '', t('Tienes cambios sin guardar.', 'You have unsaved changes.')),
        el('div', 'ch-row', stay, button('leave', t('Salir sin guardar', 'Leave without saving'),
          () => visit(action, true), 'ch-danger')));
      stay.focus();
      return;
    }
    try { await action(); }
    catch {
      pageError.textContent = t('No se pudo abrir la sección. Inténtalo de nuevo.',
        'Couldn’t open this section. Please try again.');
      pageError.scrollIntoView({ block: 'nearest' });
    }
  }

  function deliveryForm() {
    const form = el('form', { class: 'ch-panel ch-delivery', autocomplete: 'off', novalidate: '' },
      el('div', 'ch-panel-heading', el('h2', '', t('A domicilio', 'Delivery')),
        el('span', 'ch-pill', t('Opcional', 'Optional'))),
      sub(canPublish ? t('Pega el enlace de tu restaurante, no uno de viajes ni un enlace corto. Abre cada página para comprobar la dirección.',
        'Paste your restaurant’s full link. Ride links and short links won’t work. Open each page to check the address.') :
        t('Mientras la ficha no esté publicada como negocio de comida, solo puedes quitar enlaces.',
          'Until your listing is public as a food business, you can only remove links.')));
    const confirm = el('input', { ...hook('confirm'), type: 'checkbox', autocomplete: 'off' });
    const consent = el('label', 'ch-confirm', confirm,
      t('Confirmo que los enlaces corresponden a mi negocio y tengo permiso para publicarlos.',
        'These links belong to my business and I have permission to publish them.'));
    const error = alert();
    const result = el('p', { role: 'status', class: 'ch-result' });
    const save = el('button', { ...hook('save'), type: 'submit', class: 'ch-button ch-primary' });
    const fields = new Map();
    let accepted;
    let conflict = false;
    for (const kind of providers) {
      const name = services[kind];
      const input = linkInput(kind, kind);
      input.value = cleanDelivery(saved[kind], kind) || '';
      input.readOnly = !canPublish;
      const fieldLabel = el('label', 'ch-url', el('strong', '', name), input);
      const feedback = el('p', { class: 'ch-feedback', id: 'ch-info-' + kind, role: 'status' });
      input.setAttribute('aria-describedby', feedback.id);
      const review = button('check-' + kind, t('Revisar ↗', 'Check page ↗'), () => {
        const clean = cleanDelivery(input.value, kind);
        if (clean && !busy) window.open(clean, '_blank', 'noopener,noreferrer');
      }, 'ch-link');
      review.setAttribute('aria-label', t('Revisar página de ', 'Check page on ') + name +
        t(' en otra pestaña', ' in a new tab'));
      const remove = button('remove-' + kind, '', () => {
        if (busy) return;
        input.value = input.value ? '' : cleanDelivery(saved[kind], kind) || '';
        edit();
      }, 'ch-remove');
      const row = el('div', 'ch-provider', fieldLabel, feedback,
        el('div', 'ch-row ch-actions', review, remove));
      fields.set(kind, { input, feedback, review, remove, row });
      function edit() {
        const clean = cleanDelivery(input.value, kind);
        // Drop referral codes and private parameters as soon as a pasted link is recognizable.
        if (clean && /[?#]/.test(input.value)) input.value = clean;
        accepted = null;
        confirm.checked = false;
        result.textContent = '';
        if (!conflict) error.textContent = '';
        caution.replaceChildren();
        validate();
      }
      input.addEventListener('input', edit);
      input.addEventListener('change', () => {
        const clean = cleanDelivery(input.value, kind);
        if (clean) input.value = clean;
        edit();
      });
      form.append(row);
    }

    const read = () => channelChanges(saved,
      Object.fromEntries([...fields].map(([key, field]) => [key, field.input.value])), canPublish);
    function validate() {
      const change = read();
      dirty = !!(change.invalid.length || change.changed.length);
      for (const [key, { input, feedback, review, remove, row }] of fields) {
        const url = change.next[key];
        const invalid = change.invalid.includes(key);
        const changed = change.changed.includes(key);
        input.setAttribute('aria-invalid', String(invalid));
        row.hidden = !canPublish && !saved[key];
        const undo = !input.value && !!cleanDelivery(saved[key], key);
        remove.hidden = !input.value && !undo;
        remove.textContent = undo ? t('Deshacer', 'Undo') : t('Quitar', 'Remove');
        remove.setAttribute('aria-label', remove.textContent + ' · ' + services[key]);
        review.hidden = !url || invalid;
        feedback.classList.toggle('ch-invalid', invalid);
        feedback.textContent = invalid ?
          (key === 'uberEats' ? t('Usa el enlace completo de la tienda en ubereats.com.', 'Use the full store URL on ubereats.com.') :
            t('Usa la página del restaurante en rappi.com.mx.', 'Use the restaurant page on rappi.com.mx.')) :
          changed ? (url ? t('Listo para revisar', 'Ready to check') : t('Se quitará al guardar', 'Will be removed when saved')) :
            url ? t('Guardado', 'Saved') : t('Sin enlace', 'No link');
      }
      consent.hidden = !change.needsConsent;
      if (accepted !== JSON.stringify(change.next)) confirm.checked = false;
      save.disabled = busy || conflict || !change.changed.length || !!change.invalid.length ||
        (change.needsConsent && !confirm.checked);
      save.textContent = busy ? t('Guardando…', 'Saving…') :
        change.changed.length && !change.needsConsent ? t('Guardar y quitar enlaces', 'Save and remove links') :
          t('Guardar enlaces', 'Save links');
      return change;
    }
    confirm.addEventListener('change', () => {
      accepted = confirm.checked ? JSON.stringify(read().next) : null;
      validate();
    });
    form.append(consent, error, result, save,
      sub(t('Cada app gestiona sus precios, pedidos y disponibilidad. Las ventas no se registran automáticamente en tu caja.',
        'Each app handles its own prices, orders and availability. Sales don’t sync with your register.')));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !page.isConnected) return;
      const { next } = validate();
      if (save.disabled) return;
      busy = true;
      page.inert = true;
      form.setAttribute('aria-busy', 'true');
      error.textContent = result.textContent = '';
      validate();
      try {
        await onSave(next);
        if (!page.isConnected) return;
        saved = next;
        accepted = null;
        confirm.checked = false;
        for (const [key, field] of fields) field.input.value = next[key] || '';
        result.textContent = t('Enlaces actualizados.', 'Order links updated.');
      } catch (reason) {
        conflict = reason?.status === 409;
        error.textContent = conflict ?
          t('La ficha cambió. Vuelve al panel y abre Pedidos para revisar los datos.',
            'The listing changed. Go back to the dashboard and reopen Order links.') :
          t('No pudimos confirmar el cambio. Revisa la ficha antes de volver a intentarlo.',
            'We couldn’t confirm this change. Check the listing before trying again.');
      } finally {
        busy = false;
        page.inert = false;
        form.removeAttribute('aria-busy');
        validate();
      }
    });
    validate();
    return form;
  }

  function contact() {
    const account = el('section', 'ch-panel ch-contact',
      el('div', 'ch-panel-heading', el('h2', '', 'WhatsApp'),
        !rehearsal && button('edit', number ? t('Editar', 'Edit') : t('Agregar', 'Add'), () => visit(onEdit), 'ch-link')),
      el('strong', 'ch-number', rehearsal ? t('Vista privada', 'Private preview') :
        number || t('Sin número público', 'No public number')),
      sub(rehearsal ? t('Prueba los mensajes de abajo. Esta ficha de práctica es privada y no se puede compartir.',
        'Try the messages below. This practice listing stays private and can’t be shared.') :
        number ? t('Tus clientes abren un borrador. Tú confirmas la disponibilidad, el total y la hora de recogida.',
        'Customers start a draft. You confirm availability, the total and pickup time.') :
        t('Agrega un número en tu ficha para que tus clientes puedan consultarte por WhatsApp.',
          'Add a number to your listing so customers can ask you about orders on WhatsApp.')));
    if (active) {
      account.append(button('share', t('Compartir ficha por WhatsApp ↗', 'Share listing on WhatsApp ↗'), () => {
        if (busy) return;
        const url = publicOrderLink(profile, publicUrl, lang);
        if (!url) return;
        const message = t('Mi negocio en Hola Local', 'My business on Hola Local') + '\n' + url;
        window.open('https://wa.me/?text=' + encodeURIComponent(message), '_blank', 'noopener,noreferrer');
      }, 'ch-soft'),
      sub(t('Se abre un borrador con tu ficha pública. Tú eliges el contacto y decides si lo envías.',
        'Opens a draft with your public listing. You choose the contact and whether to send it.')));
    } else if (!rehearsal) {
      account.append(sub(restaurant ? t('Podrás compartir tu ficha y agregar enlaces de entrega cuando esté publicada.',
        'You can share your listing and add delivery links once it’s public.') :
        t('Podrás compartir tu ficha cuando esté publicada.', 'You can share your listing once it’s public.')));
    }
    return account;
  }

  function messages() {
    const types = {
      preview: t('Consulta de un cliente', 'Customer inquiry'),
      availability: t('Preguntar qué necesita', 'Ask what they need'),
      ready: t('Avisar que ya está listo', 'Ready for pickup'),
      unavailable: t('Ofrecer otra opción', 'Offer an alternative')
    };
    const pick = el('select', { ...hook('template'), 'aria-label': t('Mensaje', 'Message') },
      Object.entries(types).map(([value, label]) => el('option', { value }, label)));
    const display = el('textarea', { ...hook('preview'), readonly: '', rows: 5, spellcheck: 'false',
      translate: 'no', 'aria-label': t('Vista previa privada', 'Private preview') });
    const result = el('p', { role: 'status', class: 'ch-result' });
    let locale = lang === 'en' ? 'en' : 'es';
    const choices = ['es', 'en'].map(code => {
      const option = button('lang-' + code, code.toUpperCase(), () => { locale = code; update(); }, 'ch-lang');
      option.lang = code;
      option.setAttribute('aria-label', code === 'es' ? 'Español' : 'English');
      return option;
    });
    function update() {
      choices.forEach(option => option.setAttribute('aria-pressed', String(option.lang === locale)));
      display.lang = locale === 'es' ? 'es-MX' : 'en';
      display.value = orderText(profile, pick.value, locale);
      display.scrollTop = 0;
      result.textContent = '';
    }
    pick.addEventListener('change', update);
    update();
    const copy = button('copy', t('Copiar texto', 'Copy text'), async () => {
      const original = display.value;
      try {
        await navigator.clipboard.writeText(original);
        if (display.value === original) result.textContent = t('Texto copiado.', 'Text copied.');
      } catch {
        if (display.value !== original) return;
        display.focus();
        display.select();
        result.textContent = t('Usa la opción Copiar de tu dispositivo.', 'Use your device’s Copy action.');
      }
    }, 'ch-soft');
    return el('section', 'ch-panel ch-messages',
      el('div', 'ch-panel-heading', el('h2', '', t('Mensajes', 'Messages')),
        el('div', { class: 'ch-languages', role: 'group', 'aria-label': t('Idioma del mensaje', 'Message language') }, choices)),
      sub(t('Prueba una consulta o copia una respuesta. Aquí no se envía nada.',
        'Preview an inquiry or copy a reply. Nothing is sent here.')),
      pick, display, result, copy);
  }

  const listing = el('div', 'ch-intro',
    button('back', t('← Mi negocio', '← My business'), () => visit(onBack), 'ch-link'),
    el('h1', '', t('Pedidos', 'Order links')), el('p', 'ch-business', profile.name));
  const tools = el('div', 'ch-workspace');
  if (rehearsal && restaurant) {
    tools.append(practicePanel(t), el('div', 'ch-side', contact(), messages()));
  } else if (!rehearsal && (canPublish || providers.some(key => saved[key]))) {
    tools.append(deliveryForm(), el('div', 'ch-side', contact(), messages()));
  } else {
    tools.append(contact(), messages());
  }
  page.append(listing, caution, pageError, tools);
  return page;
}
