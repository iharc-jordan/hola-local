import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { statusOf, findOptions, simulated, whatsappLink, quoteChanges } from '../web/logic.js';
import { playaDay } from '../web/special.js';

const samples = JSON.parse(readFileSync(new URL('../web/demo.json',import.meta.url)));
const now = Date.parse('2026-12-30T06:00:00Z');
const sample = { ...samples[0], until: null, updatedAt: null };
const closed = { mode:'closed', day: playaDay(now), opens:null, closes:null };
const overnight = { mode:'hours', day: playaDay(now,-1), opens:'18:00', closes:'01:00' };

test('A scheduled closure becomes relevant after the previous night finishes', () => {
  const stand = { ...sample, specialHours:[overnight,closed] };
  const feed = {demo:true, stands:[stand]};
  assert.equal(statusOf(stand,feed,now-1).state,'unknown');
  assert.equal(statusOf(stand,feed,now).scheduled,true);
  assert.equal(findOptions(feed,{budget:{people:2,limit:200}},now).length,0);
  assert.equal(statusOf(stand,feed,now+86400000).state,'unknown');
  assert.equal(statusOf(stand,{demo:false,offline:true},now).state,'unknown');
  stand.updatedAt = new Date(now).toISOString();
  stand.until = new Date(now+60000).toISOString();
  assert.equal(statusOf(stand,feed,now).open,true);
  assert.equal(statusOf(stand,feed,now+60000).scheduled,true);
  stand.until = new Date(now+86400000).toISOString();
  assert.equal(statusOf(stand,feed,now).open,false);
  stand.until = new Date(now+60000).toISOString();
  stand.status = 'rain';
  assert.equal(statusOf(stand,feed,now).state,'rain');
});

test('A price-only change refreshes a budget and flags the saved selection without faking a live update', () => {
  const feed = {demo:true,stands:[sample]};
  const before = simulated(feed,new Map());
  const after = simulated(feed,new Map([[sample.id,{prices:{pastor:110,gringa:105}}]]));
  assert.equal(after.stands[0].updatedAt,null);
  const picks = {budget:{people:2,limit:200}};
  assert.equal(findOptions(before,picks,now).length,1);
  assert.equal(findOptions(after,picks,now).length,0);
  const changes = quoteChanges(after.stands[0].items,new Map([['pastor',2]]),
    new Map([['pastor',{price:75,name:sample.items[0].name.es}]]));
  assert.equal(changes[0].price,110);
  const real = {demo:false,stands:[sample]};
  assert.equal(simulated(real,new Map([[sample.id,{withdrawn:true}]])),real);
});

test('Equal availability rotates in Playa calendar days with no paid position', () => {
  const feed = {demo:false, stands:['one','two','three'].map(id => ({...sample,id}))};
  const first = n => findOptions(feed,{},n)[0].stand.id;
  assert.equal(first(now),first(now+1000));
  assert.equal(first(now),first(now+3*86400000));
  assert.equal(new Set([0,1,2].map(i=>first(now+i*86400000))).size,3);
  const available = { ...feed.stands[1], status:'open', updatedAt:new Date(now).toISOString(),
    until:new Date(now+60_000).toISOString() };
  feed.stands[1] = available;
  assert.equal(first(now),'two');
  const paused = { ...available, whatsapp:'10000000000', status:'rain',
    updatedAt:new Date().toISOString(), until:new Date(Date.now()+60000).toISOString() };
  assert.equal(whatsappLink(paused,feed,'Order'),null);
});
