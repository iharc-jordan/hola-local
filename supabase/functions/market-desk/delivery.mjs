// The exact public restaurant URL only. Never store campaign codes, customer
// locations, referral parameters or fragments pasted from a sharing sheet.
export function cleanDelivery(value,kind) {
  if(typeof value!=='string')return null;
  const raw=value.trim();
  if(!/^https:\/\//i.test(raw)||raw.length>8192||/[\\\u0000-\u001f\u007f]/.test(raw))return null;
  let u;
  try{u=new URL(raw)}catch{return null}
  if(u.username||u.password||u.port||!/^https:\/\/[a-z0-9.-]+\//i.test(raw))return null;
  const path=u.pathname.replace(/\/$/,'');
  if(path.length>400||/\/\.|%2e/i.test(raw.split(/[?#]/)[0]))return null;
  const service=kind==='uberEats'?'ubereats.com':kind==='rappi'?'rappi.com.mx':'';
  if(!service||![service,'www.'+service].includes(u.hostname))return null;
  if(kind==='uberEats'&&!/^\/(?:(?:mx|mx-en)\/)?store\/(?:[a-zA-Z0-9._~-]|%[A-Fa-f0-9]{2}){1,280}\/[a-zA-Z0-9_-]{10,64}$/.test(path))return null;
  if(kind==='rappi'&&!/^\/restaurantes\/[0-9]{4,15}-(?:[a-zA-Z0-9._~-]|%[A-Fa-f0-9]{2}){1,280}$/.test(path))return null;
  try{
    if(!/^[\p{L}\p{M}\p{N}./_~-]+$/u.test(decodeURIComponent(path))||/%2f/i.test(path))return null;
  }catch{return null}
  return 'https://www.'+service+path;
}
