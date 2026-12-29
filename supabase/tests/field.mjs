// One fictional stand, four browser profiles. All HTTP requests are fulfilled
// from this checkout and one fresh in-memory database. No live endpoint.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import jsQR from 'jsqr';
import { chromium, webkit } from 'playwright-core';
import { PNG } from 'pngjs';
import config from '../../web/config.json' with { type: 'json' };
import { memoryDesk } from './desk-fixture.mjs';
import { fixtureServer } from './field-https.mjs';

async function scan(source, destination, kind) {
  const canvas = source.page.locator(kind === 'claim' ? '.private-code canvas' : '.test-code canvas');
  await canvas.waitFor();
  const raw = await canvas.evaluate(c => c.toDataURL('image/png').split(',')[1]);
  const { width, height, data } = PNG.sync.read(Buffer.from(raw, 'base64'));
  const result = jsQR(new Uint8ClampedArray(data), width, height);
  const prefix = config.site + '/manage.html?lang=es#' + kind + '=';
  assert.ok(result && result.data.startsWith(prefix) && /^[a-f0-9]+$/.test(result.data.slice(prefix.length)));
  await destination.page.goto(result.data.replace(config.site, destination.origin));
  assert.ok(!destination.page.url().includes('#'));
}

// A vertically wrapped currency suffix fits the viewport but misreads as "MX" and "N".
async function currency(input) {
  const label = input.locator('..').locator('span').filter({ hasText: /^MXN$/ });
  assert.ok(await label.evaluate(node => {
    const text = document.createRange();
    text.selectNodeContents(node);
    const rects = text.getClientRects(), box = node.parentElement.getBoundingClientRect();
    return rects.length === 1 && rects[0].left >= box.left && rects[0].right <= box.right;
  }));
}

async function device(browser, width, { origin, nonce }, errors) {
  const mobile = width < 700;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 790 : 900 },
    isMobile: mobile, hasTouch: mobile, locale: 'es-MX', timezoneId: 'America/Cancun',
    serviceWorkers: 'block', acceptDownloads: true, ignoreHTTPSErrors: true,
    extraHTTPHeaders: { 'x-field-test': nonce } });
  await context.route(url => url.origin !== origin, async route => {
    errors.push('External request');
    await route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.name));
  const locate = (attr, key) => page.locator('[' + attr + '="' + key + '"]');
  const group = key => value => locate('data-' + key, value);
  const desk = group('desk'), field = key => locate('name', key);
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const login = async (login, password, lang = 'es') => {
    await page.goto(origin + '/manage.html?lang=' + lang);
    await field('login').fill(login);
    await field('password').fill(password);
    await desk('login').click();
  };
  const privateSession = async () => {
    const cookie = (await context.cookies(origin)).find(c => c.name === '__Host-hola-desk');
    assert.ok(cookie?.secure && cookie.httpOnly && cookie.path === '/');
    // The Windows WebKit protocol reports "None" for this cookie even with
    // SameSite=Strict on the wire. The server checks every issued header.
    if (browser.browserType().name() === 'chromium') assert.equal(cookie.sameSite, 'Strict');
    assert.ok(await page.evaluate(() => !document.cookie.includes('hola-desk') &&
      Object.keys(localStorage).every(key => !key.includes('session'))));
  };
  return { page, origin, field, login, privateSession, fits, desk, profile: group('pe'), owner: group('od'),
    sales: group('sd'), trial: group('trial'), channels: group('ch') };
}

async function fieldTest(t, useWebKit) {
  const { organizer, feed, handle, call } = await memoryDesk(t);
  const account = await organizer(true);
  const browser = await chromium.launch({ headless: true, args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-background-networking'
  ] });
  const errors = [];
  let secondBrowser, server;
  // PGlite has one connection. Serialize only the database work. The four
  // users still navigate, poll for menu changes and reload independently.
  let pending = Promise.resolve();
  const serial = request => {
    const step = pending.then(() => handle(request));
    pending = step.catch(() => {});
    return step;
  };
  let phase = 'open browsers';
  const stage = name => { phase = name; t.diagnostic(name); };
  try {
    server = await fixtureServer(serial, errors);
    if (useWebKit) secondBrowser = await webkit.launch({ headless: true });
    const organizerBrowser = useWebKit === 'organizer' ? secondBrowser : browser;
    const ownerBrowser = useWebKit === 'owner' ? secondBrowser : browser;
    const host = await device(organizerBrowser, 390, server, errors);
    const phone = await device(ownerBrowser, 360, server, errors);
    const laptop = await device(organizerBrowser, 1280, server, errors);
    const visitor = await device(ownerBrowser, 320, server, errors);
    stage('Organizer builds a stand on a phone');
    await host.login(account.login, account.password, 'en');
    await host.desk('new').click();
    await host.privateSession();
    await host.field('name').fill('Puesto de prueba');
    await host.field('landmark.es').fill('Junto a la pared naranja');
    await host.field('hours.es').fill('Todos los días de 18 a 23 h');
    const cash = host.page.locator('input[name=payments][value=cash]');
    if (!await cash.isChecked()) await cash.locator('..').click();
    await host.profile('next').click();
    await host.page.locator('[data-template=taco]').click();
    await host.field('item.price').fill('24');
    await host.page.locator('[data-template=order]').click();
    await host.field('item.price').nth(1).fill('65');
    await host.profile('next').click();
    await host.profile('review').click();
    await host.desk('issue').click();
    assert.equal(await host.page.locator('.private-code canvas').count(), 0);
    await host.field('approve').check();
    await host.desk('issue').click();
    stage('Separate QR and spoken digits give the owner an independent account');
    await scan(host, phone, 'claim');
    await host.fits();
    await host.desk('show-pin').click();
    const pin = (await host.desk('pin').innerText()).replace(/\s/g, '');
    assert.ok(/^\d{6}$/.test(pin));
    await phone.field('pin').fill(pin);
    await phone.desk('preview').click();
    await phone.desk('accept').waitFor();
    assert.ok((await phone.page.locator('main').innerText()).includes('Puesto de prueba'));
    const password = randomUUID();
    await phone.field('password').fill(password);
    await phone.field('confirm').fill(password);
    await phone.field('remember').check();
    await phone.field('approve').check();
    await phone.desk('accept').click();
    const login = await phone.desk('alias').innerText();
    assert.ok(login && login !== account.login);
    assert.ok((await phone.desk('backup-code').innerText()).replace(/-/g, '').length === 40);
    await phone.field('saved').check();
    await phone.desk('continue').click();
    await phone.page.locator('.od-desk').waitFor();
    await phone.privateSession();
    await phone.page.reload();
    await phone.page.locator('[data-od-status=open]').click();
    await phone.page.locator('[data-od-minutes="120"]').click();
    await phone.owner('publish').click();
    await phone.owner('success').waitFor();
    const status = await call({ action: 'me' }, account);
    assert.ok(!status.pending.length && status.businesses.length === 1);
    assert.deepEqual(await feed(), []);
    stage('Customer opens the second QR and builds a bilingual order');
    await phone.owner('share').click();
    await phone.desk('start-trial').click();
    await scan(phone, visitor, 'view');
    await visitor.trial('menu').waitFor();
    await visitor.fits();
    assert.equal(await visitor.page.locator('a[href^=https]').count(), 0);
    assert.equal(await visitor.page.locator('.od-desk, [data-sd], [data-desk=backup-code]').count(), 0);
    await visitor.trial('plus').first().click();
    await visitor.desk('language').click();
    await visitor.trial('plus').first().click();
    assert.ok((await visitor.trial('total').innerText()).includes('48'));
    await visitor.trial('review').click();
    await visitor.trial('card').waitFor();
    stage('Laptop price change invalidates an open quote until the customer accepts');
    await laptop.login(login, password);
    const first = laptop.page.locator('[data-od-price]').first();
    const item = await first.getAttribute('data-od-price');
    await first.click();
    await laptop.owner('price-input').fill('27');
    await currency(laptop.owner('price-input'));
    await laptop.owner('price-save').click();
    await laptop.owner('success').waitFor();
    await laptop.privateSession();
    await laptop.fits();
    await visitor.trial('changes').waitFor({ timeout: 30000 });
    assert.equal(await visitor.trial('card').count(), 0);
    const changes = await visitor.trial('changes').innerText();
    assert.ok(changes.includes('24') && changes.includes('27'));
    await visitor.trial('accept').click();
    await visitor.trial('review').click();
    assert.ok((await visitor.trial('card').innerText()).includes('54'));
    await visitor.fits();
    await phone.desk('end-trial').click();
    await visitor.page.locator('h1').filter({ hasText: /Esta prueba terminó|This test ended/ }).first()
      .waitFor({ timeout: 30000 });
    assert.equal(await visitor.trial('card').count(), 0);
    stage('Owner records a sale on the phone and sees the new balance on the laptop');
    await phone.page.reload();
    const sale = phone.sales;
    await phone.owner('sales').click();
    await sale('opening').fill('200');
    await currency(sale('opening'));
    await sale('open').click();
    await sale('plus-' + item).click();
    await sale('plus-' + item).click();
    await sale('checkout').click();
    await sale('cash').fill('100');
    await currency(sale('cash'));
    assert.ok((await sale('change').innerText()).includes('46'));
    await sale('sale').click();
    await sale('success').waitFor();
    await laptop.owner('sales').click();
    await laptop.sales('tab-shift').click();
    assert.ok((await laptop.page.locator('main').innerText()).includes('254'));
    stage('Supplies, closing cash, CSV and seven-day report agree');
    await sale('tab-expense').click();
    await sale('expense-amount').fill('18.50');
    await currency(sale('expense-amount'));
    await sale('category-supplies').click();
    await sale('expense-method-cash').click();
    await sale('expense').click();
    await sale('success').waitFor();
    await sale('tab-shift').click();
    await sale('counted').waitFor();
    assert.ok((await phone.page.locator('main').innerText()).includes('235.50'));
    await sale('counted').fill('235.50');
    await currency(sale('counted'));
    await sale('close').click();
    await sale('confirm').click();
    await sale('last-close').click();
    const [file] = await Promise.all([phone.page.waitForEvent('download'), sale('csv').click()]);
    const stream = await file.createReadStream();
    let csv = '';
    for await (const bytes of stream) csv += bytes.toString('utf8');
    assert.ok(file.suggestedFilename().endsWith('.csv') && csv.includes('18.50') && csv.includes('235.50'));
    await sale('week').click();
    const report = await sale('week-report').innerText();
    assert.ok(report.includes('54') && report.includes('18.50') && /pastor/i.test(report));
    await phone.fits();
    await sale('back').click();
    stage('Delivery examples and bilingual WhatsApp replies remain local');
    await phone.owner('channels').click();
    const ch = phone.channels;
    await ch('practice-example').click();
    await ch('preview-uberEats').waitFor();
    await ch('preview-rappi').waitFor();
    assert.equal(await ch('practice').locator('a').count(), 0);
    assert.equal(await ch('save').count() + await ch('share').count(), 0);
    await ch('template').selectOption('ready');
    const spanish = await ch('preview').inputValue();
    await ch('lang-en').click();
    const english = await ch('preview').inputValue();
    assert.ok(spanish && english && spanish !== english);
    await ch('practice-clear').click();
    assert.equal(await ch('preview-uberEats').count() + await ch('preview-rappi').count(), 0);
    await phone.fits();
    assert.deepEqual(await feed(), []);
    assert.deepEqual(errors, []);
  } catch (error) {
    // Keep links, one-time codes, recovery credentials and cookies out of logs.
    const line = String(error.stack).match(/field\.mjs:\d+:\d+/)?.[0] || 'unknown step';
    throw Error(phase + ' failed at ' + line + ' (' + error.name + ', page errors ' + errors.length + ')');
  } finally {
    await Promise.all([browser.close(), secondBrowser?.close()]);
    await server?.close();
    await pending;
  }
}

if (process.env.HOLA_FIELD_WEBKIT === '1') {
  test('WebKit organizer and laptop, Chromium owner and customer', t => fieldTest(t, 'organizer'));
  test('Chromium organizer and laptop, WebKit owner and customer', t => fieldTest(t, 'owner'));
} else {
  test('Four Chromium profiles from phone setup to closing the register', t => fieldTest(t));
}
