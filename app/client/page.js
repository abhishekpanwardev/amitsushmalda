"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  supabase,
  money,
  useSession,
  useRole,
  Loading,
  ErrorBox,
  Sheet,
  clientFields,
  cleanClient,
} from "@/lib/ui";

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Client />
    </Suspense>
  );
}

const PER_PAGE = 10;
const day = (d) => d.split("-").reverse().join("/");
const monthYear = (d) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
const amount = { type: "number", step: "0.01", min: "0", inputMode: "decimal" };
const dateField = (label) => ["date", label, { type: "date", required: true }];
const debtFields = [
  dateField("Date"),
  [
    "days",
    "No. of days (optional)",
    { type: "number", min: "0", step: "1", inputMode: "numeric" },
  ],
  ["description", "Description"],
  ["debit", "Debit (client owes)", amount],
];
const choices = (list) => ({
  options: [["", "Not specified"], ...list.map((x) => [x, x])],
});
const paymentFields = [
  dateField("Date received"),
  ["credit", "Amount received (EUR)", { ...amount, required: true }],
  [
    "method",
    "Paid by (optional)",
    choices(["Cash", "MB WAY", "Bank transfer", "Cheque", "Other"]),
  ],
  [
    "account",
    "Received in (optional)",
    choices(["Portugal bank account", "Indian bank account"]),
  ],
  ["holder", "In whose account / received by (optional)"],
  ["txn_id", "Transaction ID or cheque no. (optional)"],
  ["description", "Extra info (optional)"],
];
const isPayment = (r) =>
  r.kind === "payment" || (Number(r.credit) > 0 && !Number(r.debit));
const details = (r) =>
  [r.method, r.account, r.holder, r.txn_id && "ID " + r.txn_id]
    .filter(Boolean)
    .join(" · ");
const title = (r) =>
  isPayment(r)
    ? ["Payment received", r.description].filter(Boolean).join(": ")
    : r.description || "Record";

function Client() {
  const id = useSearchParams().get("id");
  const session = useSession();
  const router = useRouter();
  const role = useRole(session);
  const canEdit = role === "admin" || role === "editor";
  const [client, setClient] = useState(null);
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState("");
  const [entry, setEntry] = useState(null);
  const [editing, setEditing] = useState(false);
  const [page, setPage] = useState(0);
  const [making, setMaking] = useState(false);
  const userId = session?.user.id;

  const load = useCallback(async () => {
    setError("");
    const c = await supabase.from("clients").select("*").eq("id", id).single();
    if (c.error) return setError(c.error.message);
    const all = [];
    for (let from = 0; ; from += 1000) {
      const e = await supabase
        .from("entries")
        .select("*")
        .eq("client_id", id)
        .order("date")
        .order("created_at")
        .order("id")
        .range(from, from + 999);
      if (e.error) return setError(e.error.message);
      all.push(...e.data);
      if (e.data.length < 1000) break;
    }
    setClient(c.data);
    setEntries(all);
  }, [id]);

  useEffect(() => {
    if (session === null) router.replace("/");
  }, [session, router]);
  useEffect(() => {
    if (userId) load();
  }, [userId, load]);

  if (!session) return <Loading />;

  let run = 0;
  const rows = entries.map((e) => ({
    ...e,
    balance: (run += Math.round((e.debit - e.credit) * 100)) / 100,
  }));
  const debit = entries.reduce((t, e) => t + Number(e.debit), 0);
  const credit = entries.reduce((t, e) => t + Number(e.credit), 0);

  const newest = [...rows].reverse();
  const pages = Math.max(1, Math.ceil(newest.length / PER_PAGE));
  const current = Math.min(page, pages - 1);
  const shown = newest.slice(current * PER_PAGE, (current + 1) * PER_PAGE);
  const years = [...new Set(shown.map((r) => r.date.slice(0, 4)))];
  const yearSum = (y, key) =>
    entries
      .filter((e) => e.date.startsWith(y))
      .reduce((t, e) => t + Number(e[key]), 0);

  async function pdf() {
    setMaking(true);
    setError("");
    await new Promise((done) => setTimeout(done, 600)); // lets the indicator show
    try {
      const doc = new jsPDF();
      const n = (x) => Number(x).toFixed(2);
      doc.setFontSize(11);
      const info = doc.splitTextToSize(
        `Client: ${client.name}\nNIF: ${client.nif || "-"}    NISS: ${
          client.niss || "-"
        }\n${client.extra || ""}`,
        180
      );
      doc.text(info, 14, 18);
      autoTable(doc, {
        startY: 21 + info.length * 5,
        head: [
          [
            "Date",
            "Description",
            "Days",
            "Debit (EUR)",
            "Credit (EUR)",
            "Balance (EUR)",
          ],
        ],
        body: rows.flatMap((r, i) => {
          const line = [
            day(r.date),
            [title(r), details(r)].filter(Boolean).join("\n"),
            r.days ?? "",
            n(r.debit),
            n(r.credit),
            n(r.balance),
          ];
          const year = r.date.slice(0, 4);
          if (year === rows[i - 1]?.date.slice(0, 4)) return [line];
          return [
            [
              {
                content: year,
                colSpan: 6,
                styles: { fontStyle: "bold", fillColor: [255, 228, 210] },
              },
            ],
            line,
          ];
        }),
        foot: [["", "Total", "", n(debit), n(credit), n(debit - credit)]],
        showFoot: "lastPage",
        headStyles: { fillColor: [109, 40, 124] },
        footStyles: { fillColor: [230, 237, 240], textColor: 20 },
      });
      doc.save(client.name.replace(/[\\/:*?"<>|]/g, "") + "-statement.pdf");
    } catch (e) {
      setError("Could not create the PDF: " + e.message);
    }
    setMaking(false);
  }

  async function saveEntry(v) {
    const row = {
      client_id: id,
      date: v.date,
      description: v.description || null,
      days: v.days === "" || v.days == null ? null : Number(v.days),
      method: v.method || null,
      account: v.account || null,
      holder: v.holder || null,
      txn_id: v.txn_id || null,
      debit: Number(v.debit) || 0,
      credit: Number(v.credit) || 0,
    };
    if (!row.debit && !row.credit) return "Enter an amount above zero.";
    const table = supabase.from("entries");
    const { error } = v.id
      ? await table.update(row).eq("id", v.id)
      : await table.insert(row);
    if (error) return error.message;
    load();
  }
  async function remove(e) {
    if (!confirm("Delete this record?")) return;
    const { error } = await supabase.from("entries").delete().eq("id", e.id);
    if (error) setError(error.message);
    else load();
  }

  return (
    <main>
      <header>
        <Link href="/">Back</Link>
        <button onClick={() => supabase.auth.signOut()}>Log out</button>
      </header>
      <ErrorBox error={error} retry={load} />
      {!client ? (
        !error && <Loading />
      ) : (
        <>
          <section className="hero">
            <h1>{client.name}</h1>
            <p>
              NIF {client.nif || "not added"}
              <br />
              NISS {client.niss || "not added"}
            </p>
            {client.extra && <p>{client.extra}</p>}
            <strong>{money(debit - credit)}</strong>
            <p>{debit >= credit ? "To collect" : "Paid in advance"}</p>
            {canEdit && (
              <button onClick={() => setEditing(true)}>Edit client</button>
            )}
          </section>

          <div className="row">
            {canEdit && (
              <button
                className="btn"
                onClick={() =>
                  setEntry({ date: new Date().toLocaleDateString("en-CA") })
                }
              >
                Add record
              </button>
            )}
            {canEdit && (
              <button
                className="btn"
                onClick={() =>
                  setEntry({
                    kind: "payment",
                    date: new Date().toLocaleDateString("en-CA"),
                  })
                }
              >
                Record payment
              </button>
            )}
          </div>
          <div>
            <button className="btn ghost wide" disabled={making} onClick={pdf}>
              {making ? (
                <>
                  <span className="spin small" />
                  &nbsp;Preparing PDF…
                </>
              ) : (
                "Download PDF"
              )}
            </button>
          </div>
          <div className="totals">
            <span className="red">Debit {money(debit)}</span>
            <span className="green">Credit {money(credit)}</span>
          </div>
          {years.map((y) => (
            <section key={y}>
              <h2 className="year">
                {y}
                <small>
                  Debit {money(yearSum(y, "debit"))} · Credit{" "}
                  {money(yearSum(y, "credit"))}
                </small>
              </h2>
              <ul>
                {shown
                  .filter((r) => r.date.startsWith(y))
                  .map((r) => (
                    <li key={r.id}>
                      <div>
                        <b>{title(r)}</b>
                        <small>
                          {isPayment(r) ? day(r.date) : monthYear(r.date)}
                          {r.days != null &&
                            ` · ${r.days} ${r.days === 1 ? "day" : "days"}`}
                          {details(r) && (
                            <>
                              <br />
                              {details(r)}
                            </>
                          )}
                        </small>
                      </div>
                      <div className="side">
                        {r.debit > 0 && (
                          <span className="red">Debit {money(r.debit)}</span>
                        )}
                        {r.credit > 0 && (
                          <span className="green">
                            Credit {money(r.credit)}
                          </span>
                        )}
                        {canEdit && (
                          <span>
                            <button
                              className="link"
                              onClick={() =>
                                setEntry(
                                  Object.fromEntries(
                                    Object.entries(r).map(([k, x]) => [
                                      k,
                                      x ?? "",
                                    ])
                                  )
                                )
                              }
                            >
                              Edit
                            </button>
                            <button
                              className="link red"
                              onClick={() => remove(r)}
                            >
                              Delete
                            </button>
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
          {pages > 1 && (
            <nav className="pager" aria-label="Record pages">
              <button
                className="btn ghost"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                Newer
              </button>
              <span>
                Page {current + 1} of {pages}
              </span>
              <button
                className="btn ghost"
                disabled={current === pages - 1}
                onClick={() => setPage(current + 1)}
              >
                Older
              </button>
            </nav>
          )}
          {!rows.length && (
            <p className="empty">No records yet. Add the first one.</p>
          )}
        </>
      )}
      {entry && (
        <Sheet
          title={
            (entry.id ? "Edit " : "Add ") +
            (isPayment(entry) ? "payment" : "record")
          }
          fields={
            isPayment(entry)
              ? paymentFields
              : Number(entry.credit) > 0
              ? [...debtFields, ["credit", "Credit (client paid)", amount]]
              : debtFields
          }
          initial={entry}
          onSave={saveEntry}
          onClose={() => setEntry(null)}
        />
      )}
      {editing && (
        <Sheet
          title="Edit client"
          fields={clientFields}
          initial={client}
          onClose={() => setEditing(false)}
          onSave={async (v) => {
            if (!v.name.trim()) return "Enter the client name.";
            const { error } = await supabase
              .from("clients")
              .update(cleanClient(v))
              .eq("id", id);
            if (error) return error.message;
            load();
          }}
        />
      )}
    </main>
  );
}
