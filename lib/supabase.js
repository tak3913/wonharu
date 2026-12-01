import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_ANON_KEY;

export const configured = Boolean(url && key);

export function supabaseFor(token) {
  if (!configured) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  });
}

export function serviceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function requireUser(req, res, next) {
  if (!configured) return res.status(503).json({ error: 'Supabase 설정이 필요합니다.' });
  const token = req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: '로그인이 필요합니다.' });
  const client = supabaseFor(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: '로그인이 만료되었습니다.' });
  req.user = data.user;
  req.supabase = client;
  next();
}

export async function daylogResult(promise) {
  const { data, error } = await promise;
  if (!error) return data;
  const code = error.code || '';
  throw Object.assign(new Error('DAYLOG database request failed'), {
    status: ({ '40001': 409, P0002: 404, '42501': 404, PT403: 403, PT429: 429, '23505': 409 })[code] || (code.startsWith('22') ? 400 : 503),
  });
}
