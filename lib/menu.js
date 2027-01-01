'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase, MASTER, useSession } from '@/lib/ui';

// Logged-in person: name from their profile, then from the team list, then from the email
export function useProfile() {
  const session = useSession();
  const user = session?.user;
  const [member, setMember] = useState(null);
  useEffect(() => {
    if (!user?.id || user.email === MASTER) return;
    supabase.from('members').select('name, role').eq('user_id', user.id).maybeSingle().then(({ data }) => setMember(data));
  }, [user?.id, user?.email]);
  return {
    session,
    email: user?.email || '',
    name: user?.user_metadata?.name || member?.name || user?.email?.split('@')[0] || '',
    role: user?.email === MASTER ? 'Admin' : member?.role === 'editor' ? 'Editor' : member ? 'View only' : '',
  };
}

export const logout = async () => { await supabase.auth.signOut(); location.replace('/'); };

export default function ProfileMenu() {
  const { name, email, role } = useProfile();
  const [open, setOpen] = useState(false);
  return <div className="menu">
    <button className="avatar" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(!open)}>{name.charAt(0).toUpperCase()}</button>
    {open && <>
      <div className="away" onClick={() => setOpen(false)} />
      <div className="drop">
        <b>{name}</b><small>{email}<br />{role}</small>
        <Link href="/settings">Profile and settings</Link>
        <button onClick={logout}>Log out</button>
      </div>
    </>}
  </div>;
}
