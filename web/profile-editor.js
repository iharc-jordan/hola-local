// Owner-facing draft editor. This module does not save, submit or publish listings.
// A draft may contain blank fields or an incomplete price. Only validateProfile's
// clean projection is passed to onReview. All DOM text is inserted as text.
const kinds = ['food', 'treat', 'laundry'];
const covers = ['stand', 'tacos', 'corn', 'ice', 'wash'];
const methods = ['cash', 'card', 'transfer'];
const maxItems = 60;
const maxBytes = 65536;
const slug = /^(?!demo-)[a-z0-9][a-z0-9-]{0,63}$/;
const itemSlug = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const unsafeText = /[\p{Cc}\u200b\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u;
const language = lang => (es, en) => lang === 'en' ? en : es;
const text = v => typeof v === 'string' ? v : '';
const pair = (es = '', en = '') => ({ es, en });
// Reopen a copied fallback as an empty translation so changing the Spanish
// wording does not leave yesterday's Spanish text behind on the English card.
const copyPair = value => pair(text(value?.es), value?.en === value?.es ? '' : text(value?.en));
const codepoints = s => [...s].length;
const bytes = s => new TextEncoder().encode(s).byteLength;
const money = pesos => '$' + Number(pesos).toLocaleString('es-MX');
const local = (p, lang) => text(p?.[lang]).trim() || text(p?.es).trim();
const artURL = key => new URL('./art/' + (covers.includes(key) ? key : 'stand') + '.png', import.meta.url).href;

function labels(t) {
  return {
    food: t('Comida', 'Food'), treat: t('Antojos', 'Treats'), laundry: t('Lavandería', 'Laundry'),
    cash: t('Efectivo', 'Cash'), card: t('Tarjeta', 'Card'), transfer: t('Transferencia', 'Bank transfer'),
    stand: t('Puesto', 'Stand'), tacos: 'Tacos', corn: t('Maíz', 'Corn'),
    ice: t('Paletas', 'Ice pops'), wash: t('Ropa', 'Laundry')
  };
}

function neutral(kind) {
  return kind === 'laundry'
    ? { tagline: pair('Servicios y precios', 'Services and prices'), detail: pair('Pregunta por la unidad de cobro.', 'Ask how the service is priced.') }
    : { tagline: pair('Menú y precios', 'Menu and prices'), detail: pair('Pregunta por la porción.', 'Ask about the portion.') };
}

function newId(prefix) {
  const data = crypto.getRandomValues(new Uint8Array(6));
  return prefix + '-' + Array.from(data, n => n.toString(16).padStart(2, '0')).join('');
}

function blankItem() {
  return { id: newId('item'), name: pair(), detail: pair(), price: '', meal: false };
}

export function blankProfile() {
  return {
    id: newId('local'), name: '', kind: 'food', art: 'stand',
    tagline: pair(), landmark: pair(), hours: pair(), payments: [],
    mapsUrl: null, whatsapp: null, items: [blankItem()]
  };
}

// Project by key rather than cloning a public feed row (which includes transient
// status and other fields) or carrying any account metadata through the form.
function editable(p) {
  if (!p) return blankProfile();
  return {
    id: text(p.id), name: text(p.name), kind: text(p.kind), art: text(p.art),
    tagline: copyPair(p.tagline), landmark: copyPair(p.landmark), hours: copyPair(p.hours),
    payments: Array.isArray(p.payments) ? p.payments.filter(k => methods.includes(k)) : [],
    mapsUrl: text(p.mapsUrl) || null, whatsapp: text(p.whatsapp) || null,
    items: Array.isArray(p.items) && p.items.length ? p.items.map(item => ({
      id: text(item?.id), name: copyPair(item?.name), detail: copyPair(item?.detail),
      price: typeof item?.price === 'number' ? item.price : text(item?.price), meal: item?.meal === true
    })) : [blankItem()]
  };
}

function pesos(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 1 && value <= 999999 ? value : null;
  const raw = text(value).trim();
  return /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : null;
}

function publicNumber(value) {
  const raw = text(value).trim();
  if (!/^\+?[\d ().\-\u00a0]+$/.test(raw)) return null;
  const digits = raw.replace(/[+ ().\-\u00a0]/g, '');
  return /^[1-9][0-9]{7,14}$/.test(digits) ? digits : null;
}

// Mirror hola.valid_profile's narrow allowlist and the normalized native URL path.
function publicMap(value) {
  const raw = text(value).trim();
  if (codepoints(raw) > 1024 || unsafeText.test(raw) ||
      !/^https:\/\/(?:maps\.apple\.com\/|maps\.google\.com\/(?:[?]|maps[/?])|(?:www\.)?google\.com\/maps[/?]|maps\.app\.goo\.gl\/)[^\s\\]+$/.test(raw)) return null;
  try {
    const u = new URL(raw);
    if (u.username || u.password || u.port || u.protocol !== 'https:') return null;
    if (u.hostname === 'maps.apple.com' || u.hostname === 'maps.app.goo.gl') return raw;
    if (u.hostname === 'maps.google.com' && u.pathname === '/') return raw;
    return /^\/maps(?:\/|$)/.test(u.pathname) ? raw : null;
  } catch { return null; }
}

// PostgreSQL jsonb::text adds a space after each structural comma and colon.
// Counting separators recursively avoids counting punctuation within a string.
function separators(value) {
  if (!value || typeof value !== 'object') return 0;
  const values = Object.values(value);
  return Math.max(0, values.length - 1) + (Array.isArray(value) ? 0 : values.length)
    + values.reduce((total, v) => total + separators(v), 0);
}

export function validateProfile(raw, lang = 'es') {
  const p = raw ?? {};
  const t = language(lang), defaults = neutral(p.kind);
  const errors = [], used = new Set();
  function error(step, field, message) { errors.push({ step, field, message }); }
  function line(step, field, value, limit, fallback = '', required = true) {
    const clean = text(value).trim();
    if ((value != null && typeof value !== 'string') || unsafeText.test(clean)) {
      error(step, field, t('Usa texto sin caracteres de control.', 'Use plain text without control characters.'));
    } else if (codepoints(clean) > limit) {
      error(step, field, t('Usa hasta ' + limit + ' caracteres.', 'Use up to ' + limit + ' characters.'));
    } else if (!clean && !fallback && required) {
      error(step, field, t('Completa este campo.', 'Fill in this field.'));
    }
    return clean || fallback;
  }
  function bilingual(step, key, value, fallback = pair()) {
    const es = line(step, key + '.es', value?.es, 360, fallback.es);
    const en = line(step, key + '.en', value?.en, 360, text(value?.es).trim() || fallback.en || es, false);
    return pair(es, en);
  }
  if (typeof p.id !== 'string' || !slug.test(p.id)) {
    error(1, 'id', t('No se reconoce la ficha. Vuelve a abrirla.', 'This profile ID is invalid. Reopen the listing.'));
  }
  const name = line(1, 'name', p.name, 120);
  if (!kinds.includes(p.kind)) error(1, 'kind', t('Elige una categoría.', 'Choose a category.'));
  if (!covers.includes(p.art)) error(1, 'art', t('Elige una portada.', 'Choose a cover.'));
  const tagline = bilingual(1, 'tagline', p.tagline, defaults.tagline);
  const landmark = bilingual(1, 'landmark', p.landmark);
  const hours = bilingual(1, 'hours', p.hours);
  const payments = Array.isArray(p.payments) ? [...p.payments] : [];
  if (!payments.length || payments.some(k => !methods.includes(k)) || new Set(payments).size !== payments.length) {
    error(1, 'payments', t('Elige al menos una forma de pago.', 'Choose at least one payment method.'));
  }
  const whatsapp = publicNumber(p.whatsapp), mapsUrl = publicMap(p.mapsUrl);
  if (p.whatsapp != null && (typeof p.whatsapp !== 'string' || (p.whatsapp.trim() && !whatsapp))) {
    error(1, 'whatsapp', t('Incluye el código de país. Usa de 8 a 15 dígitos, sin cero inicial.',
      'Include the country code. Use 8 to 15 digits with no leading zero.'));
  }
  if (p.mapsUrl != null && (typeof p.mapsUrl !== 'string' || (p.mapsUrl.trim() && !mapsUrl))) {
    error(1, 'mapsUrl', t('Pega el enlace HTTPS que comparte Google Maps o Apple Maps.',
      'Paste an HTTPS share link from Google Maps or Apple Maps.'));
  }
  const entries = Array.isArray(p.items) ? p.items : [];
  if (entries.length < 1 || entries.length > maxItems) {
    error(2, 'items', t('Incluye entre 1 y 60 opciones.', 'Include between 1 and 60 items.'));
  }
  const items = entries.slice(0, maxItems).map((entry, index) => {
    const row = entry ?? {}, base = 'items.' + index + '.';
    if (typeof row.id !== 'string' || !itemSlug.test(row.id) || used.has(row.id)) {
      error(2, base + 'id', t('Quita esta opción y vuelve a agregarla.', 'Remove this item and add it again.'));
    }
    used.add(row.id);
    const itemName = bilingual(2, base + 'name', row.name);
    const price = pesos(row.price);
    if (price == null) error(2, base + 'price', t('Escribe de 1 a 999,999 pesos enteros.', 'Enter 1 to 999,999 whole pesos.'));
    const detail = bilingual(2, base + 'detail', row.detail, defaults.detail);
    if (typeof row.meal !== 'boolean') error(2, base + 'meal', t('Revisa la opción de comida.', 'Check the meal option.'));
    return { id: row.id, name: itemName, detail, price, meal: p.kind === 'food' && row.meal === true };
  });
  if (errors.length) return { profile: null, errors };
  const profile = { id: p.id, name, kind: p.kind, art: p.art, tagline, landmark, hours, payments, mapsUrl, whatsapp, items };
  if (bytes(JSON.stringify(profile)) + separators(profile) > maxBytes) {
    error(2, 'items', t('La ficha supera 64 KB. Acorta las descripciones.', 'This listing exceeds 64 KB. Shorten the descriptions.'));
  }
  return { profile: errors.length ? null : profile, errors };
}

// Accept only the free menu maker's own worksheet format. Incomplete rows are
// allowed, but contacts, approval data and IDs from the file never enter a draft.
export function importMenuDraft(source, existingId) {
  const fail = () => { throw new Error('Invalid menu worksheet'); };
  if (typeof source !== 'string' || bytes(source) > maxBytes) fail();
  let data;
  try { data = JSON.parse(source); } catch { fail(); }
  function shape(obj, keys) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || Object.keys(obj).length !== keys.length ||
        !keys.every(k => Object.hasOwn(obj, k))) fail();
  }
  function field(value, limit) {
    if (typeof value !== 'string' || value.length > limit || unsafeText.test(value)) fail();
    return value;
  }
  function translated(value, limit, enLimit = 0) {
    shape(value, ['es', 'en']);
    return pair(field(value.es, limit), field(value.en, enLimit));
  }
  shape(data, ['format', 'profile']);
  if (data.format !== 'hola-local-draft-1') fail();
  const p = data.profile;
  shape(p, ['id', 'name', 'kind', 'art', 'tagline', 'landmark', 'hours', 'payments', 'mapsUrl', 'whatsapp', 'items']);
  const name = field(p.name, 52);
  const expectedId = ('local-' + name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')).slice(0, 46).replace(/-+$/, '');
  const kind = p.art === 'wash' ? 'laundry' : p.art === 'ice' ? 'treat' : 'food';
  if (p.id !== expectedId || !covers.includes(p.art) || p.kind !== kind ||
      p.mapsUrl !== '' || p.whatsapp !== '' ||
      !Array.isArray(p.payments) || p.payments.length > 3 ||
      p.payments.some(k => !methods.includes(k)) || p.payments.length !== new Set(p.payments).size ||
      !Array.isArray(p.items) || !p.items.length || p.items.length > 10) fail();
  const id = existingId ?? newId('local');
  if (typeof id !== 'string' || !slug.test(id)) fail();
  return {
    id, name, kind, art: p.art, tagline: translated(p.tagline, 0), landmark: translated(p.landmark, 60),
    hours: translated(p.hours, 60), payments: [...p.payments], mapsUrl: null, whatsapp: null,
    items: p.items.map((item, index) => {
      shape(item, ['id', 'name', 'detail', 'price', 'meal']);
      if (item.id !== 'item-' + (index + 1) || item.meal !== false ||
          typeof item.price !== 'string' || (item.price && !/^[1-9][0-9]{0,5}$/.test(item.price))) fail();
      return { id: newId('item'), name: translated(item.name, 48, 48), detail: translated(item.detail, 28),
        price: item.price ? Number(item.price) : '', meal: false };
    })
  };
}

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (typeof attrs === 'string') node.className = attrs;
  else if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || typeof child === 'boolean') continue;
    node.append(child);
  }
  return node;
}

const icons = {
  next: 'M4 12h16m-7-7 7 7-7 7', back: 'M20 12H4m7-7-7 7 7 7',
  check: 'm4 12 5 5L20 6', plus: 'M4 12h16M12 4v16', arrow: 'M6 18 18 6M7 6h11v11',
  up: 'M12 20V4m-6 6 6-6 6 6', down: 'M12 4v16m-6-6 6 6 6-6', expand: 'm6 9 6 6 6-6',
  remove: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  open: 'M3 7V4h7l2 3h9v3M3 7v12h16l3-9H6l-3 9',
  pin: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0ZM9 10a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
  clock: 'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M12 7v5l4 2',
  pay: 'M3 5h18v14H3zM3 10h18M6 15h4',
  map: 'm3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16m6-14v16',
  chat: 'M4 4h16v13H9l-5 4ZM8 9h8m-8 4h5',
  edit: 'M4 20l5-1L21 7l-4-4L5 15l-1 5Zm10-14 4 4'
};
function icon(key) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({
    width: 19, height: 19, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.85, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
  })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', icons[key]);
  svg.append(path);
  return svg;
}

function button(action, classes, click, ...children) {
  return el('button', { type: 'button', 'data-pe': action, class: classes, onclick: click }, ...children);
}

function contact(url, label) {
  return el('a', { class: 'pe-contact', href: url, target: '_blank', rel: 'noopener noreferrer',
    referrerpolicy: 'no-referrer' }, el('span', '', label), icon('arrow'));
}

function artwork(art) {
  return el('img', { src: artURL(art), width: 600, height: 400, alt: '', decoding: 'async' });
}

// The preview contains no ownership data, fake live status or purchase controls.
// A compact copy also follows the draft on wide screens during the first two steps.
function preview(p, lang, compact = false) {
  const t = language(lang), names = labels(t), defaults = neutral(p.kind);
  const laundry = p.kind === 'laundry';
  const map = publicMap(p.mapsUrl), number = publicNumber(p.whatsapp);
  const fact = (symbol, label, value) => value && el('div', 'pe-fact',
    el('dt', '', icon(symbol), el('span', 'pe-sr', label)), el('dd', '', value));
  const items = (Array.isArray(p.items) ? p.items : []).filter(item => local(item?.name, lang));
  const shown = compact ? items.slice(0, 3) : items;
  const pay = methods.filter(k => Array.isArray(p.payments) && p.payments.includes(k)).map(k => names[k]);
  const notes = [
    fact('pin', t('Referencia', 'Landmark'), local(p.landmark, lang)),
    fact('clock', t('Horario habitual', 'Regular hours'), local(p.hours, lang)),
    fact('pay', t('Formas de pago', 'Payment methods'), pay.join(' · ')),
    number && fact('chat', 'WhatsApp', contact('https://wa.me/' + number, 'WhatsApp · +' + number)),
    map && fact('map', t('Cómo llegar', 'Directions'), contact(map, compact ? t('Ver mapa', 'View map') : map))
  ].filter(Boolean);
  return el('article', { class: 'pe-preview' + (compact ? ' pe-compact' : ''), lang: lang === 'en' ? 'en' : 'es-MX' },
    el('div', 'pe-poster', artwork(p.art)),
    el('div', 'pe-copy',
      kinds.includes(p.kind) && el('span', 'pe-kicker', names[p.kind]),
      el('h3', 'pe-business', text(p.name).trim() || t('Nombre del negocio', 'Business name')),
      el('p', 'pe-tagline', local(p.tagline, lang) || defaults.tagline[lang]),
      notes.length > 0 && el('dl', 'pe-facts', notes),
      shown.length > 0 && el('section', 'pe-list',
        el('div', 'pe-line', el('h4', '', laundry ? t('Servicios', 'Services') : t('Menú', 'Menu')), el('span', 'pe-kicker', 'MXN')),
        el('ul', '', shown.map(item => {
          const es = text(item.name.es).trim(), name = local(item.name, lang), price = pesos(item.price);
          return el('li', 'pe-product',
            el('div', '', el('strong', '', name),
              lang === 'en' && es && es !== name && el('span', { class: 'pe-original', lang: 'es-MX' }, es),
              el('p', '', local(item.detail, lang) || defaults.detail[lang]),
              item.meal === true && p.kind === 'food' && el('small', 'pe-meal-label', t('Comida para uno', 'Meal for one'))),
            el('strong', 'pe-amount', price ? money(price) : '—'));
        })),
        items.length > shown.length && el('small', 'pe-count', '+' + (items.length - shown.length) + t(' más', ' more')))));
}

export function profilePreview(profile, lang = 'es') {
  return preview(profile ?? {}, lang === 'en' ? 'en' : 'es');
}

const starters = {
  food: [
    ['taco', pair('Taco al pastor', 'Al pastor taco'), pair('1 taco', '1 taco')],
    ['order', pair('Orden de tacos', 'Taco order'), pair('3 tacos', '3 tacos'), true],
    ['agua', pair('Agua de jamaica', 'Hibiscus drink'), pair()]
  ],
  treat: [
    ['paleta', pair('Paleta de fruta', 'Fruit ice pop'), pair('1 pieza', '1 ice pop')],
    ['helado', pair('Helado', 'Ice cream'), pair()]
  ],
  laundry: [
    ['kilo', pair('Lavado por kilo', 'Laundry by weight'), pair('1 kg', '1 kg')],
    ['blanket', pair('Lavado de cobija', 'Blanket wash'), pair('1 cobija', '1 blanket')]
  ]
};
const emptyItem = item => !item.name.es && !item.name.en && !item.detail.es && !item.detail.en &&
  item.price === '' && !item.meal;
let editorNumber = 0;

export function profileEditor({ profile, lang = 'es', onReview, onChange, onCancel, allowImport = false } = {}) {
  const t = language(lang), names = labels(t), instance = 'pe-' + (++editorNumber) + '-';
  let draft = editable(profile), step = 1, previewLang = lang === 'en' ? 'en' : 'es';
  let showErrors = false, saving = false, revision = 0, livePreview;
  const root = el('section', { class: 'pe-editor', lang: lang === 'en' ? 'en' : 'es-MX',
    'aria-label': t('Editar ficha del negocio', 'Edit business listing') });
  const feedback = el('p', { class: 'pe-feedback', role: 'status' });
  const warning = el('p', { class: 'pe-warning', role: 'alert' });
  const alert = el('p', { class: 'pe-warning', role: 'alert', tabindex: -1 });
  const controls = new Map();

  function changed() {
    feedback.textContent = warning.textContent = '';
    if (showErrors) markErrors(false);
    if (livePreview) livePreview.replaceChildren(preview(draft, previewLang, true));
    if (!onChange) return;
    const sent = ++revision;
    const failed = () => {
      if (sent === revision) warning.textContent = t('No se pudo guardar el borrador. Revisa la conexión antes de salir.',
        'Could not save the draft. Check your connection before leaving.');
    };
    try { Promise.resolve(onChange(structuredClone(draft))).catch(failed); }
    catch { failed(); }
  }

  function register(field, inputs) {
    const message = el('small', { class: 'pe-error', id: instance + field + '-error' });
    for (const input of inputs) input.setAttribute('aria-describedby', message.id);
    controls.set(field, { inputs, message });
    return message;
  }

  function markErrors(focus) {
    const result = validateProfile(draft, lang);
    const issues = result.errors.filter(e => e.step <= step);
    if (focus && issues.length && issues[0].step !== step) {
      step = issues[0].step;
      render(false);
      showErrors = true;
    }
    const lookup = new Map(issues.map(e => [e.field, e.message]));
    for (const [field, { inputs, message }] of controls) {
      message.textContent = lookup.get(field) || '';
      for (const input of inputs) {
        if (message.textContent) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
    }
    const first = issues[0];
    if (!first) { alert.textContent = ''; return result; }
    const target = controls.get(first.field)?.inputs[0];
    alert.textContent = !target ? first.message : t('Revisa los campos marcados.', 'Check the highlighted fields.');
    if (focus) {
      for (let node = target; node && node !== root; node = node.parentElement) {
        if (node.tagName === 'DETAILS') node.open = true;
      }
      reveal(target || alert);
    }
    return null;
  }

  function reveal(node) {
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function field(key, label, value, update, options = {}) {
    const id = instance + key;
    const name = key.replace(/^items\.\d+\./, 'item.');
    const input = el('input', {
      id, name, type: options.type || 'text', required: options.required, autocomplete: 'off',
      inputmode: options.numeric ? 'numeric' : undefined,
      autocapitalize: options.numeric || options.type ? 'none' : 'sentences',
      placeholder: options.hint, lang: key.endsWith('.en') ? 'en' : key.endsWith('.es') ? 'es-MX' : undefined,
      'data-field': key, enterkeyhint: 'next'
    });
    input.value = value ?? '';
    const error = register(key, [input]);
    input.addEventListener('input', () => {
      update(input.value);
      changed();
    });
    return el('div', 'pe-field', el('label', { for: id }, label), input, error);
  }

  function choices(key, label, values) {
    const multi = key === 'payments', illustrated = key === 'art';
    const inputs = [];
    const options = values.map(v => {
      const input = el('input', { type: multi ? 'checkbox' : 'radio', name: key, value: v,
        checked: multi ? draft.payments.includes(v) : draft[key] === v });
      inputs.push(input);
      input.addEventListener('change', () => {
        if (multi) {
          draft.payments = input.checked ? [...draft.payments, v] : draft.payments.filter(k => k !== v);
        } else if (input.checked) {
          draft[key] = v;
          if (key === 'kind') updateWords();
        }
        changed();
      });
      return el('label', 'pe-option', input,
        el('span', 'pe-face', illustrated && artwork(v),
          multi && el('span', 'pe-tick', icon('check')), el('span', '', names[v])));
    });
    return el('fieldset', 'pe-choices', el('legend', '', label),
      el('div', 'pe-option-grid pe-' + key, options), register(key, inputs));
  }

  function disclosure(action, caption, open, ...fields) {
    return el('details', { class: 'pe-extra', open }, el('summary', { 'data-pe': action },
      el('span', '', caption), icon('expand')), el('div', 'pe-fields', fields));
  }

  function importBox() {
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true,
      'data-pe': 'import', 'aria-label': t('Importar menú en JSON', 'Import JSON menu') });
    const pick = button('open-file', 'pe-link', () => file.click(), icon('open'), t('Abrir menú guardado', 'Open saved menu'));
    const note = el('div', 'pe-file-note');
    file.addEventListener('change', async () => {
      const source = file.files?.[0];
      file.value = '';
      if (!source) return;
      pick.disabled = true;
      note.replaceChildren();
      try {
        if (source.size > maxBytes) throw new Error();
        const next = importMenuDraft(await source.text(), draft.id);
        if (!root.contains(file)) return;
        const apply = () => {
          draft = next;
          render(false);
          changed();
          feedback.textContent = t('Menú importado como borrador. Revisa los datos y marca las comidas para uno.',
            'Menu imported as a draft. Check the details and mark meals for one.');
          reveal(controls.get('name').inputs[0]);
        };
        const occupied = draft.name || draft.art !== 'stand' || draft.kind !== 'food' || draft.payments.length ||
          draft.mapsUrl || draft.whatsapp || [draft.hours, draft.tagline, draft.landmark].some(o => o.es || o.en) ||
          draft.items.length > 1 || !emptyItem(draft.items[0]);
        if (!occupied) { apply(); return; }
        const keep = button('keep', 'pe-link', () => { note.replaceChildren(); pick.focus(); }, t('Conservar', 'Keep draft'));
        note.replaceChildren(el('p', '', t('¿Reemplazar todo este borrador con el archivo elegido?',
          'Replace this entire draft with the selected file?')),
          el('div', 'pe-line', keep, button('replace', 'pe-button', apply, t('Reemplazar', 'Replace'))));
        keep.focus();
      } catch {
        note.replaceChildren(el('p', { role: 'alert', class: 'pe-error' },
          t('Elige el archivo JSON de «Guardar para editar» del creador de menús.',
            'Choose the JSON file from “Save for editing” in the menu maker.')));
      } finally { pick.disabled = false; }
    });
    return el('div', 'pe-import', file, pick, note);
  }

  function business() {
    const es = (key, label, hint, required = true) => field(key + '.es', label, draft[key].es,
      value => { draft[key].es = value; }, { hint, required });
    const en = (key, label) => field(key + '.en', label, draft[key].en,
      value => { draft[key].en = value; }, { hint: t('Se usará el texto original', 'Defaults to the original text') });
    const tips = el('div', 'pe-link-tests');
    const testLinks = () => {
      const number = publicNumber(draft.whatsapp), map = publicMap(draft.mapsUrl);
      tips.replaceChildren();
      if (number) tips.append(contact('https://wa.me/' + number, t('Probar WhatsApp', 'Check WhatsApp')));
      if (map) tips.append(contact(map, t('Ver mapa', 'Check map')));
    };
    testLinks();
    return el('div', 'pe-fields',
      allowImport && importBox(),
      field('name', t('Nombre del negocio', 'Business name'), draft.name, value => { draft.name = value; },
        { required: true, hint: t('Como aparece en tu letrero', 'As it appears on your sign') }),
      choices('kind', t('¿Qué ofreces?', 'What do you offer?'), kinds),
      choices('art', t('Portada', 'Cover illustration'), covers),
      es('landmark', t('¿Dónde te encuentran?', 'Public landmark in Spanish'),
        t('Ej. Frente al parque, junto a la tienda', 'e.g. Frente al parque, junto a la tienda')),
      es('hours', t('Horario habitual', 'Regular hours in Spanish'),
        t('Ej. Mar a dom · 18:00 a 23:00', 'e.g. Mar a dom · 18:00 a 23:00')),
      choices('payments', t('Formas de pago', 'Accepted payments'), methods),
      es('tagline', t('Descripción breve · Opcional', 'Short description in Spanish · Optional'), neutral(draft.kind).tagline.es, false),
      disclosure('translations', t('Texto en inglés · Opcional', 'English translations · Optional'),
        [draft.hours, draft.landmark, draft.tagline].some(o => o.en && o.en !== o.es),
        el('p', 'pe-help', t('Si dejas un campo en blanco, se mostrará el texto original.',
          'Leave a field blank to show the original wording.')),
        en('landmark', t('Referencia en inglés', 'Landmark in English')),
        en('hours', t('Horario en inglés', 'Hours in English')),
        en('tagline', t('Descripción en inglés', 'Description in English'))),
      disclosure('contacts', t('WhatsApp y mapa · Opcional', 'WhatsApp and map · Optional'),
        Boolean(draft.whatsapp || draft.mapsUrl),
        el('p', 'pe-help', t('Cualquier persona podrá ver estos datos. Usa un número del negocio y comprueba los enlaces.',
          'Anyone can see these details. Use a business number and check the links.')),
        field('whatsapp', t('WhatsApp con código de país', 'WhatsApp with country code'), draft.whatsapp,
          value => { draft.whatsapp = value || null; testLinks(); }, { type: 'tel', hint: '+52 …' }),
        field('mapsUrl', t('Enlace de Google Maps o Apple Maps', 'Google Maps or Apple Maps link'), draft.mapsUrl,
          value => { draft.mapsUrl = value || null; testLinks(); }, { type: 'url', hint: 'https://…' }),
        tips));
  }

  function products() {
    const laundry = draft.kind === 'laundry';
    const rowName = laundry ? t('Servicio', 'Service') : t('Producto', 'Item');
    const list = el('div', 'pe-rows');
    const count = el('span', 'pe-count');
    const undoBar = el('div', 'pe-undo');
    const current = () => draft.items.length;
    const opened = new Set([draft.items[0]]);
    const add = button('add', 'pe-button pe-add', () => insert(), icon('plus'),
      laundry ? t('Agregar servicio', 'Add service') : t('Agregar producto', 'Add item'));
    const samples = starters[draft.kind].map(([key, name, detail, meal = false]) => {
      const control = button('template', 'pe-starter', () => insert({ name, detail, meal }),
        icon('plus'), local(name, lang));
      control.dataset.template = key;
      return control;
    });
    function updateCount() {
      count.textContent = current() + ' / ' + maxItems;
      add.disabled = current() >= maxItems;
      for (const b of samples) b.disabled = add.disabled && !draft.items.some(emptyItem);
    }
    function insert(sample) {
      const blank = sample && draft.items.find(emptyItem);
      if (!blank && current() >= maxItems) return;
      const item = blank || blankItem();
      if (sample) Object.assign(item, structuredClone(sample));
      if (!blank) draft.items.push(item);
      opened.clear();
      opened.add(item);
      undoBar.replaceChildren();
      rebuild();
      changed();
      const index = draft.items.indexOf(item);
      reveal(controls.get('items.' + index + (sample ? '.price' : '.name.es')).inputs[0]);
    }
    function move(index, offset) {
      const next = index + offset;
      if (next < 0 || next >= current()) return;
      const item = draft.items.splice(index, 1)[0];
      draft.items.splice(next, 0, item);
      undoBar.replaceChildren();
      rebuild();
      changed();
      feedback.textContent = t('Nueva posición ', 'New position ') + (next + 1);
      const target = list.children[next];
      reveal(target.querySelector('[data-pe="' + (offset < 0 ? 'up' : 'down') + '"]:enabled') || target.firstElementChild);
    }
    function remove(index) {
      const removed = draft.items.splice(index, 1)[0];
      const replacement = current() === 0 ? blankItem() : null;
      if (replacement) draft.items.push(replacement);
      opened.delete(removed);
      const nearest = Math.min(index, current() - 1);
      if (!opened.size) opened.add(draft.items[nearest]);
      rebuild();
      changed();
      const undo = button('undo', 'pe-link', () => {
        if (replacement && emptyItem(replacement)) draft.items.splice(0, 1);
        draft.items.splice(index, 0, removed);
        opened.add(removed);
        undoBar.replaceChildren();
        rebuild();
        changed();
        reveal(list.children[index].firstElementChild);
      }, t('Deshacer', 'Undo'));
      undoBar.replaceChildren(el('span', { role: 'status' }, t('Opción eliminada.', 'Item removed.')), undo);
      list.children[nearest].before(undoBar);
      reveal(undo);
    }
    function itemCard(item, index) {
      const path = 'items.' + index + '.';
      const itemLabel = rowName + ' ' + (index + 1);
      const title = el('strong', 'pe-item-title'), amount = el('strong', 'pe-amount');
      const refresh = () => {
        title.textContent = local(item.name, lang) || itemLabel;
        amount.textContent = pesos(item.price) ? money(item.price) : '';
        updateCount();
      };
      const part = (key, locale, label, required, hint) => field(path + key + '.' + locale, label, item[key][locale],
        value => { item[key][locale] = value; refresh(); }, { required, hint });
      const price = field(path + 'price', t('Precio en MXN', 'Price in MXN'), item.price,
        value => { item.price = pesos(value) ?? value; refresh(); }, { required: true, numeric: true, hint: '$' });
      const meal = el('input', { type: 'checkbox', name: 'item.meal', checked: item.meal,
        onchange: () => { item.meal = meal.checked; refresh(); changed(); } });
      const commands = [[-1, 'up', t('Subir', 'Move up')], [1, 'down', t('Bajar', 'Move down')]].map(([offset, key, label]) => {
        const control = button(key, 'pe-move', () => move(index, offset), icon(key));
        control.setAttribute('aria-label', label + ' · ' + itemLabel);
        control.title = label;
        control.disabled = index + offset < 0 || index + offset >= current();
        return control;
      });
      const del = button('remove', 'pe-link pe-remove', () => remove(index), icon('remove'), t('Quitar', 'Remove'));
      del.setAttribute('aria-label', t('Quitar', 'Remove') + ' · ' + itemLabel);
      const summary = el('summary', '', el('span', 'pe-index', String(index + 1)), title, amount, icon('expand'));
      const panel = el('details', { class: 'pe-item', open: opened.has(item) }, summary,
        el('div', 'pe-fields',
          el('div', 'pe-item-top',
            part('name', 'es', t('Nombre en español', 'Name in Spanish'), true,
              laundry ? t('Ej. Lavado y secado', 'e.g. Lavado y secado') : t('Ej. Tacos al pastor', 'e.g. Tacos al pastor')), price),
          part('detail', 'es', t('Porción o unidad · Opcional', 'Portion or unit in Spanish · Optional'), false,
            laundry ? t('Ej. Por kilo', 'e.g. Por kilo') : t('Ej. 3 piezas o 500 ml', 'e.g. 3 piezas or 500 ml')),
          draft.kind === 'food' && el('label', 'pe-meal', meal,
            el('span', '', el('strong', '', t('Comida para una persona', 'Meal for one person')),
              el('small', '', t('Cuenta como una comida al calcular el presupuesto.',
                'Count this as one meal in the budget planner.')))),
          disclosure('item-english', t('En inglés · Opcional', 'In English · Optional'),
            [item.name, item.detail].some(o => o.en && o.en !== o.es),
            part('name', 'en', t('Nombre en inglés', 'Name in English'), false),
            part('detail', 'en', t('Porción o unidad en inglés', 'Portion or unit in English'), false)),
          el('div', 'pe-line', el('div', 'pe-moves', commands), del)));
      panel.addEventListener('toggle', () => {
        if (!list.contains(panel)) return;
        if (panel.open) opened.add(item);
        else opened.delete(item);
      });
      refresh();
      return panel;
    }
    function rebuild() {
      controls.clear();
      list.replaceChildren(...draft.items.map(itemCard));
      updateCount();
    }
    rebuild();
    return el('div', 'pe-fields',
      el('div', 'pe-templates',
        el('div', 'pe-line', el('strong', '', t('Agregar con plantilla', 'Start with a template')), count),
        el('div', 'pe-starters', samples)),
      list, add);
  }

  function updateWords() {
    const laundry = draft.kind === 'laundry';
    const second = root.querySelector('[data-pe="step-2"] .pe-step-text');
    if (second) second.textContent = laundry ? t('Servicios', 'Services') : t('Menú', 'Menu');
    const tagline = controls.get('tagline.es')?.inputs[0];
    if (tagline) tagline.placeholder = neutral(draft.kind).tagline.es;
  }

  function go(to) {
    if (saving) return;
    showErrors = false;
    step = to;
    render(true);
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    showErrors = true;
    const result = markErrors(true);
    if (!result) return;
    if (step < 3) { go(step + 1); return; }
    if (!result.profile || !onReview) return;
    saving = true;
    root.inert = true;
    root.setAttribute('aria-busy', 'true');
    try { await onReview(result.profile); }
    catch {
      alert.textContent = t('No se pudo abrir la revisión. Vuelve a intentarlo.',
        'Could not open the review. Try again.');
    } finally {
      root.inert = false;
      root.removeAttribute('aria-busy');
      saving = false;
    }
  }

  function review() {
    const clean = validateProfile(draft, lang).profile;
    const panel = el('div', 'pe-sample');
    const picker = el('div', { class: 'pe-languages', role: 'group', 'aria-label': t('Idioma de la ficha', 'Listing language') });
    const apply = locale => {
      previewLang = locale;
      for (const b of picker.children) b.setAttribute('aria-pressed', String(b.lang === locale));
      panel.replaceChildren(profilePreview(clean, locale));
    };
    for (const locale of ['es', 'en']) {
      const b = button('preview-' + locale, 'pe-language', () => apply(locale), locale === 'es' ? 'Español' : 'English');
      b.lang = locale;
      picker.append(b);
    }
    apply(previewLang);
    return el('div', 'pe-review',
      el('div', 'pe-review-tools',
        picker,
        el('p', 'pe-help', t('Revisa los precios, el horario y los datos de contacto en ambos idiomas. El texto sin traducción se muestra en español.',
          'Check prices, hours and contact details in both languages. Untranslated text appears in Spanish.')),
        el('div', 'pe-edit-links',
          button('edit-business', 'pe-link', () => go(1), icon('edit'), t('Editar negocio', 'Edit business')),
          button('edit-menu', 'pe-link', () => go(2), icon('edit'), draft.kind === 'laundry' ?
            t('Editar servicios', 'Edit services') : t('Editar menú', 'Edit menu')))),
      panel);
  }

  function render(focus) {
    controls.clear();
    livePreview = null;
    feedback.textContent = alert.textContent = '';
    root.dataset.step = String(step);
    const laundry = draft.kind === 'laundry';
    const stages = [t('Negocio', 'Business'), laundry ? t('Servicios', 'Services') : t('Menú', 'Menu'), t('Vista previa', 'Preview')];
    const titles = [t('Tu negocio', 'Your business'), laundry ? t('Tus servicios', 'Your services') : t('Tu menú', 'Your menu'),
      t('Así te verán', 'Your customer preview')];
    const tips = [
      t('Escribe los datos que quieres mostrar al público.', 'Enter the details you want customers to see.'),
      t('Escribe los precios en pesos enteros. Puedes cambiar el orden de las opciones.',
        'Use whole pesos. You can rearrange the items.'),
      t('Esta es una vista previa. Todavía no se publica ningún cambio.',
        'This is a preview. No changes have been published.')
    ];
    const progress = el('ol', { class: 'pe-steps', 'aria-label': t('Pasos', 'Steps') },
      stages.map((label, i) => {
        const n = i + 1;
        const b = button('step-' + n, 'pe-step', () => { if (n < step) go(n); },
          el('span', 'pe-index', n < step ? icon('check') : String(n)), el('span', 'pe-step-text', label));
        if (n === step) b.setAttribute('aria-current', 'step');
        b.disabled = n >= step;
        return el('li', n < step ? 'pe-done' : '', b);
      }));
    const heading = el('h2', { class: 'pe-title', tabindex: -1 }, titles[step - 1]);
    const head = el('div', 'pe-head', progress, el('div', 'pe-line', heading,
      onCancel && button('cancel', 'pe-link', () => onCancel(), t('Salir', 'Exit'))), el('p', 'pe-help', tips[step - 1]));
    const next = el('button', { class: 'pe-button pe-primary', type: 'submit', 'data-pe': step === 3 ? 'review' : 'next' },
      step === 3 ? t('Continuar a revisión', 'Continue to review') :
        step === 2 ? t('Vista previa', 'Preview') : t('Continuar', 'Continue'), icon('next'));
    const actions = el('div', 'pe-actions',
      step > 1 && button('back', 'pe-link', () => go(step - 1), icon('back'), t('Atrás', 'Back')), next);
    const form = el('form', { class: 'pe-form', novalidate: true, autocomplete: 'off', onsubmit: submit },
      head, feedback, warning, alert);
    if (step === 3) {
      form.append(review(), actions);
    } else {
      livePreview = el('div', 'pe-live-preview', preview(draft, previewLang, true));
      const side = el('div', 'pe-side', el('div', 'pe-sticky',
        el('p', 'pe-kicker', t('Vista previa', 'Preview') + ' · ' + previewLang.toUpperCase()), livePreview));
      form.append(el('div', 'pe-workspace',
        el('div', 'pe-content', el('section', 'pe-panel', step === 1 ? business() : products()), actions), side));
    }
    root.replaceChildren(form);
    if (focus) {
      heading.focus({ preventScroll: true });
      progress.scrollIntoView({ block: 'start', inline: 'nearest' });
    }
  }

  render(false);
  return root;
}
