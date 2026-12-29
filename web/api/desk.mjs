// Keep the random login session out of page scripts and browser storage.
// This endpoint is deployed with the site. All authorization happens in the
// market-desk service. The only project key used here is the public one.
import config from '../config.json' with { type: 'json' };

const name = '__Host-hola-desk';
const flags = '; Secure; Path=/; HttpOnly; SameSite=Strict';
const secret = /^[a-f0-9]{64}$/;
const limit = 128 * 1024;
const headers = {
  'Content-Type':'application/json; charset=utf-8',
  'Cache-Control':'no-store, private',
  'CDN-Cache-Control':'no-store',
  'Vercel-CDN-Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Vary':'Cookie, Origin'
};
const respond = (value,status=200,cookie) => new Response(JSON.stringify(value),
  {status, headers:cookie ? {...headers,'Set-Cookie':cookie} : headers});

export async function bridge(request,service=fetch) {
  const h = request.headers;
  if(request.method!=='POST')return respond({error:'invalid'},405);
  // Only the canonical management site may set a cookie. No CORS responses.
  if(h.get('origin')!==config.site || h.get('x-hola-client')!=='desk-v2' ||
    (h.has('sec-fetch-site') && h.get('sec-fetch-site')!=='same-origin'))
    return respond({error:'forbidden'},403);
  if(h.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
    return respond({error:'invalid'},415);
  if(Number(h.get('content-length')||0)>limit)return respond({error:'too_large'},413);
  const cookie = h.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));
  const token = cookie?.slice(name.length+1);
  const upstream = {'content-type':'application/json',apikey:config.publishableKey};
  if(secret.test(token||''))upstream['x-hola-session']=token;
  let body;
  try {
    const bytes = await request.arrayBuffer();
    if(bytes.byteLength>limit)return respond({error:'too_large'},413);
    body=JSON.parse(new TextDecoder().decode(bytes));
    if(typeof body?.action!=='string')throw Error();
  }catch{return respond({error:'invalid'},400)}
  try{
    const response=await service(config.endpoint+'/functions/v1/market-desk',{
      method:'POST',headers:upstream,body:JSON.stringify(body),
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(24000)
    });
    const {_session,_clear,maxAge,...data}=await response.json();
    if(!response.ok){
      const message=/^[a-z_]{2,30}$/.test(data?.error)?data.error:'unavailable';
      return respond({error:message},response.status,message==='session'?name+'='+flags+'; Max-Age=0':undefined);
    }
    let set;
    if(_clear)set=name+'='+flags+'; Max-Age=0';
    else if(_session) {
      if(!secret.test(_session))throw Error();
      const age=Math.min(Number(maxAge)||0,30*86400);
      set=name+'='+_session+flags+(body.remember===true&&age>0?'; Max-Age='+Math.floor(age):'');
    }
    return respond(data,response.status,set);
  }catch{
    return respond({error:'unavailable'},503);
  }
}
export default {fetch:request=>bridge(request)};
