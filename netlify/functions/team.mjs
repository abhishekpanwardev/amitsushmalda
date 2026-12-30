// Runs on Netlify's server, so the secret key never reaches the browser
import { createClient } from '@supabase/supabase-js';

const MASTER = 'amitkumar.grak@gmail.com';
const reply = (data, status = 200) => Response.json(data, { status });

export default async req => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return reply({ error: 'Add SUPABASE_SECRET_KEY in Netlify, then redeploy.' }, 500);
  const db = createClient(url, key, { auth: { persistSession: false } });

  const token = req.headers.get('authorization')?.replace('Bearer ', '');
  const { data } = await db.auth.getUser(token || 'none');
  if (data?.user?.email !== MASTER) return reply({ error: 'Only the admin can do this.' }, 403);

  const fail = e => reply({ error: e.message }, 400);
  if (req.method === 'GET') {
    const r = await db.from('members').select('*').order('name');
    return r.error ? fail(r.error) : reply({ people: r.data });
  }
  const b = await req.json();
  const role = b.role === 'editor' ? 'editor' : 'viewer';

  if (req.method === 'POST') {
    const u = await db.auth.admin.createUser({ email: b.email, password: b.password, email_confirm: true });
    if (u.error) return fail(u.error);
    const r = await db.from('members').insert({ user_id: u.data.user.id, email: u.data.user.email, name: b.name, role });
    if (r.error) { await db.auth.admin.deleteUser(u.data.user.id); return fail(r.error); }
    return reply({ ok: true });
  }

  // Edit and remove only work on people in the team list, never on the admin
  const found = await db.from('members').select('user_id').eq('user_id', b.user_id).single();
  if (found.error) return fail(found.error);
  if (req.method === 'PATCH') {
    if (b.password) {
      const p = await db.auth.admin.updateUserById(b.user_id, { password: b.password });
      if (p.error) return fail(p.error);
    }
    const r = await db.from('members').update({ name: b.name, role }).eq('user_id', b.user_id);
    return r.error ? fail(r.error) : reply({ ok: true });
  }
  if (req.method === 'DELETE') {
    const r = await db.auth.admin.deleteUser(b.user_id);
    return r.error ? fail(r.error) : reply({ ok: true });
  }
  return reply({ error: 'Not allowed' }, 405);
};

export const config = { path: '/api/team' };
