import { button, dialog, el, icon, lang, t } from './ui.js';

const prefix = 'hola-local.tools.';
const source = new URL('./offline-worker.js', import.meta.url);
const scope = new URL('./', source).href;
let pending = null;

async function ours() {
  const reg = await navigator.serviceWorker.getRegistration(scope);
  if (reg && (reg.scope !== scope || [reg.active, reg.waiting, reg.installing]
      .some(w => w && w.scriptURL !== source.href))) throw Error('Different worker');
  return reg;
}

async function ready() {
  const reg = await ours();
  if (reg?.active?.state !== 'activated') return false;
  const channel = new MessageChannel();
  try {
    return await new Promise(resolve => {
      const timer = setTimeout(() => resolve(false), 4500);
      channel.port1.onmessage = ev => { clearTimeout(timer); resolve(ev.data === true); };
      reg.active.postMessage('hola-local.check-tools', [channel.port2]);
    });
  } finally { channel.port1.close(); channel.port2.close(); }
}

async function remove() {
  const reg = await ours();
  if (reg && !await reg.unregister()) throw Error('Removal failed');
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith(prefix)).map(key => caches.delete(key)));
}

async function save() {
  if (await ready()) return;
  const current = await ours();
  if (current?.active && !current.installing && !current.waiting) await remove();
  const reg = await navigator.serviceWorker.register(source.href, { scope, updateViaCache: 'none' });
  const worker = reg.installing || reg.waiting || reg.active;
  if (!worker) throw Error('Missing installation');
  if (worker.state !== 'activated') await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(false), 40000);
    function check() {
      if (worker.state === 'activated' || worker.state === 'redundant') finish(worker.state === 'activated');
    }
    function finish(success) {
      clearTimeout(timer);
      worker.removeEventListener('statechange', check);
      if (success) resolve(); else reject(Error('Offline copy unavailable'));
    }
    worker.addEventListener('statechange', check);
    check();
  });
  if (!await ready()) throw Error('Incomplete copy');
}

export function offlineButton(lead) {
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('caches' in window)
      || typeof MessageChannel === 'undefined') return null;
  let installed = false;
  const initial = lead.textContent;
  const entry = button('text-button offline-tools', '', show, null, { 'aria-haspopup': 'dialog' });
  function render(available) {
    installed = available;
    lead.textContent = available ? t('Vuelve a este enlace en el mismo navegador para pedir sin señal en cualquier puesto.',
      'Open this link again in the same browser to order at any stand without a signal.') : initial;
    entry.replaceChildren(icon(available ? 'check' : 'download', 18),
      available ? t('Listo sin conexión', 'Saved offline') : t('Guardar sin conexión', 'Save offline'));
  }
  function show() {
    const content = el('div', 'stack');
    const current = lang;
    const sheet = dialog(t('Sin conexión', 'Offline tools'), content, 'offline-sheet');
    const message = el('p', { role: 'status', class: 'muted' });
    function draw(failed = false) {
      const busy = pending !== null;
      const action = button('button ' + (installed ? 'quiet' : 'primary'),
        installed ? t('Quitar copia sin conexión', 'Remove offline copy') : t('Guardar herramientas', 'Save tools'),
        change, installed ? 'bin' : 'download');
      action.disabled = busy;
      message.textContent = failed ?
        t('No pudimos confirmar el cambio. Revisa tu conexión y el espacio disponible. Puedes dejar abierta esta página para pedir.',
          'Could not confirm the change. Check your connection and storage. You can keep this page open to order.') :
        busy ? t('Un momento…', 'One moment…') : installed ?
          t('Copia verificada en este navegador.', 'Offline copy verified in this browser.') :
          t('Descarga de menos de 2 MB en este navegador.', 'Downloads under 2 MB in this browser.');
      const note = installed ?
        t('Guarda esta página de Al pedir en tus favoritos. Ábrela aquí para volver sin señal. También puedes añadirla a la pantalla de inicio. Si se abre en otra ventana, guarda las herramientas ahí también.',
          'Bookmark this counter page. Open it here when you lose signal. You can also add it to your Home Screen. If that opens a separate window, save the tools there too.') :
        t('Vuelve a abrir Al pedir y el editor de menús aunque cierres la página y pierdas la señal.',
          'Reopen the counter and the menu maker even after you close this page and lose signal.');
      const privacy = t('Se guardan las frases, la calculadora y el editor en blanco. Los negocios, los horarios y el acceso de propietarios requieren internet. Los pedidos que guardes se manejan por separado.',
        'Includes phrases, the calculator and the blank menu maker. Listings, hours and owner access need internet. Orders you choose to save are stored separately.');
      const children = [message, el('p', '', note), el('p', 'muted', privacy)];
      if (installed) {
        children.push(el('a', { class: 'button primary', href: './menu.html?lang=' + current,
          target: '_blank', rel: 'noopener noreferrer' }, icon('menu'), t('Crear mi menú', 'Make my menu')));
        children.push(el('p', 'muted', t('Tu navegador puede liberar espacio. Revisa la copia antes de salir.',
          'Your browser may free up space. Check your copy before heading out.')));
      }
      content.replaceChildren(...children, action);
    }
    async function change() {
      if (pending) return;
      const willSave = !installed;
      pending = willSave ? save() : remove();
      draw();
      const success = await pending.then(() => true, () => false);
      pending = null;
      render(await ready().catch(() => false));
      if (!content.isConnected || !sheet.open) return;
      draw(!success || installed !== willSave);
      message.setAttribute('tabindex', '-1');
      message.focus();
    }
    draw();
    if (pending) {
      pending.catch(() => {}).then(async () => {
        render(await ready().catch(() => false));
        if (content.isConnected && sheet.open) draw();
      });
    } else {
      ready().then(ok => {
        if (!pending && ok !== installed && content.isConnected && sheet.open) { render(ok); draw(); }
      }).catch(() => {});
    }
  }
  render(false);
  ready().then(ok => { if (!pending) render(ok); }).catch(() => {});
  return entry;
}
