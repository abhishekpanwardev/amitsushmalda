'use client';
import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase, money, useSession, useRole, Loading, ErrorBox, Sheet, clientFields, cleanClient } from '@/lib/ui';

export default function Page() {
  return <Suspense fallback={<Loading />}><Client /></Suspense>;
}

const day = d => d.split('-').reverse().join('/');
const amount = { type: 'number', step: '0.01', min: '0', inputMode: 'decimal' };
const entryFields = [
  ['date', 'Date', { type: 'date', required: true }],
  ['description', 'Description'],
  ['debit', 'Debit (client owes)', amount],
  ['credit', 'Credit (client paid)', amount],
];

function Client() {
  const id = useSearchParams().get('id');
  const session = useSession();
  const router = useRouter();
  const role = useRole(session);
  const canEdit = role === 'admin' || role === 'editor';
  const [client, setClient] = useState(null);
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState('');
  const [entry, setEntry] = useState(null);
  const [editing, setEditing] = useState(false);
  const userId = session?.user.id;

  const load = useCallback(async () => {
    setError('');
    const c = await supabase.from('clients').select('*').eq('id', id).single();
    const e = await supabase.from('entries').select('*').eq('client_id', id).order('date').order('created_at');
    if (c.error || e.error) return setError((c.error || e.error).message);
    setClient(c.data); setEntries(e.data);
  }, [id]);

  useEffect(() => { if (session === null) router.replace('/'); }, [session, router]);
  useEffect(() => { if (userId) load(); }, [userId, load]);

  if (!session) return <Loading />;

  let run = 0;
  const rows = entries.map(e => ({ ...e, balance: (run += Math.round((e.debit - e.credit) * 100)) / 100 }));
  const debit = entries.reduce((t, e) => t + Number(e.debit), 0);
  const credit = entries.reduce((t, e) => t + Number(e.credit), 0);

  function pdf() {
    try {
      const doc = new jsPDF();
      const n = x => Number(x).toFixed(2);
      doc.setFontSize(18); doc.text('AMITSUSHMALDA', 14, 18);
      doc.setFontSize(11);
      const info = doc.splitTextToSize(`Client: ${client.name}\nNIF: ${client.nif || '-'}    NISS: ${client.niss || '-'}\n${client.extra || ''}`, 180);
      doc.text(info, 14, 27);
      autoTable(doc, {
        startY: 30 + info.length * 5,
        head: [['Date', 'Description', 'Debit (EUR)', 'Credit (EUR)', 'Balance (EUR)']],
        body: rows.map(r => [day(r.date), r.description || '', n(r.debit), n(r.credit), n(r.balance)]),
        foot: [['', 'Total', n(debit), n(credit), n(debit - credit)]],
        showFoot: 'lastPage',
        headStyles: { fillColor: [109, 40, 124] }, footStyles: { fillColor: [230, 237, 240], textColor: 20 },
      });
      doc.save(client.name.replace(/[\\/:*?"<>|]/g, '') + '-statement.pdf');
    } catch (e) { setError('Could not create the PDF: ' + e.message); }
  }

  async function saveEntry(v) {
    const row = { client_id: id, date: v.date, description: v.description || null, debit: Number(v.debit) || 0, credit: Number(v.credit) || 0 };
    if (!row.debit && !row.credit) return 'Enter a debit or a credit amount.';
    const table = supabase.from('entries');
    const { error } = v.id ? await table.update(row).eq('id', v.id) : await table.insert(row);
    if (error) return error.message;
    load();
  }
  async function remove(e) {
    if (!confirm('Delete this record?')) return;
    const { error } = await supabase.from('entries').delete().eq('id', e.id);
    if (error) setError(error.message); else load();
  }

  return <main>
    <header><Link href="/">Back</Link><button onClick={() => supabase.auth.signOut()}>Log out</button></header>
    <ErrorBox error={error} retry={load} />
    {!client ? (!error && <Loading />) : <>
      <section className="hero">
        <h1>{client.name}</h1>
        <p>NIF {client.nif || 'not added'}<br />NISS {client.niss || 'not added'}</p>
        {client.extra && <p>{client.extra}</p>}
        <strong>{money(debit - credit)}</strong>
        <p>{debit >= credit ? 'To collect' : 'Paid in advance'}</p>
        {canEdit && <button onClick={() => setEditing(true)}>Edit client</button>}
      </section>

      <div className="row">
        {canEdit && <button className="btn" onClick={() => setEntry({ date: new Date().toLocaleDateString('en-CA') })}>Add record</button>}
        <button className="btn ghost" onClick={pdf}>Download PDF</button>
      </div>
      <div className="totals"><span className="red">Debit {money(debit)}</span><span className="green">Credit {money(credit)}</span></div>
      <ul>
        {[...rows].reverse().map(r => <li key={r.id}>
          <div><b>{r.description || 'Record'}</b><small>{day(r.date)}<br />Balance {money(r.balance)}</small></div>
          <div className="side">
            {r.debit > 0 && <span className="red">Debit {money(r.debit)}</span>}
            {r.credit > 0 && <span className="green">Credit {money(r.credit)}</span>}
            {canEdit && <span><button className="link" onClick={() => setEntry(r)}>Edit</button><button className="link red" onClick={() => remove(r)}>Delete</button></span>}
          </div>
        </li>)}
      </ul>
      {!rows.length && <p className="empty">No records yet. Add the first one.</p>}
    </>}
    {entry && <Sheet title={entry.id ? 'Edit record' : 'Add record'} fields={entryFields} initial={entry} onSave={saveEntry} onClose={() => setEntry(null)} />}
    {editing && <Sheet title="Edit client" fields={clientFields} initial={client} onClose={() => setEditing(false)}
      onSave={async v => {
        if (!v.name.trim()) return 'Enter the client name.';
        const { error } = await supabase.from('clients').update(cleanClient(v)).eq('id', id);
        if (error) return error.message;
        load();
      }} />}
  </main>;
}
