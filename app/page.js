"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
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
    const m = await supabase
      .from("monthly_totals")
      .select("*")
      .order("month", { ascending: false });
    if (m.error) return setError(m.error.message);
    setData({ clients, months: m.data });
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

          <h2>Monthly record</h2>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Debit</th>
                  <th>Credit</th>
                </tr>
              </thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month}>
                    <td>
                      {new Date(m.month + "-15").toLocaleDateString("en-GB", {
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="red">{money(m.debit)}</td>
                    <td className="green">{money(m.credit)}</td>
                  </tr>
                ))}
                {!data.months.length && (
                  <tr>
                    <td colSpan="3">No records yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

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
