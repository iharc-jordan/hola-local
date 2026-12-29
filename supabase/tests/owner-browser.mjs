// A screenshot of the simulated organizer's QR and a separately read PIN
// enter here. Never open the scanned link on the network or in a user profile.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { chromium } from 'playwright-core';
import { bridge } from '../../web/api/desk.mjs';
import config from '../../web/config.json' with { type: 'json' };
import deployment from '../../web/vercel.json' with { type: 'json' };

const origin = 'https://stand.invalid';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const policy = Object.fromEntries(deployment.headers[0].headers.map(({ key, value }) => [key, value]));

// The app's real link must match exactly. Only a fresh test token can be used.
// A misplaced space in a PIN is harmless when reading it aloud.
function decode({ image, pin }, ticket) {
  const source = Buffer.from(image, 'base64');
  assert.ok(source.length < 2e6 && source.readUInt32BE(16) <= 2048 && source.readUInt32BE(20) <= 2048);
  const { width, height, data } = PNG.sync.read(source);
  const qr = jsQR(new Uint8ClampedArray(data), width, height);
  assert.ok(qr, 'Could not read the complete QR');
  assert.ok(qr.data === config.site + '/manage.html?lang=es#claim=' + ticket.token);
  assert.ok(pin.replace(/\s/g, '') === ticket.pin && /^\d{6}$/.test(ticket.pin));
  return { address: qr.data.replace(config.site, origin), digits: pin.replace(/\s/g, '') };
}

async function respond(route, handle) {
  const request = route.request();
  const { origin: requested, pathname } = new URL(request.url());
  assert.equal(requested, origin);
  if (pathname === '/api/desk') {
    assert.equal(request.method(), 'POST');
    const headers = await request.allHeaders();
    assert.equal(headers.origin, origin);
    // Translate only our reserved test origin before the strict production
    // origin check. The session cookie must be set and returned by the browser.
    headers.origin = config.site;
    const incoming = new Request(config.site + pathname, {
      method: 'POST', headers, body: request.postDataBuffer()
    });
    const response = await bridge(incoming, (_, init) => handle(new Request('http://127.0.0.1', init)));
    const body = await response.text();
    assert.ok(!body.includes('"_session"'));
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body });
    return;
  }
  assert.equal(request.method(), 'GET');
  assert.match(pathname, /^\/(?:(?:art|vendor)\/)?[A-Za-z0-9-]+\.(html|js|css|png|woff2|json)$/);
  const body = await readFile(new URL('../../web' + pathname, import.meta.url));
  await route.fulfill({ body, contentType: types[extname(pathname)], headers: policy });
}

// Boot the isolated headless shell before the timed phone handoff. Only a
// last-resort runner Chrome uses a temporary profile, never a user's data.
export async function startScanner() {
  console.log('Starting the scanner browser');
  const browser = await chromium.launch({
    channel: process.env.GITHUB_ACTIONS === 'true' && process.env.HOLA_RUNNER_CHROME === '1' ? 'chrome' : undefined,
    timeout: 90000, headless: true,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking']
  });
  const warmup = await browser.newPage();
  await warmup.close();
  console.log('Scanner browser ready');
  return browser;
}

export async function claimFromScreen(input, ticket, handle, prewarmed) {
  const { address, digits } = decode(input, ticket);
  console.log('Decoded the separate QR and PIN');
  const browser = prewarmed?.isConnected() ? prewarmed : await startScanner();
  let phase = 'new owner context';
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 360, height: 790 },
      isMobile: true, hasTouch: true, locale: 'es-MX', timezoneId: 'America/Cancun', serviceWorkers: 'block' });
    await context.route('**/*', async route => {
      try { await respond(route, handle); } catch (error) {
        errors.push(error.name);
        await route.abort().catch(() => {});
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => errors.push(error.name));
    const field = key => page.locator('[name="' + key + '"]');
    const desk = key => page.locator('[data-desk="' + key + '"]');
    const owner = key => page.locator('[data-od="' + key + '"]');
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    phase = 'open private page';
    await page.goto(address, { waitUntil: 'domcontentloaded' });
    phase = 'request PIN';
    await desk('preview').waitFor();
    assert.ok(!page.url().includes('#') && !page.url().includes(ticket.token));
    await fits();
    phase = 'preview menu';
    await field('pin').fill(digits);
    await desk('preview').click();
    await desk('accept').waitFor();
    assert.ok((await page.locator('main').innerText()).includes(ticket.profile.name));
    await fits();
    phase = 'owner registration';
    const password = randomUUID();
    await field('password').fill(password);
    await field('confirm').fill(password);
    await field('remember').check();
    await field('approve').check();
    await desk('accept').click();
    assert.equal((await desk('backup-code').innerText()).replace(/-/g, '').length, 40);
    phase = 'confirm backup';
    await field('saved').check();
    await desk('continue').click();
    await page.locator('.od-desk').waitFor();
    phase = 'check session';
    const session = (await context.cookies(origin)).find(c => c.name === '__Host-hola-desk');
    assert.ok(session?.secure && session.httpOnly && session.sameSite === 'Strict');
    assert.ok(await page.evaluate(() => !document.cookie.includes('hola-desk')));
    console.log('Claimed the menu using a mobile browser');
    phase = 'reopen the owner desk';
    await page.reload();
    await page.locator('.od-desk').waitFor();
    phase = 'save opening notice';
    await page.locator('[data-od-status=open]').click();
    await page.locator('[data-od-minutes="120"]').click();
    await owner('publish').click();
    await owner('success').waitFor();
    phase = 'edit price';
    await page.locator('[data-od-price]').first().click();
    await owner('price-input').fill('27');
    await owner('price-save').click();
    await owner('price-input').waitFor({ state: 'hidden' });
    await owner('success').waitFor();
    phase = 'verify price after reload';
    await page.reload();
    await page.locator('.od-desk').waitFor();
    await fits();
    assert.ok((await page.locator('[data-od-price]').first().innerText()).includes('27'));
    assert.deepEqual(errors, []);
    console.log('Saved opening notice and verified the new price after reload');
  } catch (error) {
    // Do not print Playwright traces, private URLs, PINs or account values.
    const line = String(error.stack).match(/owner-browser\.mjs:\d+:\d+/)?.[0] ?? 'unknown';
    console.error('Scanner failed at', phase, error.name, line, 'page errors', errors.length);
    throw Error('Scanner stopped at ' + phase);
  } finally {
    await browser.close();
  }
}
