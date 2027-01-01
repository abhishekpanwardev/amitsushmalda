'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { jsPDF } from 'jspdf';
import { supabase, useSession, useRole, Loading, ErrorBox } from '@/lib/ui';

const fields = [
  ['name', 'Full name'], ['nif', 'NIF'], ['niss', 'NISS'], ['address', 'Address'],
  ['id_type', 'ID type', [['passaporte', 'Passport'], ['título de residência', 'TRC (residence card)']]],
  ['id_number', 'ID number'], ['id_expiry', 'ID valid until', 'date'], ['birth', 'Date of birth', 'date'],
  ['profession', 'Profession', [['Trabalhador Agrícola', 'Agriculture'], ['Trabalhador de Restauração', 'Restaurant'], ['Empregado de Loja', 'Loja (shop)']]],
  ['start', 'Contract starts', 'date'], ['months', 'Duration in months', 'number'],
  ['salary', 'Monthly salary (EUR)', 'number'], ['salary_words', 'Salary in words (Portuguese)'],
];
const wage = start => start >= '2027-01-01'
  ? { salary: '970', salary_words: 'Novecentos e setenta euros' }
  : { salary: '920', salary_words: 'Novecentos e vinte euros' };
const pt = d => d.split('-').reverse().join('/');
const long = d => new Date(d + 'T12:00:00Z').toLocaleDateString('pt-PT', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });
function endDate(start, months) {
  const [y, m, d] = start.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)));
  if (d <= last) end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

function makePdf(body, v) {
  const data = { ...v, id_expiry: pt(v.id_expiry), birth: pt(v.birth), start: long(v.start), end: long(endDate(v.start, Number(v.months))), signed: long(v.start), salary: Number(v.salary).toFixed(2) };
  const doc = new jsPDF();
  let y = 22;
  const room = h => { if (y + h > 280) { doc.addPage(); y = 22; } };
  for (const raw of body.split('\n')) {
    const heading = raw.startsWith('## ');
    const text = raw.replace('## ', '').replace(/\{\{(\w+)\}\}/g, (all, k) => data[k] ?? all);
    doc.setFont('helvetica', heading ? 'bold' : 'normal'); doc.setFontSize(11);
    const lines = doc.splitTextToSize(text, 170);
    room(lines.length * 5.5 + (heading ? 12 : 0));
    for (const line of lines) {
      doc.text(line, heading ? 105 : 20, y, { align: heading ? 'center' : 'left' });
      y += 5.5;
    }
    y += heading ? 1 : 3;
  }
  room(35); y += 22;
  doc.line(20, y, 90, y); doc.line(120, y, 190, y);
  doc.text('Pelo Primeiro Contratante', 55, y + 6, { align: 'center' });
  doc.text('O Segundo Contratante', 155, y + 6, { align: 'center' });
  doc.save(`Contrato-${v.name.replace(/[\\/:*?"<>|]/g, '')}.pdf`);
}

export default function Contracts() {
  const session = useSession();
  const role = useRole(session);
  const allowed = role === 'admin' || role === 'editor';
  const [companies, setCompanies] = useState(null);
  const [clients, setClients] = useState([]);
  const [company, setCompany] = useState('');
  const [v, setV] = useState({ id_type: 'passaporte', profession: 'Trabalhador Agrícola', months: '6', start: '', ...wage('') });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!allowed) return;
    (async () => {
      const a = await supabase.from('companies').select('*').order('name');
      const b = await supabase.from('clients').select('*').order('name');
      if (a.error || b.error) return setError((a.error || b.error).message);
      setCompanies(a.data); setClients(b.data); setCompany(a.data[0]?.id || '');
    })();
  }, [allowed]);

  if (session === undefined || (session && role === undefined)) return <Loading />;
  if (!allowed) return <main className="login"><p>You do not have access to contracts.</p><Link href="/">Go home</Link></main>;

  const set = (k, x) => setV(old => ({ ...old, [k]: x, ...(k === 'start' ? wage(x) : {}) }));
  function pick(id) {
    const c = clients.find(c => c.id === id);
    setV(old => ({ ...old, name: c?.name || '', nif: c?.nif || '', niss: c?.niss || '' }));
  }
  async function download(e) {
    e.preventDefault(); setBusy(true); setError('');
    await new Promise(done => setTimeout(done, 600));
    try { makePdf(companies.find(c => c.id === company).body, v); }
    catch (err) { setError('Could not create the contract: ' + err.message); }
    setBusy(false);
  }

  return <main>
    <header><Link href="/">Back</Link></header>
    <h1>New contract</h1>
    <ErrorBox error={error} />
    {!companies ? (!error && <Loading />) : !companies.length ? <p className="empty">No company added yet. Run contracts.sql in Supabase.</p> :
      <form className="card" onSubmit={download}>
        <label>Company<select value={company} onChange={e => setCompany(e.target.value)}>
          {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Fill from a client<select onChange={e => pick(e.target.value)}>
          <option value="">Type a new person</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {fields.map(([key, label, type = 'text']) => <label key={key}>{label}
          {Array.isArray(type)
            ? <select value={v[key]} onChange={e => set(key, e.target.value)}>{type.map(([o, t]) => <option key={o} value={o}>{t}</option>)}</select>
            : <input type={type} required min={type === 'number' ? 1 : undefined} step={key === 'salary' ? '0.01' : undefined} value={v[key] || ''} onChange={e => set(key, e.target.value)} />}
        </label>)}
        <button className="btn" style={{ flex: 'none' }} disabled={busy}>{busy ? <><span className="spin small" />&nbsp;Preparing PDF…</> : 'Download contract'}</button>
      </form>}
  </main>;
}
