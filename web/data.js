// Only the Supabase publishable client key is shipped. Access control lives in Postgres.
import { DURATIONS, STATES } from './logic.js';
import { validPrice, validSchedule, validSpecialHours } from './special.js';

let setup;
let session = null; // A reload signs the owner out. No password or refresh token in storage.
let originTime = 0;
let previous = null;
let readVersion = 0;
const freshness = 30 * 86400000;
const getConfig = async () => {
  if (setup) return setup;
  const res = await fetch('./config.json', { cache: 'no-store' });
  if (!res.ok) throw Error('No configuration');
  const config = await res.json();
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.endpoint) ||
      !config.publishableKey.startsWith('sb_publishable_')) throw Error('Invalid configuration');
  setup = config;
  return config;
};

async function request(route, { body = null, token = null, method = body ? 'POST' : 'GET' } = {}) {
  const { endpoint, publishableKey } = await getConfig();
  const headers = { apikey: publishableKey, Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9500);
  try {
    const response = await fetch(endpoint + route, {
      method, headers, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: controller.signal, redirect: 'error', body: body ? JSON.stringify(body) : undefined
    });
    if (!response.ok) {
      if (response.status === 401 && token && session?.token === token) session = null;
      // Keep server response bodies out of the UI, including all Auth error details.
      throw Object.assign(Error('Request rejected'), { status: response.status });
    }
    return response.status === 204 ? true : await response.json();
  } finally { clearTimeout(timer); }
}

async function examples(offline = false) {
  const r = await fetch('./demo.json');
  if (!r.ok) throw Error('No examples');
  const data = await r.json();
  if (!originTime) originTime = Date.now();
  const stands = data.map((s, i) => {
    const age = [8, 21, 45, 0][i] ?? 0;
    const start = originTime - age * 60000;
    return { ...s, whatsapp: null, mapsUrl: null,
      verifiedAt: new Date(originTime - 86400000 * (i + 1)).toISOString(),
      updatedAt: age ? new Date(start).toISOString() : null,
      until: age ? new Date(start + 120 * 60000).toISOString() : null };
  });
  return { demo: true, stands, offline };
}

export const isCurrent = s => typeof s?.id === 'string' && !s.id.startsWith('demo-') &&
  Date.parse(s.verifiedAt) > Date.now() - freshness;

// An empty public result means the listing is no longer available. A failed
// request is different: the UI can keep an explicitly offline estimate.
export async function loadStand(id) {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || id.startsWith('demo-')) {
    throw Error('Invalid public listing');
  }
  const version = ++readVersion;
  const rows = await request('/rest/v1/stands?select=*&id=eq.' + encodeURIComponent(id) + '&limit=1');
  if (!Array.isArray(rows) || rows.length > 1 ||
      (rows.length && (rows[0]?.id !== id || !Array.isArray(rows[0].items)))) throw Error('Invalid response');
  const current = isCurrent(rows[0]) ? rows[0] : null;
  if (version === readVersion && previous) {
    previous = current ? previous.map(row => row.id === id ? current : row) :
      previous.filter(row => row.id !== id);
  }
  return current;
}

export async function loadFeed(forceExamples = false) {
  if (forceExamples) return examples();
  const version = ++readVersion;
  try {
    const rows = await request('/rest/v1/stands?select=*&order=id.asc');
    if (!Array.isArray(rows)) throw Error('Invalid response');
    const current = rows.filter(isCurrent);
    if (version === readVersion) previous = current;
    if (current.length) return { demo: false, offline: false, stands: current };
  } catch {
    // Never turn a failed real vendor link into a different vendor's page.
    if (previous?.length) return { demo: false, offline: true, stands: previous.filter(isCurrent)
      .map(s => ({ ...s, status: 'unknown', unavailable: [], until: null, updatedAt: null, whatsapp: null, mapsUrl: null })) };
    return examples(true);
  }
  return examples();
}

function activeToken() {
  if (session && session.expires > Date.now() + 5000) return session.token;
  session = null;
  return null;
}

export async function currentOwner() {
  const token = activeToken();
  if (!token) return null;
  const assignments = await request('/rest/v1/my_stand?select=id', { token });
  const id = assignments.length === 1 && assignments[0].id;
  if (!id) return null;
  const rows = await request('/rest/v1/stands?select=*&id=eq.' + encodeURIComponent(id), { token });
  return rows.find(s => s.id === id && isCurrent(s)) ?? null;
}

export async function login(email, password) {
  if (session) await logout();
  const r = await request('/auth/v1/token?grant_type=password', { body: { email, password } });
  if (!r.access_token || !r.expires_in) throw Error('Missing session');
  session = { token: r.access_token, expires: Date.now() + r.expires_in * 1000,
    userId: r.user?.id, email: r.user?.email || email };
  try {
    const owner = await currentOwner();
    if (!owner) throw Error('No current listing');
    return owner;
  } catch (error) {
    await logout();
    throw error;
  }
}

async function revoke(token) {
  if (!token) return;
  try { await request('/auth/v1/logout?scope=local', { token, method: 'POST' }); }
  catch { /* Tokens are in memory only and discarded on this device. */ }
}

export async function logout() {
  const token = activeToken();
  session = null;
  await revoke(token);
}

function requireToken() {
  const token = activeToken();
  if (!token) throw Object.assign(Error('Sign in required'), { status: 401 });
  return token;
}

// The server verifies current_password when that project setting is enabled.
// Always obtain a fresh password grant as well and bind it to the signed-in identity.
export const PASSWORD_MIN = 12;

export async function changePassword(current, next) {
  const token = requireToken();
  const user = session;
  if (!user.userId || !user.email || typeof current !== 'string' || !current ||
      typeof next !== 'string' || Array.from(next).length < PASSWORD_MIN || current === next) {
    throw Error('Invalid password request');
  }
  let fresh;
  try {
    const proof = await request('/auth/v1/token?grant_type=password', {
      body: { email: user.email, password: current }
    });
    fresh = proof.access_token;
    if (!fresh || proof.user?.id !== user.userId || activeToken() !== token) throw Error('Verification failed');
    const result = await request('/auth/v1/user', { token: fresh, method: 'PUT',
      body: { current_password: current, password: next } });
    if (session === user) session = null;
    await revoke(token);
    if (result?.id !== user.userId) throw Error('Verification failed');
  } finally {
    // Never install the second session. Drop it even after an unsuccessful change.
    if (fresh !== token) await revoke(fresh);
  }
}

export async function updateStand(id, {status, minutes, unavailable}) {
  const token = activeToken();
  if (!token || !DURATIONS.includes(minutes) || !STATES.includes(status) ||
      !Array.isArray(unavailable)) throw Error('Bad update');
  const ok = await request('/rest/v1/rpc/set_stand_status', { token, body: {
    p_id: id, p_status: status, p_minutes: minutes, p_unavailable: status === 'open' ? unavailable : []
  }});
  if (ok !== true) throw Error('Update rejected');
  const updated = await currentOwner();
  if (!updated || updated.id !== id) throw Error('Verification failed');
  return updated;
}

// Price and schedule changes are independent of the live-status timer. Re-read
// the authenticated view after each write before showing a success message.
async function editStand(id, rpc, patch, verify) {
  const token = requireToken();
  const ok = await request('/rest/v1/rpc/' + rpc, { token, body: { p_id: id, ...patch } });
  if (ok !== true) throw Error('Update rejected');
  if (activeToken() !== token) throw Error('Session changed');
  const updated = await currentOwner();
  if (activeToken() !== token || !updated || updated.id !== id || !verify(updated)) {
    throw Error('Verification failed');
  }
  return updated;
}

export async function setItemPrice(id, { item, expected, price }) {
  if (typeof item !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(item) ||
      !validPrice(expected) || !validPrice(price) || price === expected) throw Error('Invalid price');
  return editStand(id, 'set_item_price', { p_item: item, p_expected: expected, p_price: price },
    stand => stand.items.some(i => i.id === item && i.price === price));
}

export async function setSpecialHours(id, entry) {
  if (!validSchedule(entry)) throw Error('Invalid schedule');
  const { day, mode, opens, closes } = entry;
  return editStand(id, 'set_special_hours', {
    p_day: day, p_mode: mode, p_opens: opens, p_closes: closes
  }, stand => {
    const saved = validSpecialHours(stand.specialHours).find(e => e.day === day);
    return mode === 'clear' ? !saved : saved?.mode === mode && saved.opens === opens && saved.closes === closes;
  });
}

export async function withdraw(id) {
  const token = activeToken();
  if (!token || await request('/rest/v1/rpc/withdraw_stand', { token, body: { p_id: id } }) !== true)
    throw Error('Withdrawal rejected');
  previous = previous?.filter(s => s.id !== id) ?? null;
  await logout();
}
