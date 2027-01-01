"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  supabase,
  MASTER,
  money,
  useSession,
  Loading,
  ErrorBox,
  Sheet,
} from "@/lib/ui";
import { account, today, next } from "@/lib/salary";

const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
const day = (d) => d.split("-").reverse().join("/");
const monthName = (m) =>
  new Date(m + "-15").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
const num = { type: "number", min: "1", step: "1", required: true };
const choose = (list) => ({ options: list.map((x) => [x, x]) });
const base = [
  ["name", "Name", { required: true }],
  [
    "work",
    "Works in",
    choose(["Restaurant", "Salon", "Agriculture", "Loja", "Other"]),
  ],
  ["joined_on", "Joining date", { type: "date", required: true }],
  ["phone", "Phone (optional)"],
  ["notes", "Notes (optional)"],
];
// Month choices: two months ahead, back to the joining month
function payFields(e) {
  const months = [];
  const end = next(next(today().slice(0, 7)));
  for (let m = e.joined_on.slice(0, 7); m <= end; m = next(m)) {
    const row = e.a.months.find((x) => x.m === m);
    months.unshift([
      m,
      monthName(m) +
        (row
          ? row.covered >= row.amount
            ? " · paid"
            : ` · ${inr(row.amount - row.covered)} left`
          : ""),
    ]);
  }
  return [
    ["kind", "Payment type", choose(["Salary", "Advance"])],
    [
      "for_month",
      "For which month (an advance is deducted from it)",
      { options: [...months, ["", "Oldest unpaid first"]] },
    ],
    ["amount_inr", "Amount (INR)", num],
    ["date", "Date paid", { type: "date", required: true }],
    [
      "method",
      "Paid by",
      choose([
        "Indian bank account",
        "Portugal bank account",
        "Cash",
        "MB WAY",
        "Cheque",
      ]),
    ],
    ["txn_id", "Transaction ID (optional)"],
  ];
}
const what = (p) =>
  (p.kind || "Payment") + (p.for_month ? " for " + monthName(p.for_month) : "");
const state = (m) =>
  m.covered >= m.amount
    ? "Paid"
    : m.covered
    ? `${inr(m.covered)} paid, ${inr(m.amount - m.covered)} left`
    : m.m === today().slice(0, 7)
    ? "Due at month end"
    : "Not paid";

// PDF fonts have no rupee sign, so amounts are written as INR
const n = (x) => Math.round(x).toLocaleString("en-IN");
function table(doc, startY, head, body) {
  autoTable(doc, {
    startY,
    head: [head],
    body,
    headStyles: { fillColor: [109, 40, 124] },
  });
  return doc.lastAutoTable.finalY + 10;
}
function employeePdf(e) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text("Salary statement: " + e.name, 14, 18);
  doc.setFontSize(11);
  doc.text(
    `${e.work} - joined ${day(e.joined_on)}\nTo pay: INR ${n(
      e.a.toPay
    )}    Advance not yet used: INR ${n(e.a.extra)}`,
    14,
    26
  );
  const y = table(
    doc,
    38,
    ["Month", "Salary (INR)", "Paid (INR)", "Left (INR)", "Of which advance"],
    e.a.months.map((m) => [
      monthName(m.m),
      n(m.amount),
      n(m.covered),
      n(m.amount - m.covered),
      m.advance ? n(m.advance) : "",
    ])
  );
  table(
    doc,
    y,
    ["Date", "Details", "Paid by", "INR", "EUR"],
    e.pays.map((p) => [
      day(p.date),
      what(p) + (p.txn_id ? " - ID " + p.txn_id : ""),
      p.method || "",
      n(p.amount_inr),
      p.amount_eur ?? "",
    ])
  );
  doc.save(`Salary-${e.name.replace(/[\\/:*?"<>|]/g, "")}.pdf`);
}
function allPdf(list) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text("Salaries on " + day(today()), 14, 18);
  table(
    doc,
    26,
    ["Name", "Works in", "Status", "To pay (INR)", "Advance (INR)"],
    list.map((e) => [e.name, e.work, e.a.status, n(e.a.toPay), n(e.a.extra)])
  );
  doc.save(`Salaries-${today()}.pdf`);
}

// ECB reference rate (EUR for 1 INR) on a date; null if the service cannot be reached
async function rateOn(date) {
  try {
    const r = await fetch(
      `https://api.frankfurter.dev/v1/${date}?base=INR&symbols=EUR`
    );
    return (await r.json()).rates.EUR || null;
  } catch {
    return null;
  }
}

export default function Staff() {
  const session = useSession();
  const admin = session?.user.email === MASTER;
  const [data, setData] = useState(null);
  const [rate, setRate] = useState(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  const [q, setQ] = useState("");
  const [making, setMaking] = useState(false);

  const load = useCallback(async () => {
    setError("");
    const e = await supabase.from("employees").select("*").order("name");
    const p = await supabase
      .from("salary_payments")
      .select("*")
      .order("date", { ascending: false })
      .limit(1000);
    if (e.error || p.error) return setError((e.error || p.error).message);
    if (p.data.length === 1000)
      return setError(
        "Over 1,000 salary payments. The app needs an update before totals are reliable."
      );
    setData({ people: e.data, payments: p.data });
  }, []);
  useEffect(() => {
    if (admin) {
      load();
      rateOn("latest").then(setRate);
    }
  }, [admin, load]);

  if (session === undefined) return <Loading />;
  if (!admin)
    return (
      <main className="login">
        <p>Only the admin can see salaries.</p>
        <Link href="/">Go home</Link>
      </main>
    );

  const eur = (n) => (rate ? "≈ " + money(n * rate) : "Euro rate unavailable");
  const list = (data?.people || [])
    .map((e) => ({
      ...e,
      pays: data.payments.filter((p) => p.employee_id === e.id),
    }))
    .map((e) => ({ ...e, a: account(e, e.pays) }));
  const one = list.find((e) => e.id === openId);
  const total = list.reduce((t, e) => t + e.a.toPay, 0);

  async function download(make) {
    setMaking(true);
    setError("");
    await new Promise((done) => setTimeout(done, 600));
    try {
      make();
    } catch (err) {
      setError("Could not create the PDF: " + err.message);
    }
    setMaking(false);
  }
  const pdfButton = (label, make) => (
    <button
      className="btn ghost"
      disabled={making}
      onClick={() => download(make)}
    >
      {making ? (
        <>
          <span className="spin small" />
          &nbsp;Preparing PDF…
        </>
      ) : (
        label
      )}
    </button>
  );

  async function saveEmployee(v) {
    const row = {
      name: v.name.trim(),
      work: v.work,
      joined_on: v.joined_on,
      left_on: v.left_on || null,
      phone: v.phone || null,
      notes: v.notes || null,
    };
    if (!row.name) return "Enter the name.";
    if (row.left_on && row.left_on < row.joined_on)
      return "Leaving date is before joining date.";
    const month = row.joined_on.slice(0, 7);
    if (!v.id) row.salaries = [{ from: month, amount: Number(v.salary) }];
    else {
      row.salaries = v.salaries.map((s, i) => (i ? s : { ...s, from: month }));
      if (v.salary && v.from)
        row.salaries = [
          ...row.salaries.filter((s) => s.from !== v.from),
          { from: v.from, amount: Number(v.salary) },
        ];
      else if (v.salary || v.from)
        return "Enter both the new salary and its starting month.";
    }
    const t = supabase.from("employees");
    const { error } = v.id
      ? await t.update(row).eq("id", v.id)
      : await t.insert(row);
    if (error) return error.message;
    load();
  }
  async function savePayment(v) {
    const r = await rateOn(v.date > today() ? "latest" : v.date);
    const amount = Number(v.amount_inr);
    const row = {
      employee_id: openId,
      date: v.date,
      amount_inr: amount,
      amount_eur: r ? (amount * r).toFixed(2) : null,
      method: v.method,
      txn_id: v.txn_id || null,
      kind: v.kind,
      for_month: v.for_month || null,
    };
    const t = supabase.from("salary_payments");
    const { error } = v.id
      ? await t.update(row).eq("id", v.id)
      : await t.insert(row);
    if (error) return error.message;
    load();
  }
  async function remove(table, id, question) {
    if (!confirm(question)) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) return setError(error.message);
    if (table === "employees") setOpenId(null);
    load();
  }

  return (
    <main>
      <header>
        {one ? (
          <button onClick={() => setOpenId(null)}>Back</button>
        ) : (
          <Link href="/">Back</Link>
        )}
      </header>
      <ErrorBox error={error} retry={load} />
      {!data ? (
        !error && <Loading />
      ) : one ? (
        <>
          <section className="hero">
            <h1>{one.name}</h1>
            <p>
              {one.work} · joined {day(one.joined_on)}
              {one.left_on && ` · left ${day(one.left_on)}`}
            </p>
            <strong>{inr(one.a.extra || one.a.toPay)}</strong>
            <p>
              {one.a.extra ? "Advance not yet used" : "To pay"} (
              {eur(one.a.extra || one.a.toPay)})
            </p>
            {one.a.extra > 0 && one.a.toPay > 0 && (
              <p>Still to pay: {inr(one.a.toPay)}</p>
            )}
            {one.a.overdue > 0 && (
              <p>{inr(one.a.overdue)} of this is from earlier months</p>
            )}
          </section>
          <div className="row">
            <button
              className="btn"
              onClick={() => {
                const due = [...one.a.months]
                  .reverse()
                  .find((m) => m.covered < m.amount);
                setForm({
                  type: "pay",
                  v: {
                    kind: "Salary",
                    for_month: due?.m || next(today().slice(0, 7)),
                    amount_inr: due ? due.amount - due.covered : "",
                    date: today(),
                    method: "Indian bank account",
                  },
                });
              }}
            >
              Pay salary or advance
            </button>
            {pdfButton("Download PDF", () => employeePdf(one))}
          </div>
          <h2>Month by month</h2>
          <ul>
            {one.a.months.map((m) => (
              <li key={m.m}>
                <div>
                  <b>{monthName(m.m)}</b>
                  <small>
                    {m.full ? "Full month" : m.days + " days"} · {inr(m.amount)}
                    {m.advance > 0 && (
                      <>
                        <br />
                        Advance {inr(m.advance)}
                      </>
                    )}
                  </small>
                </div>
                <div className="side">
                  <span className={m.covered >= m.amount ? "green" : "red"}>
                    {state(m)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <h2>Payments</h2>
          {!one.pays.length && <p className="empty">Nothing paid yet.</p>}
          <ul>
            {one.pays.map((p) => (
              <li key={p.id}>
                <div>
                  <b>{inr(p.amount_inr)}</b>
                  <small>
                    {what(p)}
                    <br />
                    {day(p.date)} · {p.method}
                    {p.txn_id && " · ID " + p.txn_id}
                    <br />
                    {p.amount_eur && money(p.amount_eur)}
                  </small>
                </div>
                <div className="side">
                  <button
                    className="link"
                    onClick={() =>
                      setForm({
                        type: "pay",
                        v: {
                          ...p,
                          kind: p.kind || "Salary",
                          for_month: p.for_month || "",
                          txn_id: p.txn_id || "",
                        },
                      })
                    }
                  >
                    Edit
                  </button>
                  <button
                    className="link red"
                    onClick={() =>
                      remove("salary_payments", p.id, "Delete this payment?")
                    }
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div style={{ marginTop: "1em" }} className="row">
            <button
              className="btn ghost"
              onClick={() =>
                setForm({
                  type: "edit",
                  v: {
                    ...one,
                    left_on: one.left_on || "",
                    phone: one.phone || "",
                    notes: one.notes || "",
                  },
                })
              }
            >
              Edit details
            </button>
            <button
              className="btn ghost"
              onClick={() =>
                remove(
                  "employees",
                  one.id,
                  `Remove ${one.name} and all their payments? To keep the history, set a leaving date instead.`
                )
              }
            >
              Remove
            </button>
          </div>
        </>
      ) : (
        <>
          <section className="hero">
            <p>Salaries to pay, including this month</p>
            <strong>{inr(total)}</strong>
            <p>{eur(total)}</p>
          </section>
          <div className="row">
            <h2>Employees</h2>
            <button
              className="btn slim"
              onClick={() =>
                setForm({
                  type: "add",
                  v: { work: "Restaurant", joined_on: today() },
                })
              }
            >
              Add employee
            </button>
          </div>
          {list.length > 0 && (
            <div className="row">
              {pdfButton("Download all salaries PDF", () => allPdf(list))}
            </div>
          )}
          <input
            type="search"
            placeholder="Search name or workplace"
            aria-label="Search employees"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul>
            {list
              .filter((e) =>
                (e.name + e.work).toLowerCase().includes(q.toLowerCase())
              )
              .map((e) => (
                <li key={e.id}>
                  <div>
                    <b>{e.name}</b>
                    <small>
                      {e.work}
                      {e.left_on && " · left"}
                      <br />
                      {e.a.status}
                    </small>
                  </div>
                  <div className="side">
                    <span className={e.a.toPay ? "red" : "green"}>
                      {e.a.extra ? "+" + inr(e.a.extra) : inr(e.a.toPay)}
                    </span>
                    <button
                      className="btn slim ghost"
                      onClick={() => setOpenId(e.id)}
                    >
                      Open
                    </button>
                  </div>
                </li>
              ))}
          </ul>
          {!list.length && <p className="empty">Add your first employee.</p>}
        </>
      )}
      {form && (
        <Sheet
          title={
            {
              add: "Add employee",
              edit: "Edit employee",
              pay: form.v.id ? "Edit payment" : "Pay salary or advance",
            }[form.type]
          }
          initial={form.v}
          onClose={() => setForm(null)}
          fields={
            form.type === "pay"
              ? payFields(one)
              : form.type === "add"
              ? [...base, ["salary", "Monthly salary (INR)", num]]
              : [
                  ...base,
                  ["left_on", "Leaving date (optional)", { type: "date" }],
                  [
                    "salary",
                    "New salary (INR, optional)",
                    { type: "number", min: "1" },
                  ],
                  ["from", "New salary starts", { type: "month" }],
                ]
          }
          onSave={form.type === "pay" ? savePayment : saveEmployee}
        />
      )}
    </main>
  );
}
