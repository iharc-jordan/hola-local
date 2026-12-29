import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import qrcode from '../../web/vendor/qrcode.js';
import config from '../../web/config.json' with { type: 'json' };
import { memoryDesk } from './desk-fixture.mjs';
import { claimFromScreen } from './owner-browser.mjs';

// Portable browser-only version of the iPhone-to-web handoff. Both use
// the same scanner and same web app. Here the QR comes from the web encoder.
function image(ticket) {
  const qr = qrcode(0, 'M');
  qr.addData(config.site + '/manage.html?lang=es#claim=' + ticket.token);
  qr.make();
  const size = qr.getModuleCount(), width = (size + 8) * 8;
  const output = new PNG({ width, height: width });
  output.data.fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!qr.isDark(y, x)) continue;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const i = 4 * (((y + 4) * 8 + r) * width + (x + 4) * 8 + c);
      output.data.fill(0, i, i + 3);
    }
  }
  return PNG.sync.write(output).toString('base64');
}

test('Scan a private menu, accept, reopen, mark open and edit the price', async t => {
  const { call, organizer, feed, handle } = await memoryDesk(t);
  const op = await organizer(true);
  const phrase = es => ({ es, en: es });
  const profile = {
    id: 'test-scan', name: 'Test Stand', kind: 'food', art: 'tacos',
    tagline: phrase('Tacos'), landmark: phrase('At the blue awning'), hours: phrase('Every night'),
    payments: ['cash'], mapsUrl: null, whatsapp: null,
    items: [{ id: 'pastor', name: phrase('Taco al pastor'), detail: phrase('1 taco'), price: 25, meal: false }]
  };
  const ticket = await call({ action: 'issue', profile, approve: true, terms: 'in-person-v1' }, op);
  await claimFromScreen({ image: image(ticket), pin: ticket.pin.split('').join(' ') }, ticket, handle);
  const state = await call({ action: 'me' }, op);
  assert.equal(state.pending.length, 0);
  assert.ok(state.businesses.some(b => b.id === ticket.id));
  assert.deepEqual(await feed(), []);
});
