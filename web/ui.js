// All listing copy is inserted as text. Paths and SVG geometry are local constants.
export let lang = 'es';
export function setLanguage(next) {
  lang = next === 'en' ? 'en' : 'es';
  document.documentElement.lang = lang === 'en' ? 'en' : 'es-MX';
}
export const t = (es, en) => lang === 'en' ? en : es;
export const local = pair => pair?.[lang] || pair?.es || pair?.en || '';

export function el(tag, attrs, ...children) {
  const element = document.createElement(tag);
  if (typeof attrs === 'string') element.className = attrs;
  else if (attrs) for (const [name, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (name.startsWith('on') && typeof value === 'function') {
      element.addEventListener(name.slice(2), value);
    } else if (value === true) element.setAttribute(name, '');
    else element.setAttribute(name, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || typeof child === 'boolean') continue;
    element.append(child);
  }
  return element;
}

const paths = {
  right: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7 7-7-7 7-7',
  up: 'M5 19 19 5M6 5h13v13',
  expand: 'M4 10V4h6m4 16h6v-6M4 4l6 6m4 4 6 6',
  edit: 'M4 16 16.5 3.5a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5ZM14 6l4 4',
  bin: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10.5 10v7m3-7v7',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  close: 'M5 5l14 14M19 5 5 19',
  check: 'M4 12l5 5L20 6',
  heart: 'M12 20.5C8 17.5 2 13.5 2 8.7 2 3.1 9 1.6 12 6.4c3-4.8 10-3.3 10 2.3 0 4.8-6 8.8-10 11.8Z',
  share: 'M12 15V2m-5 5 5-5 5 5M7 10H4v11h16V10h-3',
  copy: 'M8 8h12v13H8zM4 16H3V3h12v1',
  download: 'M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5',
  refresh: 'M20 9a8.4 8.4 0 1 0 0 7M20 3v6h-6',
  search: 'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 5 5 6',
  store: 'M3 10 5 3h14l2 7M3 10a3 3 0 0 0 6 0 3 3 0 1 0 6 0 3 3 0 0 0 6 0M5 13v8h14v-8m-9 8v-5h4v5',
  pin: 'M12 22C8 17 4 13 4 9a8 8 0 1 1 16 0c0 4-4 8-8 13Zm3-13a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  wallet: 'M19 8V5l-2-2-13 3a2 2 0 0 0-1 2v11a2 2 0 0 0 2 2h15V8H4m16 4h-5v5h5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
  cash: 'M2 5h20v14H2ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm-10 0h.3m13.4 0h.3',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20m-10-10a15 15 0 0 1 0 20 15 15 0 0 1 0-20',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6M12 7h.01',
  menu: 'M6 3v18l3-2 3 2 3-2 3 2V3l-3 2-3-2-3 2ZM10 9h4m-4 5h4',
  moon: 'M21 13.25A9 9 0 1 1 10.75 3 8 8 0 0 0 21 13.25Z',
  chat: 'M21 11a9 9 0 0 1-13 8l-5 2 1.5-5a9 9 0 1 1 16.5-5Zm-13 .5h.1m3.9 0h.1m3.9 0h.1',
  eye: 'M2 12c5-9 15-9 20 0-5 9-15 9-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20m0-16-1.5 1.5m-13 13L4 20',
  rain: 'M6 14C0 14 0 6 6.5 6A6 6 0 0 1 18 7c6 0 5 7 .5 7ZM8 17l-2 4m7-4-2 4m7-4-2 4',
  people: 'M15 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM4 20a7.5 7.5 0 0 1 15 0M18 5a3 3 0 0 1 0 5m1 4a6 6 0 0 1 3 6'
};

export function icon(name, size = 20, fill = false) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', width: size, height: size,
    stroke: 'currentColor', 'stroke-width': '1.85', 'stroke-linejoin': 'round',
    'stroke-linecap': 'round', fill: fill ? 'currentColor' : 'none', 'aria-hidden': 'true'
  })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

export function button(cls, label, onClick, symbol, extra = {}) {
  return el('button', { type: 'button', class: cls, onclick: onClick, ...extra },
    symbol && icon(symbol), label);
}
export function iconButton(cls, name, label, handler, extra = {}, filled = false) {
  return el('button', { type: 'button', class: 'icon-button ' + cls, 'aria-label': label,
    title: label, onclick: handler, ...extra }, icon(name, 20, filled));
}
export function externalLink(cls, url, ...children) {
  return el('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer' }, children);
}
export function art(stand) {
  const source = ['tacos', 'corn', 'ice', 'wash', 'stand'].includes(stand.art) ? stand.art : 'stand';
  return el('img', { src: './art/' + source + '.png', alt: '', width: 600, height: 400,
    class: 'artwork' });
}

export const title = (text, tag = 'h1') => el(tag, 'heading', text);
export const label = (text) => el('p', 'eyebrow', text);

let timer;
export function toast(message) {
  const node = document.querySelector('#toast');
  clearTimeout(timer);
  node.textContent = message;
  timer = setTimeout(() => { node.textContent = ''; }, 4500);
}

const sheet = document.getElementById('sheet');
export const close = () => sheet.close();
export const modalVisible = () => sheet.open;
export function dialog(name, content, className = '') {
  sheet.className = className;
  sheet.replaceChildren(
    el('div', 'sheet-header',
      el('h2', { id: 'sheet-title' }, name),
      iconButton('subtle', 'close', t('Cerrar', 'Close'), close, { autofocus: true })
    ), content);
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  document.body.classList.add('with-modal');
  return sheet;
}
sheet.addEventListener('close', () => {
  if (!sheet.open) {
    document.body.classList.remove('with-modal');
    sheet.replaceChildren();
  }
});
sheet.addEventListener('click', event => {
  if (event.target !== sheet) return;
  const rect = sheet.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) close();
});

export async function copy(text, message = t('Enlace copiado', 'Link copied')) {
  try {
    await navigator.clipboard.writeText(text);
    if (sheet.open) {
      const feedback = el('p', { class: 'copy-feedback', role: 'status' }, message);
      sheet.querySelector('.copy-feedback')?.remove();
      sheet.append(feedback);
      setTimeout(() => feedback.remove(), 3500);
    } else toast(message);
  } catch {
    const input = el('textarea', { rows: Math.min(8, text.split('\n').length + 2),
      'aria-label': t('Texto para copiar', 'Text to copy'), readonly: true }, text);
    dialog(t('Selecciona y copia', 'Select and copy'), input);
    input.focus();
    input.select();
  }
}

export function shareTools(url, text) {
  return el('div', 'tools',
    navigator.share && iconButton('subtle', 'share', t('Compartir', 'Share'), async () => {
      try { await navigator.share({ text, url }); }
      catch (error) { if (error.name !== 'AbortError') await copy(url); }
    }),
    iconButton('subtle', 'copy', t('Copiar enlace', 'Copy link'), () => copy(url)));
}

export function stepper(value, min, max, name, change) {
  return el('div', { class: 'stepper', role: 'group', 'aria-label': name },
    iconButton('', 'minus', t('Quitar uno', 'Remove one') + ' · ' + name, () => change(value - 1),
      { disabled: value <= min, 'data-control': 'minus' }),
    el('output', { 'aria-label': name }, value),
    iconButton('', 'plus', t('Agregar uno', 'Add one') + ' · ' + name, () => change(value + 1),
      { disabled: value >= max, 'data-control': 'plus' }));
}

export function storageRead(key) {
  try {
    const value = JSON.parse(localStorage.getItem('hola-local.' + key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
export function storageWrite(key, values) {
  try { localStorage.setItem('hola-local.' + key, JSON.stringify(values)); return true; }
  catch { return false; }
}
