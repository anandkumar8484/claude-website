// Wallet, payouts and employer plans. In production: Razorpay / Cashfree for
// UPI collection, RazorpayX payouts to the worker's UPI ID, and an escrow
// (nodal) account so wages are protected until the shift is done.
import { Router } from 'express';
import { db, save } from '../db.js';
import { PLANS, RULES } from '../config.js';
import { HttpError, notify, logEvent } from '../core.js';
import { ah, auth, requireRole, num } from '../http.js';
import { walletOf, topUp, withdraw, chargeToPlatform, transactionsFor } from '../services/wallet.js';
import { selfUser } from '../services/views.js';
import { tierOf } from '../services/reliability.js';
import { rewardsFor } from '../services/rewards.js';

const r = Router();
const fail = (s, m) => {
  throw new HttpError(s, m);
};

r.get('/wallet', auth, (req, res) => {
  const u = req.user;
  const txns = transactionsFor(u.id, 100);
  // earnings per day for the last 7 days (worker chart)
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const start = d.getTime();
    const end = start + 86400000;
    const sum = db.transactions
      .filter((t) => t.userId === u.id && ['earning', 'bonus', 'compensation', 'reward'].includes(t.type) && t.amount > 0 && t.at >= start && t.at < end)
      .reduce((s, t) => s + t.amount, 0);
    days.push({ day: start, amount: sum });
  }
  res.json({ wallet: walletOf(u), transactions: txns, week: days, rewards: u.role === 'worker' ? rewardsFor(u) : null });
});

// In production the payment company shows its own page for each of these and tells us when
// the money has arrived. Card numbers and bank passwords never reach this server.
const PAY_BY = { upi: 'UPI', card: 'Card', netbanking: 'Net banking' };

r.post(
  '/wallet/topup',
  auth,
  requireRole('employer'),
  ah((req, res) => {
    const amount = Math.round(num(req.body.amount));
    const method = PAY_BY[req.body.method] ? req.body.method : 'upi';
    const via = String(req.body.via || '').trim().slice(0, 50);
    const { min, max, upiMax } = RULES.topUp;
    if (amount < min || amount > max) fail(400, 'You can add between ₹100 and ₹2,00,000 at a time.');
    if (method === 'upi' && amount > upiMax) fail(400, 'UPI allows up to ₹1,00,000 in one payment. Use net banking or a card for more.');
    if (method === 'upi' && via.includes('@') && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(via)) fail(400, 'Check the UPI ID. It looks like name@bank.');
    if (method !== 'upi' && /\d{6,}/.test(via.replace(/[\s-]/g, ''))) fail(400, 'Please do not type card or account numbers here.');
    topUp(req.user, amount, [PAY_BY[method], via, 'demo payment'].filter(Boolean).join(', '), method);
    res.json({ wallet: walletOf(req.user) });
  }),
);

r.post(
  '/wallet/withdraw',
  auth,
  requireRole('worker'),
  ah((req, res) => {
    const u = req.user;
    const amount = Math.round(num(req.body.amount));
    const instant = !!req.body.instant;
    const fee = instant && tierOf(u) !== 'Platinum' ? RULES.instantPayoutFee : 0;
    if (amount < 50) fail(400, 'You can withdraw ₹50 or more.');
    if (amount + fee > walletOf(u).balance) fail(400, `Your balance is ₹${walletOf(u).balance}.${fee ? ` Instant payout costs ₹${fee}.` : ''}`);
    if (!u.profile?.upi) fail(400, 'Add your UPI ID in your profile first.');
    withdraw(u, amount, instant, fee);
    notify(u.id, { type: 'payment', title: `₹${amount} sent to ${u.profile.upi}`, body: instant ? 'Instant payout, usually arrives in under a minute.' : 'Arrives by tomorrow morning.', link: '/w/wallet' });
    res.json({ wallet: walletOf(u) });
  }),
);

r.post(
  '/plans/subscribe',
  auth,
  requireRole('employer'),
  ah((req, res) => {
    const u = req.user;
    const plan = PLANS[req.body.plan];
    if (!plan) fail(400, 'Unknown plan.');
    if (u.business.plan === plan.id) fail(409, `You are already on ${plan.name}.`);
    if (plan.price > walletOf(u).balance) fail(402, `Add ₹${plan.price - walletOf(u).balance} to your wallet to switch to ${plan.name}.`);
    if (plan.price) chargeToPlatform(u, 'subscription', plan.price, { note: `${plan.name} plan, monthly` });
    u.business.plan = plan.id;
    logEvent('subscription', `${u.business.name} switched to ${plan.name}`, {});
    save();
    res.json({ user: selfUser(u) });
  }),
);

export default r;
