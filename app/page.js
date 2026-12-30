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
  useRole,
  Loading,
  ErrorBox,
  Button,
  Password,
  Sheet,
  clientFields,
  cleanClient,
} from "@/lib/ui";

export default function Page() {
  const session = useSession();
  const role = useRole(session);
  if (session === undefined) return <Loading />;
  if (!session) return <Login />;
  if (role === undefined) return <Loading />;
  if (role === null || role === "error")
    return (
      <main className="login">
        <p>
          {role
            ? "Could not check your access. Reload to try again."
            : "Your access has been removed. Ask the admin."}
        </p>
        <button
          className="btn"
          style={{ flex: "none" }}
          onClick={() => supabase.auth.signOut()}
        >
          Log out
        </button>
      </main>
    );
  return <Home role={role} />;
}

function Login() {
  const [email, setEmail] = useState(MASTER);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  async function login(e) {
    e.preventDefault();
    setBusy("in");
    setError("");
    setSent("");
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      setError(error.message);
      setBusy("");
    }
  }
  async function forgot() {
    setBusy("reset");
    setError("");
    setSent("");
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin + "/reset",
    });
    setBusy("");
    if (error) setError(error.message);
    else setSent("If that account exists, a reset link is on its way.");
  }
  return (
    <main className="login">
      <div className="logo">AS</div>
      <h1>AMITSUSHMALDA</h1>
      <form className="card" onSubmit={login}>
        <label>
          Email
          <input
            type="email"
            value={email}
            required
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <Password
          label="Password"
          value={password}
          onChange={setPassword}
          auto="current-password"
        />
        <ErrorBox error={error} />
        {sent && (
          <div className="msg good" role="status">
            {sent}
          </div>
        )}
        <Button busy={busy === "in"} disabled={!!busy}>
          Log in
        </Button>
        <button
          type="button"
          className="link"
          disabled={!!busy}
          onClick={forgot}
        >
          {busy === "reset" ? "Sending link…" : "Forgot password?"}
        </button>
      </form>
    </main>
  );
}

function Home({ role }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [report, setReport] = useState(false);

  const load = useCallback(async () => {
    setError("");
    const clients = [];
    for (let from = 0; ; from += 1000) {
      const r = await supabase
        .from("client_totals")
        .select("*")
        .order("name")
        .order("id")
        .range(from, from + 999);
      if (r.error) return setError(r.error.message);
      clients.push(...r.data);
      if (r.data.length < 1000) break;
    }
    setData({ clients });
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const s = q.trim().toLowerCase();
  const shown = data?.clients.filter((c) =>
    [c.name, c.nif, c.niss].some((x) => x?.toLowerCase().includes(s))
  );
  const due = data?.clients.reduce(
    (t, c) => t + Math.max(0, c.debit - c.credit),
    0
  );

  return (
    <main>
      <header>
        <b className="brand">AMITSUSHMALDA</b>
        <button onClick={() => supabase.auth.signOut()}>Log out</button>
      </header>
      <ErrorBox error={error} retry={load} />
      {!data ? (
        !error && <Loading />
      ) : (
        <>
          <section className="hero">
            <p>Total to collect</p>
            <strong>{money(due)}</strong>
            <p>
              From {data.clients.length}{" "}
              {data.clients.length === 1 ? "client" : "clients"} in total
            </p>
          </section>

          <button className="btn ghost wide" onClick={() => setReport(true)}>
            Download report
          </button>

          <div className="row">
            <h2>Clients</h2>
            {role !== "viewer" && (
              <button className="btn slim" onClick={() => setAdding(true)}>
                Add client
              </button>
            )}
          </div>
          <input
            type="search"
            placeholder="Search name, NIF or NISS"
            aria-label="Search clients"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul>
            {shown.map((c) => (
              <li key={c.id}>
                <div>
                  <b>{c.name}</b>
                  <small>
                    NIF {c.nif || "not added"}
                    <br />
                    NISS {c.niss || "not added"}
                  </small>
                </div>
                <div className="side">
                  <span className={c.debit > c.credit ? "red" : "green"}>
                    {money(c.debit - c.credit)}
                  </span>
                  <Link className="btn slim ghost" href={"/client?id=" + c.id}>
                    Open
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          {!shown.length && (
            <p className="empty">
              {s
                ? "No client matches that search."
                : "Add your first client to start."}
            </p>
          )}
          {role === "admin" && (
            <Link className="btn ghost wide" href="/team">
              Team access
            </Link>
          )}
        </>
      )}
      {report && <Report onClose={() => setReport(false)} />}
      {adding && (
        <Sheet
          title="Add client"
          fields={clientFields}
          initial={{ name: "" }}
          onClose={() => setAdding(false)}
          onSave={async (v) => {
            if (!v.name.trim()) return "Enter the client name.";
            const { error } = await supabase
              .from("clients")
              .insert(cleanClient(v));
            if (error) return error.message;
            load();
          }}
        />
      )}
    </main>
  );
}

function Report({ onClose }) {
  const today = new Date().toLocaleDateString("en-CA");
  const [mode, setMode] = useState("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download(e) {
    e.preventDefault();
    setError("");
    const [y, m] = month.split("-").map(Number);
    const start = mode === "month" ? month + "-01" : from;
    const end =
      mode === "month" ? month + "-" + new Date(y, m, 0).getDate() : to;
    if (start > end) return setError("The start date is after the end date.");
    setBusy(true);
    try {
      const rows = [];
      for (let i = 0; ; i += 1000) {
        const r = await supabase
          .from("entries")
          .select("*, clients(name)")
          .gte("date", start)
          .lte("date", end)
          .order("date")
          .order("id")
          .range(i, i + 999);
        if (r.error) throw r.error;
        rows.push(...r.data);
        if (r.data.length < 1000) break;
      }
      if (!rows.length) return setError("No records in this period.");
      const n = (x) => Number(x).toFixed(2);
      const sum = (key) => rows.reduce((t, r) => t + Number(r[key]), 0);
      const day = (d) => d.split("-").reverse().join("/");
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text("AMITSUSHMALDA report", 14, 18);
      doc.setFontSize(11);
      doc.text(`${day(start)} to ${day(end)}`, 14, 26);
      autoTable(doc, {
        startY: 32,
        head: [
          ["Date", "Client", "Description", "Debit (EUR)", "Credit (EUR)"],
        ],
        body: rows.map((r) => [
          day(r.date),
          r.clients?.name || "",
          [r.description, r.method].filter(Boolean).join(" - "),
          n(r.debit),
          n(r.credit),
        ]),
        foot: [["", "Total", "", n(sum("debit")), n(sum("credit"))]],
        showFoot: "lastPage",
        headStyles: { fillColor: [109, 40, 124] },
        footStyles: { fillColor: [241, 230, 245], textColor: 20 },
      });
      doc.save(`report-${start}-to-${end}.pdf`);
    } catch (err) {
      setError("Could not create the report: " + err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="shade">
      <form className="sheet" onSubmit={download}>
        <h2>Download report</h2>
        <label>
          Report for
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="month">A month</option>
            <option value="dates">A date or date range</option>
          </select>
        </label>
        {mode === "month" ? (
          <label>
            Month
            <input
              type="month"
              required
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
        ) : (
          <>
            <label>
              From
              <input
                type="date"
                required
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                required
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </>
        )}
        <ErrorBox error={error} />
        <button className="btn" disabled={busy}>
          {busy ? (
            <>
              <span className="spin small" />
              &nbsp;Preparing PDF…
            </>
          ) : (
            "Download PDF"
          )}
        </button>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={onClose}
        >
          Close
        </button>
      </form>
    </div>
  );
}
