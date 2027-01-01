'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase, MASTER, money, useSession, Loading, ErrorBox, Sheet } from '@/lib/ui';
import { account, today } from '@/lib/salary';

const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const day = d => d.split('-').reverse().join('/');
const monthName = m => new Date(m + '-15').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const num = { type: 'number', min: '1', step: '1', required: true };
const choose = list => ({ options: list.map(x => [x, x]) });
const base = [
  ['name', 'Name', { required: true }],
  ['work', 'Works in', choose(['Restaurant', 'Salon', 'Agriculture', 'Loja', 'Other'])],
  ['joined_on', 'Joining date', { type: 'date', required: true }],
  ['phone', 'Phone (optional)'], ['notes', 'Notes (optional)'],
];
const payFields = [
  ['amount_inr', 'Amount (INR)', num],
  ['date', 'Date paid', { type: 'date', required: true }],
  ['method', 'Paid by', choose(['Indian bank account', 'Portugal bank account', 'Cash', 'MB WAY', 'Cheque'])],
  ['txn_id', 'Transaction ID (optional)'],
];
// ECB reference rate (EUR for 1 INR) on a date; null if the service cannot be reached
async function rateOn(date) {
  try {
    const r = await fetch(`https://api.frankfurter.dev/v1/${date}?base=INR&symbols=EUR`);
    return (await r.json()).rates.EUR || null;
  } catch { return null; }
}

export default function Staff() {
  const session = useSession();
  const admin = session?.user.email === MASTER;
  const [data, setData] = useState(null);
  const [rate, setRate] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setError('');
    const e = await supabase.from('employees').select('*').order('name');
    const p = await supabase.from('salary_payments').select('*').order('date', { ascending: false }).limit(1000);
    if (e.error || p.error) return setError((e.error || p.error).message);
    if (p.data.length === 1000) return setError('Over 1,000 salary payments. The app needs an update before totals are reliable.');
    setData({ people: e.data, payments: p.data });
  }, []);
  useEffect(() => { if (admin) { load(); rateOn('latest').then(setRate); } }, [admin, load]);

  if (session === undefined) return <Loading />;
  if (!admin) return <main className="login"><p>Only the admin can see salaries.</p><Link href="/">Go home</Link></main>;

  const eur = n => rate ? '≈ ' + money(n * rate) : 'Euro rate unavailable';
  const list = (data?.people || []).map(e => ({ ...e, pays: data.payments.filter(p => p.employee_id === e.id) })).map(e => ({ ...e, a: account(e, e.pays) }));
  const one = list.find(e => e.id === openId);
  const total = list.reduce((t, e) => t + e.a.toPay, 0);

  async function saveEmployee(v) {
    const row = { name: v.name.trim(), work: v.work, joined_on: v.joined_on, left_on: v.left_on || null, phone: v.phone || null, notes: v.notes || null };
    if (!row.name) return 'Enter the name.';
    if (row.left_on && row.left_on < row.joined_on) return 'Leaving date is before joining date.';
    const month = row.joined_on.slice(0, 7);
    if (!v.id) row.salaries = [{ from: month, amount: Number(v.salary) }];
    else {
      row.salaries = v.salaries.map((s, i) => i ? s : { ...s, from: month });
      if (v.salary && v.from) row.salaries = [...row.salaries.filter(s => s.from !== v.from), { from: v.from, amount: Number(v.salary) }];
      else if (v.salary || v.from) return 'Enter both the new salary and its starting month.';
    }
    const t = supabase.from('employees');
    const { error } = v.id ? await t.update(row).eq('id', v.id) : await t.insert(row);
    if (error) return error.message;
    load();
  }
  async function savePayment(v) {
    const r = await rateOn(v.date > today() ? 'latest' : v.date);
    const amount = Number(v.amount_inr);
    const { error } = await supabase.from('salary_payments').insert({ employee_id: openId, date: v.date, amount_inr: amount, amount_eur: r ? (amount * r).toFixed(2) : null, method: v.method, txn_id: v.txn_id || null });
    if (error) return error.message;
    load();
  }
  async function remove(table, id, question) {
    if (!confirm(question)) return;
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) return setError(error.message);
    if (table === 'employees') setOpenId(null);
    load();
  }

  return <main>
    <header>{one ? <button onClick={() => setOpenId(null)}>Back</button> : <Link href="/">Back</Link>}</header>
    <ErrorBox error={error} retry={load} />
    {!data ? (!error && <Loading />) : one ? <>
      <section className="hero">
        <h1>{one.name}</h1>
        <p>{one.work} · joined {day(one.joined_on)}{one.left_on && ` · left ${day(one.left_on)}`}</p>
        <strong>{inr(one.a.extra || one.a.toPay)}</strong>
        <p>{one.a.extra ? 'Extra taken, comes off the next salary' : 'To pay'} ({eur(one.a.extra || one.a.toPay)})</p>
        {one.a.overdue > 0 && <p>{inr(one.a.overdue)} of this is from earlier months</p>}
      </section>
      <div className="row">
        <button className="btn" onClick={() => setForm({ type: 'pay', v: { amount_inr: one.a.toPay || '', date: today(), method: 'Indian bank account' } })}>Pay salary or advance</button>
      </div>
      <h2>Month by month</h2>
      <ul>{one.a.months.map(m => <li key={m.m}>
        <div><b>{monthName(m.m)}</b><small>{m.full ? 'Full month' : m.days + ' days'} · {inr(m.amount)}</small></div>
        <div className="side"><span className={m.covered >= m.amount ? 'green' : 'red'}>{m.covered >= m.amount ? 'Paid' : m.covered ? inr(m.amount - m.covered) + ' left' : 'Not paid'}</span></div>
      </li>)}</ul>
      <h2>Payments</h2>
      {!one.pays.length && <p className="empty">Nothing paid yet.</p>}
      <ul>{one.pays.map(p => <li key={p.id}>
        <div><b>{inr(p.amount_inr)}</b><small>{day(p.date)} · {p.method}{p.txn_id && ' · ID ' + p.txn_id}<br />{p.amount_eur && money(p.amount_eur)}</small></div>
        <button className="link red" onClick={() => remove('salary_payments', p.id, 'Delete this payment?')}>Delete</button>
      </li>)}</ul>
      <div className="row">
        <button className="btn ghost" onClick={() => setForm({ type: 'edit', v: { ...one, left_on: one.left_on || '', phone: one.phone || '', notes: one.notes || '' } })}>Edit details</button>
        <button className="btn ghost" onClick={() => remove('employees', one.id, `Remove ${one.name} and all their payments? To keep the history, set a leaving date instead.`)}>Remove</button>
      </div>
    </> : <>
      <section className="hero">
        <p>Salaries to pay, including this month</p>
        <strong>{inr(total)}</strong>
        <p>{eur(total)}</p>
      </section>
      <div className="row"><h2>Employees</h2><button className="btn slim" onClick={() => setForm({ type: 'add', v: { work: 'Restaurant', joined_on: today() } })}>Add employee</button></div>
      <input type="search" placeholder="Search name or workplace" aria-label="Search employees" value={q} onChange={e => setQ(e.target.value)} />
      <ul>{list.filter(e => (e.name + e.work).toLowerCase().includes(q.toLowerCase())).map(e => <li key={e.id}>
        <div><b>{e.name}</b><small>{e.work}{e.left_on && ' · left'}<br />{e.a.status}</small></div>
        <div className="side"><span className={e.a.toPay ? 'red' : 'green'}>{e.a.extra ? '+' + inr(e.a.extra) : inr(e.a.toPay)}</span>
          <button className="btn slim ghost" onClick={() => setOpenId(e.id)}>Open</button></div>
      </li>)}</ul>
      {!list.length && <p className="empty">Add your first employee.</p>}
    </>}
    {form && <Sheet title={{ add: 'Add employee', edit: 'Edit employee', pay: 'Pay salary or advance' }[form.type]} initial={form.v} onClose={() => setForm(null)}
      fields={form.type === 'pay' ? payFields : form.type === 'add' ? [...base, ['salary', 'Monthly salary (INR)', num]]
        : [...base, ['left_on', 'Leaving date (optional)', { type: 'date' }], ['salary', 'New salary (INR, optional)', { type: 'number', min: '1' }], ['from', 'New salary starts', { type: 'month' }]]}
      onSave={form.type === 'pay' ? savePayment : saveEmployee} />}
  </main>;
}
