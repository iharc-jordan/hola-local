import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {statusOf,tally,findOptions,alternative,spanishMessage,whatsappLink,directionsLink} from '../web/logic.js';

const rows=JSON.parse(readFileSync(new URL('../web/demo.json',import.meta.url)));
const now=1800000000000;
const stamps={updatedAt:new Date(now-200000).toISOString(),until:new Date(now+1000).toISOString()};
const feed={demo:true,offline:false,stands:rows.map(s=>({...s,...stamps}))};
const [one,two,three]=feed.stands;
test('No sample directions, accounts or numbers',()=>{
  assert.equal(new Set(rows.map(s=>s.id)).size,rows.length);
  for(const row of rows) {
    assert.match(row.id,/^demo-/);
    assert.equal(row.whatsapp,null);
    assert.equal(row.mapsUrl,null);
    assert.equal(whatsappLink({...row,whatsapp:'10000000000'},feed,'hello'),null);
    assert.equal(directionsLink({...row,mapsUrl:'https://maps.apple.com/?q=example'},feed),null);
    assert.ok(row.items.every(x=>x.name.en && x.name.es && x.detail.es && x.detail.en && Number.isSafeInteger(x.price) && x.price>0));
  }
});
test('Two diners with a single budget and a backup',()=>{
  let f={budget:{limit:200,people:2}};
  assert.deepEqual(findOptions(feed,f,now).map(o=>o.deal.total),[150,170]);
  assert.equal(alternative(feed,one,f,now).stand.id,two.id);
  assert.equal(findOptions(feed,{budget:{limit:149,people:2}},now).length,0);
  assert.equal(findOptions(feed,{query:'pina pork'},now)[0].stand.id,one.id);
});
test('Orders show Spanish and omit unavailable items',()=>{
  const basket=tally(one,statusOf(one,feed,now),new Map([['pastor',2],['jamaica',2]]));
  assert.equal(basket.total,200);
  assert.match(spanishMessage(one,basket,true,true),/para llevar/);
  assert.equal(tally(two,statusOf(two,feed,now),new Map([['champi',1]])).count,0);
  assert.equal(tally(three,statusOf(three,feed,now),new Map([['coco',1]])).count,0);
  assert.equal(statusOf(two,feed,now+1000).state,'unknown');
  assert.equal(statusOf(two,{demo:false,offline:true},now).state,'unknown');
});
