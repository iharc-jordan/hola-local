import test from 'node:test';
import assert from 'node:assert/strict';
import { bridge } from '../web/api/desk.mjs';
import config from '../web/config.json' with {type:'json'};
import { createDesk } from '../supabase/functions/market-desk/desk.mjs';

const headers={origin:config.site,'content-type':'application/json','x-hola-client':'desk-v2','sec-fetch-site':'same-origin'};
const req=(data,h={})=>new Request(config.site+'/api/desk',{method:'POST',headers:{...headers,...h},body:JSON.stringify(data)});
const sid='a'.repeat(64);
const send=(payload,status=200)=>async()=>Response.json(payload,{status});

test('the bridge rejects cross-site, form and oversized requests before forwarding',async()=>{
  const forbidden=()=>{throw Error('Unexpected request')};
  assert.equal((await bridge(new Request(config.site),forbidden)).status,405);
  for(const [header,status] of [[{origin:'https://example.org'},403],[{'sec-fetch-site':'same-site'},403],
    [{'x-hola-client':''},403],[{'content-type':'text/plain'},415],[{'content-length':999999},413]])
    assert.equal((await bridge(req({action:'me'},header),forbidden)).status,status);
  assert.equal((await bridge(req({action:'me',extra:'a'.repeat(135000)}),forbidden)).status,413);
});
test('sessions only travel in secure host cookies, remembered only by request',async()=>{
  for(const remember of [true,false]){
    const response=await bridge(req({action:'login',remember}),send({_session:sid,maxAge:9e8,role:'owner'}));
    const header=response.headers.get('set-cookie');
    assert.ok(header.startsWith('__Host-hola-desk='+sid+';'));
    for(const key of ['Secure','Path=/','HttpOnly','SameSite=Strict'])assert.ok(header.includes(key));
    assert.equal(header.includes('Max-Age='),remember);
    if(remember)assert.ok(header.endsWith('Max-Age=2592000'));
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.deepEqual(await response.json(),{role:'owner'});
  }
});
test('the bridge forwards only the session cookie and the expected fixed endpoint',async()=>{
  let selected;
  const service=async(url,opts)=>{selected={url,opts};return Response.json({_clear:true})};
  const response=await bridge(req({action:'logout'},{cookie:'ignore=a; __Host-hola-desk='+sid,authorization:'discard','x-hola-session':'invalid'}),service);
  assert.equal(selected.url,config.endpoint+'/functions/v1/market-desk');
  assert.deepEqual(selected.opts.headers,{'content-type':'application/json',apikey:config.publishableKey,'x-hola-session':sid});
  assert.match(response.headers.get('set-cookie'),/Max-Age=0/);
  assert.deepEqual(await response.json(),{});
  const bad=await bridge(req({action:'me'}),send({error:'session',ignored:true},401));
  assert.match(bad.headers.get('set-cookie'),/Max-Age=0/);
  assert.deepEqual(await bad.json(),{error:'session'});
});
test('the edge accepts no browser cookie or forged client role as credentials',async()=>{
  const handle=createDesk({});
  const response=await handle(req({action:'me',role:'organizer'},{cookie:'__Host-hola-desk='+sid}));
  assert.equal(response.status,401);
  assert.equal(response.headers.has('access-control-allow-origin'),false);
  assert.deepEqual(await response.json(),{error:'session'});
  assert.equal((await handle(req({action:'login',login:'1'}))).status,401);
  assert.equal((await handle(req({action:'login',extra:'x'.repeat(136000)}))).status,413);
  assert.equal((await handle(req({action:'login'},{'content-type':'text/plain'}))).status,415);
});
