// Escrow wallet. Employers pre-fund wages; money is held while the shift is
// confirmed and released to the worker the moment the shift is closed.
// The platform's own ledger uses userId "platform" so revenue is auditable.
import { db, uid, save, getUser } from '../db.js';
import { emitTo } from '../core.js';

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

// Money in from outside (UPI top-up in production via Razorpay/Cashfree)
export function topUp(user, amount, note = 'Wallet top-up via UPI') {
  walletOf(user).balance += amount;
  record(user.id, 'topup', amount, { note });
  pushWallet(user);
  save();
}

export function holdEscrow(employer, amount, meta) {
  const w = walletOf(employer);
  w.balance -= amount;
  w.escrow += amount;
  record(employer.id, 'escrow_hold', -amount, { note: 'Wages held in escrow', ...meta });
  pushWallet(employer);
  save();
}

export function refundEscrow(employer, amount, meta) {
  if (!amount) return;
  const w = walletOf(employer);
  w.escrow -= amount;
  w.balance += amount;
  record(employer.id, 'escrow_refund', amount, { note: 'Escrow returned', ...meta });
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

// Anything the platform earns: service fee, subscriptions, boosts, urgent fee, fines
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

export function withdraw(worker, amount, instant, fee) {
  walletOf(worker).balance -= amount;
  record(worker.id, 'withdrawal', -amount, { note: instant ? 'Instant UPI payout' : 'Next-day UPI payout' });
  if (fee) chargeToPlatform(worker, 'payout_fee', fee, { note: 'Instant payout fee' });
  pushWallet(worker);
  save();
}

// Shift pay goes straight to the worker's UPI, free, unless they switched it off.
// Never sends more than the wallet holds, so an unpaid fine is settled first.
export function autoPayout(worker, amount, meta) {
  const upi = worker.profile?.upi;
  if (!upi || worker.profile.autoPayout === false) return 0;
  const send = Math.round(Math.min(amount, walletOf(worker).balance));
  if (send < 1) return 0;
  walletOf(worker).balance -= send;
  record(worker.id, 'withdrawal', -send, { note: `Sent to ${upi}`, ...meta });
  pushWallet(worker);
  save();
  return send;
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
