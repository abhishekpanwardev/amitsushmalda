// Salary maths in rupees. A payment counts for the month it was marked for.
// Money with no month, or more than a month needs, covers the oldest unpaid month first.
export const today = () => new Date().toLocaleDateString("en-CA");
const dim = (m) =>
  new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate();
export const next = (m) =>
  new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1))
    .toISOString()
    .slice(0, 7);

export function account(e, payments) {
  const now = today().slice(0, 7);
  const end =
    e.left_on && e.left_on.slice(0, 7) < now ? e.left_on.slice(0, 7) : now;
  const paid = payments.reduce((t, p) => t + Number(p.amount_inr), 0);
  let earned = 0;
  const months = [];
  for (let m = e.joined_on.slice(0, 7); m <= end; m = next(m)) {
    const rate =
      [...e.salaries]
        .sort((a, b) => a.from.localeCompare(b.from))
        .filter((s) => s.from <= m)
        .pop() || e.salaries[0];
    const first =
      m === e.joined_on.slice(0, 7) ? Number(e.joined_on.slice(8)) : 1;
    const last =
      e.left_on?.slice(0, 7) === m ? Number(e.left_on.slice(8)) : dim(m);
    const days = Math.max(0, last - first + 1);
    const amount = Math.round((Number(rate.amount) * days) / dim(m));
    const mine = payments.filter((p) => p.for_month === m);
    const tagged = mine.reduce((t, p) => t + Number(p.amount_inr), 0);
    const advance = mine
      .filter((p) => p.kind === "Advance")
      .reduce((t, p) => t + Number(p.amount_inr), 0);
    earned += amount;
    months.push({
      m,
      days,
      full: days === dim(m),
      amount,
      tagged,
      advance,
      covered: Math.min(amount, tagged),
    });
  }
  // money marked for a month that has not started yet waits for that month
  const ahead = payments
    .filter((p) => !e.left_on && p.for_month > now)
    .reduce((t, p) => t + Number(p.amount_inr), 0);
  let pool = paid - ahead - months.reduce((t, x) => t + x.covered, 0);
  for (const x of months) {
    const use = Math.min(x.amount - x.covered, pool);
    x.covered += use;
    pool -= use;
  }
  const toPay = months.reduce((t, x) => t + x.amount - x.covered, 0);
  const overdue = months
    .filter((x) => x.m < now)
    .reduce((t, x) => t + x.amount - x.covered, 0);
  const extra = pool + ahead;
  const status = overdue
    ? "Overdue"
    : toPay
    ? "Due at month end"
    : extra
    ? "Advance taken"
    : "Paid";
  return {
    months: months.reverse(),
    paid,
    earned,
    toPay,
    extra,
    overdue,
    status,
  };
}
