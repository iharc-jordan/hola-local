import postgres from 'npm:postgres@3.4.8';
import { createDesk } from './desk.mjs';

function service(legacy: string, current: string) {
  const values = JSON.parse(Deno.env.get(current) || '{}');
  const key = values.default || Deno.env.get(legacy);
  if (!key) throw Error('Missing account service configuration');
  return key;
}

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, {
  prepare: false, max: 2, idle_timeout: 15, connect_timeout: 7,
  connection: { application_name: 'hola-local-desk' },
  onnotice: () => {},
});
Deno.serve(createDesk({
  sql, authBase: Deno.env.get('SUPABASE_URL') + '/auth/v1',
  adminKey: service('SUPABASE_SERVICE_ROLE_KEY','SUPABASE_SECRET_KEYS'),
  publicKey: service('SUPABASE_ANON_KEY','SUPABASE_PUBLISHABLE_KEYS'),
}));
