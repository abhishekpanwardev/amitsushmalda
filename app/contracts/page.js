"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { jsPDF } from "jspdf";
import { supabase, useSession, useRole, Loading, ErrorBox } from "@/lib/ui";

const fields = [
  ["name", "Full name"],
  ["nationality", "Nationality in Portuguese (optional)"],
  ["nif", "NIF"],
  ["niss", "NISS"],
  ["address", "Address"],
  [
    "id_type",
    "ID type",
    [
      ["passaporte", "Passport"],
      ["título de residência", "TRC (residence card)"],
    ],
  ],
  ["id_number", "ID number"],
  ["id_expiry", "ID valid until", "date"],
  ["birth", "Date of birth", "date"],
  [
    "profession",
    "Profession",
    [
      ["Trabalhador Agrícola", "Agriculture"],
      ["Trabalhador de Restauração", "Restaurant"],
      ["Empregado de Loja", "Loja (shop)"],
    ],
  ],
  ["start", "Contract starts", "date"],
  ["months", "Duration in months", "number"],
  ["end", "Contract ends", "date"],
  ["salary", "Monthly salary (EUR)", "number"],
  ["salary_words", "Salary in words (Portuguese)"],
];
const wage = (start) =>
  start >= "2027-01-01"
    ? { salary: "970", salary_words: "Novecentos e setenta euros" }
    : { salary: "920", salary_words: "Novecentos e vinte euros" };
const pt = (d) => d.split("-").reverse().join("/");
const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
const long = (d, of = "") =>
  `${d.slice(8)} de ${MONTHS[Number(d.slice(5, 7)) - 1]} ${of}${d.slice(0, 4)}`;
function endDate(start, months) {
  const [y, m, d] = start.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)));
  if (d <= last) end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}
const two = (x) => String(x).padStart(2, "0");

// Lays out one paragraph with **bold** parts, justified between left and right
function paragraph(doc, text, left, y) {
  const right = 185,
    step = 4.95;
  const words = [];
  let bold = false,
    glued = false;
  for (const part of text.split("**")) {
    part.split(/(\s+)/).forEach((piece) => {
      if (!piece) return;
      if (/^\s+$/.test(piece)) {
        glued = false;
        return;
      }
      doc.setFont("helvetica", bold ? "bold" : "normal");
      const bit = { t: piece, bold, w: doc.getTextWidth(piece) };
      if (glued && words.length) words[words.length - 1].push(bit);
      else words.push([bit]);
      glued = true;
    });
    bold = !bold;
  }
  doc.setFont("helvetica", "normal");
  const space = doc.getTextWidth(" ");
  const width = (word) => word.reduce((t, b) => t + b.w, 0);
  let line = [],
    used = 0;
  const print = (last) => {
    if (y > 282) {
      doc.addPage();
      y = 18;
    }
    const total = line.reduce((t, w) => t + width(w), 0);
    const gap =
      last || line.length < 2
        ? space
        : (right - left - total) / (line.length - 1);
    let x = left;
    for (const word of line) {
      for (const b of word) {
        doc.setFont("helvetica", b.bold ? "bold" : "normal");
        doc.text(b.t, x, y);
        x += b.w;
      }
      x += gap;
    }
    y += step;
    line = [];
    used = 0;
  };
  for (const word of words) {
    if (line.length && used + space + width(word) > right - left) print(false);
    used += (line.length ? space : 0) + width(word);
    line.push(word);
  }
  if (line.length) print(true);
  return y;
}

function makePdf(body, v) {
  const data = {
    ...v,
    nationality: v.nationality
      ? `cidadão de nacionalidade ${v.nationality}, `
      : "",
    id_expiry: pt(v.id_expiry),
    birth: pt(v.birth),
    months: two(v.months),
    max: two(Math.max(6, Number(v.months))),
    start: long(v.start),
    end: long(v.end),
    signed: long(v.start, "de "),
    salary: Number(v.salary).toFixed(2),
  };
  const doc = new jsPDF();
  doc.setFontSize(11);
  let y = 18;
  for (const raw of body.split("\n")) {
    const text = raw.replace(/\{\{(\w+)\}\}/g, (all, k) => data[k] ?? all);
    if (text === "---") {
      doc.addPage();
      y = 22;
      continue;
    }
    if (text.startsWith("#")) {
      const title = text.startsWith("# ");
      const clause = text.startsWith("## CL");
      if (clause) y += 3.5;
      if (y > 265) {
        doc.addPage();
        y = 18;
      }
      doc.setFont("helvetica", "bold");
      doc.text(text.replace(/^#+ /, ""), 105, y, { align: "center" });
      y += title ? 20 : 4.95;
      continue;
    }
    const item = text.match(/^(\d)\. (.*)$/);
    if (item) {
      doc.setFont("helvetica", "normal");
      doc.text(item[1] + ".", 32, y);
      y = paragraph(doc, item[2], 38.5, y) + 3;
    } else {
      y = paragraph(doc, text, 25.5, y);
      if (
        /^(\*\*Entre|E,|\*\*\{|\*\*[A-ZÀ-Ü ]+\*\*|É celebrado)/.test(text) ||
        text.includes("adiante de") ||
        text.includes("qualquer outro")
      )
        y += 4;
    }
  }
  if (y > 240) {
    doc.addPage();
    y = 30;
  }
  // space left blank on purpose for the stamp and both signatures
  doc.setFont("helvetica", "bold");
  doc.text("Pelo Primeiro Contratante,", 25.5, y + 42);
  doc.text("O Segunda Contratante", 127, y + 42);
  doc.save(`Contrato-${v.name.replace(/[\\/:*?"<>|]/g, "")}.pdf`);
}

export default function Contracts() {
  const session = useSession();
  const role = useRole(session);
  const allowed = role === "admin" || role === "editor";
  const [companies, setCompanies] = useState(null);
  const [clients, setClients] = useState([]);
  const [company, setCompany] = useState("");
  const [v, setV] = useState({
    id_type: "passaporte",
    profession: "Trabalhador Agrícola",
    months: "6",
    start: "",
    ...wage(""),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!allowed) return;
    (async () => {
      const a = await supabase.from("companies").select("*").order("name");
      const b = await supabase.from("clients").select("*").order("name");
      if (a.error || b.error) return setError((a.error || b.error).message);
      setCompanies(a.data);
      setClients(b.data);
      setCompany(a.data[0]?.id || "");
    })();
  }, [allowed]);

  if (session === undefined || (session && role === undefined))
    return <Loading />;
  if (!allowed)
    return (
      <main className="login">
        <p>You do not have access to contracts.</p>
        <Link href="/">Go home</Link>
      </main>
    );

  const set = (k, x) =>
    setV((old) => {
      const now = { ...old, [k]: x, ...(k === "start" ? wage(x) : {}) };
      if (
        (k === "start" || k === "months") &&
        now.start &&
        Number(now.months) > 0
      )
        now.end = endDate(now.start, Number(now.months));
      return now;
    });
  function pick(id) {
    const c = clients.find((c) => c.id === id);
    setV((old) => ({
      ...old,
      name: c?.name || "",
      nif: c?.nif || "",
      niss: c?.niss || "",
    }));
  }
  async function download(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    await new Promise((done) => setTimeout(done, 600));
    try {
      if (v.end <= v.start)
        throw new Error("The end date must be after the start date.");
      makePdf(companies.find((c) => c.id === company).body, v);
    } catch (err) {
      setError("Could not create the contract: " + err.message);
    }
    setBusy(false);
  }

  return (
    <main>
      <header>
        <Link href="/">Back</Link>
      </header>
      <h1>New contract</h1>
      <ErrorBox error={error} />
      {!companies ? (
        !error && <Loading />
      ) : !companies.length ? (
        <p className="empty">
          No company added yet. Run contracts.sql in Supabase.
        </p>
      ) : (
        <form className="card" onSubmit={download}>
          <label>
            Company
            <select
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fill from a client
            <select onChange={(e) => pick(e.target.value)}>
              <option value="">Type a new person</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {fields.map(([key, label, type = "text"]) => (
            <label key={key}>
              {label}
              {Array.isArray(type) ? (
                <select
                  value={v[key]}
                  onChange={(e) => set(key, e.target.value)}
                >
                  {type.map(([o, t]) => (
                    <option key={o} value={o}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={type}
                  required={key !== "nationality"}
                  min={type === "number" ? 1 : undefined}
                  step={key === "salary" ? "0.01" : undefined}
                  value={v[key] || ""}
                  onChange={(e) => set(key, e.target.value)}
                />
              )}
            </label>
          ))}
          {v.id_expiry && v.end && v.id_expiry < v.end && (
            <div className="msg bad" role="status">
              This ID expires before the contract ends. Check the renewal.
            </div>
          )}
          <button className="btn" style={{ flex: "none" }} disabled={busy}>
            {busy ? (
              <>
                <span className="spin small" />
                &nbsp;Preparing PDF…
              </>
            ) : (
              "Download contract"
            )}
          </button>
        </form>
      )}
    </main>
  );
}
