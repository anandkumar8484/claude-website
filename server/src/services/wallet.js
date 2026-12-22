// Escrow wallet. Employers pre-fund wages; the wage and the service fee are held
// together while the shift is confirmed, and released the moment it is closed.
// A business can only spend what is in its wallet, so its balance never goes below zero.
// The platform's own ledger uses userId "platform" so revenue is auditable.
import { db, uid, save, getUser } from '../db.js';
import { PLANS } from '../config.js';
import { HttpError, emitTo } from '../core.js';

export const PLATFORM = 'platform';

export function walletOf(user) {
  if (!user.wallet) user.wallet = { balance: 0, escrow: 0 };
  return user.wallet;
}

function record(userId, type, amount, meta = {}) {
  const t = { id: uid('txn'), userId, type, amount: Math.round(amount), at: Date.now(), ...meta };
  db.transactions.push(t);
  return t;
}

function pushWallet(user) {
  if (user && user.id !== PLATFORM) emitTo(user.id, 'wallet:update', walletOf(user));
}

// What one worker on this shift costs the business: the wage plus our service fee
export const feeFor = (job, employer) => Math.round(job.pay * PLANS[employer?.business?.plan || 'free'].feePct);
export const shiftCost = (job, employer) => job.pay + feeFor(job, employer);

// How much is missing for this amount. Simulated businesses always have the money.
export const shortBy = (user, amount) => (user.isBot ? 0 : Math.max(0, Math.ceil(amount - walletOf(user).balance)));

// Call before every charge to a business. Stops with a message that says how much to add.
export function needMoney(user, amount, purpose) {
  if (user.isBot) {
    const missing = Math.ceil(amount - walletOf(user).balance);
    if (missing > 0) topUp(user, missing + 5000);
    return;
  }
  const short = shortBy(user, amount);
  if (!short) return;
  const empty = walletOf(user).balance <= 0;
  throw new HttpError(402, `${empty ? 'Your wallet is empty' : 'There is not enough money in your wallet'}. Please add ₹${short.toLocaleString('en-IN')} to ${purpose}.`, { short });
}

// Money in from outside (in production via Razorpay/Cashfree: UPI, cards, net banking)
export function topUp(user, amount, note = 'UPI', method = 'upi') {
  walletOf(user).balance += amount;
  record(user.id, 'topup', amount, { note, method });
  pushWallet(user);
  save();
}

export function holdEscrow(employer, wage, fee, meta) {
  const w = walletOf(employer);
  const amount = wage + fee;
  w.balance -= amount;
  w.escrow += amount;
  record(employer.id, 'escrow_hold', -amount, { note: `₹${wage} wage and ₹${fee} service fee`, ...meta });
  pushWallet(employer);
  save();
}

export function refundEscrow(employer, amount, meta) {
  if (!amount) return;
  const w = walletOf(employer);
  w.escrow -= amount;
  w.balance += amount;
  record(employer.id, 'escrow_refund', amount, { note: 'Wage and service fee returned', ...meta });
  pushWallet(employer);
  save();
}

export function releaseEscrow(employer, worker, amount, meta) {
  walletOf(employer).escrow -= amount;
  record(employer.id, 'escrow_release', 0, { note: `Wages paid to ${worker.name}`, shown: -amount, ...meta });
  walletOf(worker).balance += amount;
  record(worker.id, 'earning', amount, { note: 'Shift earnings', ...meta });
  pushWallet(employer);
  pushWallet(worker);
  save();
}

// The service fee was held together with the wage. What is not used goes back to the business.
export function takeHeldFee(employer, held, fee, meta) {
  const w = walletOf(employer);
  w.escrow -= held;
  w.balance += held - fee;
  if (fee) {
    record(employer.id, 'fee', 0, { shown: -fee, ...meta });
    record(PLATFORM, 'fee', fee, { from: employer.id, ...meta });
  }
  if (held > fee) record(employer.id, 'escrow_refund', held - fee, { jobId: meta.jobId, note: 'Lower service fee on your plan' });
  pushWallet(employer);
  save();
}

// Anything else the platform earns: service fee, subscriptions, boosts, urgent fee, fines
export function chargeToPlatform(user, type, amount, meta) {
  if (!amount) return;
  walletOf(user).balance -= amount;
  record(user.id, type, -amount, meta);
  record(PLATFORM, type, amount, { from: user.id, ...meta });
  pushWallet(user);
  save();
}

// Platform pays out of its own pocket (urgent bonuses, sorry credits)
export function payFromPlatform(user, type, amount, meta) {
  if (!amount) return;
  walletOf(user).balance += amount;
  record(user.id, type, amount, meta);
  record(PLATFORM, type, -amount, { to: user.id, ...meta });
  pushWallet(user);
  save();
}

// One user pays another directly (employer cancellation compensation)
export function transfer(from, to, type, amount, meta) {
  walletOf(from).balance -= amount;
  walletOf(to).balance += amount;
  record(from.id, type, -amount, { to: to.id, ...meta });
  record(to.id, type, amount, { from: from.id, ...meta });
  pushWallet(from);
  pushWallet(to);
  save();
}

// Money leaves the wallet only here, when the worker asks for it
export function withdraw(worker, amount, instant, fee) {
  walletOf(worker).balance -= amount;
  record(worker.id, 'withdrawal', -amount, { note: `${worker.profile.upi}, ${instant ? 'instant' : 'next day'}` });
  if (fee) chargeToPlatform(worker, 'payout_fee', fee, { note: 'Instant payout fee' });
  pushWallet(worker);
  save();
}

export function transactionsFor(userId, limit = 80) {
  const out = [];
  for (let i = db.transactions.length - 1; i >= 0 && out.length < limit; i--) {
    if (db.transactions[i].userId === userId) out.push(db.transactions[i]);
  }
  return out;
}

const REVENUE_LABELS = {
  fee: 'Service fee on wages',
  subscription: 'Employer subscriptions',
  boost: 'Featured job boosts',
  urgent_fee: 'Urgent replacement fee',
  penalty: 'Worker cancellation fines',
  payout_fee: 'Instant payout fee',
  bonus: 'Urgent bonuses paid out',
  reward: 'Worker rewards paid out',
  sorry_credit: 'Sorry credits to employers',
  promo: 'Welcome credits (marketing)',
};

export function platformRevenue() {
  const sums = {};
  for (const t of db.transactions) {
    if (t.userId !== PLATFORM) continue;
    sums[t.type] = (sums[t.type] || 0) + t.amount;
  }
  const rows = Object.entries(REVENUE_LABELS).map(([type, label]) => ({ type, label, amount: sums[type] || 0 }));
  const net = rows.reduce((s, r) => s + r.amount, 0);
  return { rows, net };
}

export const userById = getUser;
