'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase, Loading, ErrorBox, Button, Password } from '@/lib/ui';
import { useProfile, logout } from '@/lib/menu';

export default function Settings() {
  const { session, name, email, role } = useProfile();
  const router = useRouter();
  const [newName, setNewName] = useState(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  useEffect(() => { if (session === null) router.replace('/'); }, [session, router]);
  if (!session) return <Loading />;

  async function save(e, what, change, message) {
    e.preventDefault(); setBusy(what); setError(''); setDone('');
    const { error } = await supabase.auth.updateUser(change);
    setBusy('');
    if (error) return setError(error.message);
    setDone(message); setPassword('');
  }

  return <main>
    <header><Link href="/">Back</Link></header>
    <section className="hero">
      <h1>{name}</h1>
      <p>{email}</p>
      <p>{role}</p>
    </section>
    <h2>Profile</h2>
    <ErrorBox error={error} />
    {done && <div className="msg good" role="status">{done}</div>}
    <form className="card" onSubmit={e => save(e, 'name', { data: { name: (newName ?? name).trim() } }, 'Name saved.')}>
      <label>Your name<input required value={newName ?? name} onChange={e => setNewName(e.target.value)} /></label>
      <Button busy={busy === 'name'}>Save name</Button>
    </form>
    <h2>Password</h2>
    <form className="card" onSubmit={e => save(e, 'pw', { password }, 'Password changed.')}>
      <Password label="New password" value={password} onChange={setPassword} auto="new-password" />
      <Button busy={busy === 'pw'}>Change password</Button>
    </form>
    <button className="btn ghost wide" onClick={logout}>Log out</button>
  </main>;
}
