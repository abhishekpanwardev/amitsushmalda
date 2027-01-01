// Salary maths in rupees. Money paid covers the oldest month first, so advances and carry-overs sort themselves out.
export const today = () => new Date().toLocaleDateString('en-CA');
const dim = m => new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate();
const next = m => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1)).toISOString().slice(0, 7);

export function account(e, payments) {
  const now = today().slice(0, 7);
  const end = e.left_on && e.left_on.slice(0, 7) < now ? e.left_on.slice(0, 7) : now;
  const paid = payments.reduce((t, p) => t + Number(p.amount_inr), 0);
  let left = paid, earned = 0, past = 0;
  const months = [];
  for (let m = e.joined_on.slice(0, 7); m <= end; m = next(m)) {
    const rate = [...e.salaries].sort((a, b) => a.from.localeCompare(b.from)).filter(s => s.from <= m).pop() || e.salaries[0];
    const first = m === e.joined_on.slice(0, 7) ? Number(e.joined_on.slice(8)) : 1;
    const last = e.left_on?.slice(0, 7) === m ? Number(e.left_on.slice(8)) : dim(m);
    const days = Math.max(0, last - first + 1);
    const amount = Math.round(Number(rate.amount) * days / dim(m));
    const covered = Math.min(amount, left);
    left -= covered; earned += amount;
    if (m < now) past += amount;
    months.push({ m, days, full: days === dim(m), amount, covered });
  }
  const toPay = Math.max(0, earned - paid);
  const extra = Math.max(0, paid - earned);
  const overdue = Math.max(0, past - paid);
  const status = extra ? 'Advance taken' : !toPay ? 'Paid' : overdue ? 'Overdue' : 'Due at month end';
  return { months: months.reverse(), paid, earned, toPay, extra, overdue, status };
}
