'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase, MASTER, useSession, Loading, ErrorBox, Sheet } from '@/lib/ui';

async function api(method, body) {
  try {
    const { data } = await supabase.auth.getSession();
    const r = await fetch('/api/team', { method, headers: { authorization: 'Bearer ' + data.session?.access_token }, body: body && JSON.stringify(body) });
    return await r.json();
  } catch { return { error: 'Could not reach the server. Try again.' }; }
}
const role = ['role', 'Access', { options: [['editor', 'Editor: add and edit'], ['viewer', 'View only']] }];
const name = ['name', 'Name', { required: true }];

export default function Team() {
  const session = useSession();
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const isAdmin = session?.user.email === MASTER;
  const load = useCallback(async () => {
    setError('');
    const r = await api('GET');
    if (r.error) setError(r.error); else setPeople(r.people);
  }, []);
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);
  if (session === undefined) return <Loading />;
  if (!isAdmin) return <main className="login"><p>Only the admin can open this page.</p><Link href="/">Go home</Link></main>;

  const save = method => async v => {
    const r = await api(method, v);
    if (r.error) return r.error;
    load();
  };
  async function remove(p) {
    if (!confirm('Remove access for ' + p.name + '?')) return;
    const r = await api('DELETE', p);
    if (r.error) setError(r.error); else load();
  }
  return <main>
    <header><Link href="/">Back</Link></header>
    <h1>Team access</h1>
    <ErrorBox error={error} retry={load} />
    {!people ? (!error && <Loading />) : <>
      <ul>
        {people.map(p => <li key={p.user_id}>
          <div><b>{p.name}</b><small>{p.email}<br />{p.role === 'editor' ? 'Editor' : 'View only'}</small></div>
          <div className="side"><button className="link" onClick={() => setForm(p)}>Edit</button><button className="link red" onClick={() => remove(p)}>Remove</button></div>
        </li>)}
      </ul>
      {!people.length && <p className="empty">Nobody else has access yet.</p>}
      <button className="btn wide" onClick={() => setForm({ role: 'viewer' })}>Add person</button>
    </>}
    {form && (form.user_id
      ? <Sheet title="Edit access" initial={form} fields={[name, role, ['password', 'New password (optional)', { type: 'password', minLength: 8 }]]} onSave={save('PATCH')} onClose={() => setForm(null)} />
      : <Sheet title="Add person" initial={form} fields={[name, ['email', 'Email', { type: 'email', required: true }], ['password', 'Temporary password', { type: 'password', required: true, minLength: 8 }], role]} onSave={save('POST')} onClose={() => setForm(null)} />)}
  </main>;
}
