'use client';
import { useState } from 'react';
import Link from 'next/link';
import { supabase, useSession, Loading, ErrorBox, Button, Password } from '@/lib/ui';

export default function Reset() {
  const session = useSession();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  if (session === undefined) return <Loading />;

  async function save(e) {
    e.preventDefault(); setError('');
    if (password !== again) return setError('The two passwords do not match.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(error.message); else setDone(true);
  }
  return <main className="login">
    <h1>New password</h1>
    {!session ? <div className="card"><p>This reset link is invalid or expired. Ask for a new one.</p><Link className="btn" href="/">Go to login</Link></div>
      : done ? <div className="card"><div className="msg good">Password changed.</div><Link className="btn" href="/">Open app</Link></div>
      : <form className="card" onSubmit={save}>
          <Password label="New password" value={password} onChange={setPassword} auto="new-password" />
          <Password label="Repeat password" value={again} onChange={setAgain} auto="new-password" />
          <ErrorBox error={error} />
          <Button busy={busy}>Save password</Button>
        </form>}
  </main>;
}
