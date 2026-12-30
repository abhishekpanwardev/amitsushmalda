'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://missing.supabase.co',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'missing'
);
export const MASTER = 'amitkumar.grak@gmail.com';
export const money = n => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(n || 0);

export function useSession() {
  const [session, setSession] = useState(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY' && location.pathname !== '/reset') location.replace('/reset');
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

export function useRole(session) {
  const [role, setRole] = useState();
  const id = session?.user.id, email = session?.user.email;
  useEffect(() => {
    if (!id) return setRole(undefined);
    if (email === MASTER) return setRole('admin');
    supabase.from('members').select('role').eq('user_id', id).maybeSingle()
      .then(({ data, error }) => setRole(error ? 'error' : data?.role ?? null));
  }, [id, email]);
  return role;
}

export const Loading = () => <div className="center"><span className="spin" aria-label="Loading" /></div>;

export function ErrorBox({ error, retry }) {
  if (!error) return null;
  return <div className="msg bad" role="alert">{error}{retry && <button className="link" onClick={retry}>Try again</button>}</div>;
}

export function Button({ busy, children, className = '', ...p }) {
  return <button {...p} className={'btn ' + className} disabled={busy || p.disabled}>
    {busy ? <span className="spin small" aria-label="Working" /> : children}
  </button>;
}

export function Password({ label, value, onChange, auto }) {
  const [show, setShow] = useState(false);
  return <label>{label}
    <span className="pw">
      <input type={show ? 'text' : 'password'} value={value} autoComplete={auto} required minLength={6}
        onChange={e => onChange(e.target.value)} />
      <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
    </span>
  </label>;
}

// Bottom-sheet form, used to add and edit clients and entries
export function Sheet({ title, fields, initial, onSave, onClose }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    const problem = await onSave(v);
    setBusy(false);
    if (problem) setError(problem); else onClose();
  }
  return <div className="shade">
    <form className="sheet" onSubmit={submit}>
      <h2>{title}</h2>
      {fields.map(([key, label, props = {}]) => <label key={key}>{label}
        {props.options
          ? <select value={v[key]} onChange={e => setV({ ...v, [key]: e.target.value })}>{props.options.map(([o, t]) => <option key={o} value={o}>{t}</option>)}</select>
          : <input {...props} value={v[key] ?? ''} onChange={e => setV({ ...v, [key]: e.target.value })} />}
      </label>)}
      <ErrorBox error={error} />
      <Button busy={busy}>Save</Button>
      <button type="button" className="link" disabled={busy} onClick={onClose}>Cancel</button>
    </form>
  </div>;
}

export const clientFields = [
  ['name', 'Name (required)', { required: true }],
  ['niss', 'NISS', { inputMode: 'numeric' }],
  ['nif', 'NIF', { inputMode: 'numeric' }],
  ['extra', 'Extra info'],
];
export const cleanClient = v => ({ name: v.name.trim(), niss: v.niss || null, nif: v.nif || null, extra: v.extra || null });
