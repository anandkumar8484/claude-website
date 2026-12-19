// Worker rewards: weekly, monthly and yearly goals plus one-time milestones.
// Progress is worked out from the worker's own finished shifts, and a goal is
// paid once per period, straight into the wallet, the moment it is met.
import { db, getJob } from '../db.js';
import { REWARDS, MILESTONES } from '../config.js';
import { notify } from '../core.js';
import { payFromPlatform } from './wallet.js';
import { statsOf } from './reliability.js';

function periodOf(period, now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (period === 'week') {
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // back to Monday
    const start = d.getTime();
    d.setDate(d.getDate() + 7);
    return { start, end: d.getTime(), key: `w${start}` };
  }
  if (period === 'month') {
    d.setDate(1);
    const start = d.getTime();
    const key = `m${d.getFullYear()}-${d.getMonth() + 1}`;
    d.setMonth(d.getMonth() + 1);
    return { start, end: d.getTime(), key };
  }
  d.setMonth(0, 1);
  const start = d.getTime();
  const key = `y${d.getFullYear()}`;
  d.setFullYear(d.getFullYear() + 1);
  return { start, end: d.getTime(), key };
}

function ledger(u, { justCompleted = false } = {}) {
  if (!u.rewards) {
    // milestones already passed before rewards existed are not paid again
    const done = statsOf(u).completed;
    u.rewards = { paid: {}, baseline: justCompleted ? done - 1 : done };
  }
  return u.rewards;
}

const isWeekend = (b) => {
  const day = new Date(getJob(b.jobId)?.startAt ?? b.completedAt).getDay();
  return day === 0 || day === 6;
};

function goalProgress(r, bookings, now) {
  const { start, end, key } = periodOf(r.period, now);
  const inPeriod = (t) => t >= start && t < end;
  const done = bookings.filter((b) => b.status === 'completed' && inPeriod(b.completedAt));
  let progress = r.count === 'weekend' ? done.filter(isWeekend).length : done.length;
  let missed = null;
  if (r.count === 'perfect') {
    if (done.some((b) => b.late)) missed = 'You arrived late to a shift this month.';
    else if (bookings.some((b) => b.status === 'cancelled' && b.cancelledBy === 'worker' && inPeriod(b.cancelledAt))) missed = 'You cancelled a shift this month.';
    else if (bookings.some((b) => b.status === 'no_show' && inPeriod(b.noShowAt))) missed = 'You missed a shift this month.';
  }
  progress = Math.min(progress, r.target);
  return { key: `${r.id}:${key}`, progress, missed, endsAt: end };
}

// Everything the wallet screen shows, in the order a worker meets them
export function rewardsFor(u, now = Date.now()) {
  const book = ledger(u);
  const bookings = db.bookings.filter((b) => b.workerId === u.id);
  const goals = REWARDS.map((r) => {
    const g = goalProgress(r, bookings, now);
    return { id: r.id, period: r.period, title: r.title, rule: r.rule, amount: r.amount, target: r.target, progress: g.progress, missed: g.missed, endsAt: g.endsAt, earned: !!book.paid[g.key] };
  });
  const total = statsOf(u).completed;
  const next = MILESTONES.find((m) => m.target > book.baseline && !book.paid[`milestone:${m.target}`]);
  if (next) {
    goals.push({
      id: `milestone${next.target}`,
      period: 'milestone',
      title: `${next.target} shifts done`,
      rule: `A one-time bonus when you finish your ${next.target}th shift on ShiftSathi.`,
      amount: next.amount,
      target: next.target,
      progress: Math.min(total, next.target),
      missed: null,
      endsAt: null,
      earned: false,
    });
  }
  const earnedTotal = db.transactions.filter((t) => t.userId === u.id && t.type === 'reward').reduce((s, t) => s + t.amount, 0);
  return { goals, earnedTotal };
}

// Called after every finished shift: pays any goal that has just been met
export function checkRewards(u, now = Date.now()) {
  const book = ledger(u, { justCompleted: true });
  const bookings = db.bookings.filter((b) => b.workerId === u.id);
  const paid = [];
  const pay = (key, amount, title) => {
    book.paid[key] = now;
    payFromPlatform(u, 'reward', amount, { note: `${title} reward` });
    notify(u.id, { type: 'payment', priority: 'high', title: `You earned a ₹${amount} reward`, body: `${title}: goal reached. The money is in your wallet.`, link: '/w/wallet' });
    paid.push({ title, amount });
  };
  for (const r of REWARDS) {
    const g = goalProgress(r, bookings, now);
    if (!book.paid[g.key] && !g.missed && g.progress >= r.target) pay(g.key, r.amount, r.title);
  }
  const total = statsOf(u).completed;
  for (const m of MILESTONES) {
    const key = `milestone:${m.target}`;
    if (m.target > book.baseline && total >= m.target && !book.paid[key]) pay(key, m.amount, `${m.target} shifts done`);
  }
  return paid;
}
