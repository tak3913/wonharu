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
