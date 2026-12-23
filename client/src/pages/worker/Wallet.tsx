import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowDownLeft, ArrowUpRight, CalendarDays, CalendarRange, CheckCircle2, Flag, Gift, Lock, Trophy, Zap } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { useSocketEvent } from '../../lib/socket';
import { inr, relTime, TXN_LABEL } from '../../lib/format';
import { Button, Empty, Modal, PageLoader, Segmented } from '../../components/ui';
import type { Txn, Wallet } from '../../lib/types';

interface RewardGoal {
  id: string;
  period: 'week' | 'month' | 'year' | 'milestone';
  title: string;
  rule: string;
  amount: number;
  target: number;
  progress: number;
  missed: string | null;
  endsAt: number | null;
  earned: boolean;
}

interface WalletRes {
  wallet: Wallet;
  transactions: Txn[];
  week: { day: number; amount: number }[];
  rewards: { goals: RewardGoal[]; earnedTotal: number } | null;
}

const PERIOD: Record<RewardGoal['period'], { label: string; icon: typeof Gift; when: string }> = {
  week: { label: 'This week', icon: CalendarDays, when: 'this week' },
  month: { label: 'This month', icon: CalendarRange, when: 'this month' },
  year: { label: 'This year', icon: Trophy, when: 'this year' },
  milestone: { label: 'Milestone', icon: Flag, when: 'in total' },
};

const endsLabel = (endsAt: number) => {
  const days = Math.ceil((endsAt - Date.now()) / 86400000);
  if (days <= 1) return 'Ends tonight';
  if (days <= 7) return `${days} days left`;
  return `Ends ${new Date(endsAt - 1).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
};

// The goal the worker is closest to, used as a nudge next to the withdraw button
function nextGoal(goals: RewardGoal[]) {
  return goals
    .filter((g) => !g.earned && !g.missed && g.progress < g.target)
    .sort((a, b) => a.target - a.progress - (b.target - b.progress) || b.amount - a.amount)[0];
}

function RewardsSection({ goals, earnedTotal }: { goals: RewardGoal[]; earnedTotal: number }) {
  return (
    <section className="sheet rounded-3xl border border-line bg-white p-6" aria-labelledby="rewards-title">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="rewards-title" className="flex items-center gap-2 font-bold">
            <Gift className="h-5 w-5 text-haldi-600" />
            Rewards for regular work
          </h2>
          <p className="mt-1 text-sm text-slate-600">Extra money on top of your wages. It lands in this wallet the moment you reach a goal.</p>
        </div>
        {earnedTotal > 0 && (
          <span className="num rounded-full bg-mehendi-50 px-3 py-1 text-sm font-bold text-mehendi-600">{inr(earnedTotal)} earned from rewards</span>
        )}
      </div>
      <ul className="tiles mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {goals.map((g) => {
          const P = PERIOD[g.period];
          const pctDone = Math.round((g.progress / g.target) * 100);
          const left = g.target - g.progress;
          return (
            <li key={g.id} className={clsx('flex flex-col rounded-2xl border p-4', g.earned ? 'border-mehendi-500/40 bg-mehendi-50' : 'border-line bg-white')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <P.icon className="h-3.5 w-3.5" />
                    {P.label}
                  </div>
                  <h3 className="mt-1 font-bold">{g.title}</h3>
                </div>
                <span className={clsx('num shrink-0 rounded-full px-2.5 py-1 text-sm font-extrabold', g.earned ? 'bg-mehendi-500 text-white' : 'bg-haldi-50 text-ink')}>+{inr(g.amount)}</span>
              </div>
              <p className="mt-1 flex-1 text-sm text-slate-600">{g.rule}</p>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-xs">
                  <span className="num font-semibold">
                    {g.progress} of {g.target} shifts
                  </span>
                  {g.endsAt && !g.earned && <span className="text-slate-500">{endsLabel(g.endsAt)}</span>}
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`${g.title} progress`} aria-valuemin={0} aria-valuemax={g.target} aria-valuenow={g.progress}>
                  <div className={clsx('h-full rounded-full', g.earned ? 'bg-mehendi-500' : g.missed ? 'bg-slate-300' : 'bg-haldi-400')} style={{ width: `${Math.max(3, pctDone)}%` }} />
                </div>
                <p className={clsx('mt-2 text-xs font-semibold', g.earned ? 'text-mehendi-600' : g.missed ? 'text-sindoor-600' : 'text-slate-600')}>
                  {g.earned ? (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Earned. {inr(g.amount)} added to your wallet.
                    </span>
                  ) : g.missed ? (
                    `${g.missed} Try again next month.`
                  ) : (
                    `${left} more shift${left === 1 ? '' : 's'} ${P.when} to earn ${inr(g.amount)}.`
                  )}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function TxnList({ txns }: { txns: Txn[] }) {
  if (!txns.length) return <Empty title="No transactions yet" body="Payments, payouts and fees show up here." />;
  return (
    <ul className="divide-y divide-line">
      {txns.map((t) => {
        const amt = t.shown ?? t.amount;
        const pos = amt > 0;
        return (
          <li key={t.id} className="flex items-center gap-3 py-3">
            <span className={clsx('grid h-9 w-9 shrink-0 place-items-center rounded-full', pos ? 'bg-mehendi-50 text-mehendi-600' : 'bg-slate-100 text-slate-600')}>
              {pos ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{TXN_LABEL[t.type] || t.type}</div>
              <div className="truncate text-xs text-slate-500">
                {t.note && t.note !== (TXN_LABEL[t.type] || t.type) ? `${t.note}, ` : ''}
                {relTime(t.at)}
              </div>
            </div>
            <div className={clsx('num shrink-0 font-bold', pos ? 'text-mehendi-600' : 'text-ink')}>
              {pos ? '+' : '−'}
              {inr(Math.abs(amt))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function WorkerWallet() {
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const refresh = useAuth((s) => s.refresh);
  const [data, setData] = useState<WalletRes | null>(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [speed, setSpeed] = useState<'standard' | 'instant'>('standard');
  const [busy, setBusy] = useState(false);

  const load = () => api.get<WalletRes>('/wallet').then(setData);
  useEffect(() => {
    load();
  }, []);
  useSocketEvent('wallet:update', load);

  if (!data) return <PageLoader />;
  const max = Math.max(1, ...data.week.map((d) => d.amount));
  const weekTotal = data.week.reduce((s, d) => s + d.amount, 0);
  const balance = data.wallet.balance;
  const feeFor = (s: typeof speed) => (s === 'instant' && user.tier !== 'Platinum' ? meta.rules.instantPayoutFee : 0);
  const fee = feeFor(speed);
  const most = Math.max(0, balance - fee);
  const nudge = data.rewards ? nextGoal(data.rewards.goals) : undefined;

  const upi = user.profile?.upi;

  // Keep room for the fee, so "everything" still works after switching to instant
  const pickSpeed = (s: typeof speed) => {
    const room = Math.max(0, balance - feeFor(s));
    if (Number(amount) > room || Number(amount) === most) setAmount(String(room));
    setSpeed(s);
  };

  const withdraw = async () => {
    setBusy(true);
    try {
      await api.post('/wallet/withdraw', { amount: Number(amount), instant: speed === 'instant' });
      // the server's alert already says how much went where
      setOpen(false);
      setAmount('');
      load();
      refresh();
    } catch (e) {
      toast({ title: 'Could not send', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Wallet</h1>
      <div className="sheet-stack grid grid-cols-1 gap-4 max-md:gap-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="sheet rounded-3xl bg-neel-600 p-6 text-white">
          <div className="text-sm text-neel-100">In your wallet</div>
          <div className="num mt-1 font-display text-5xl font-extrabold">{inr(balance)}</div>
          <div className="mt-2 text-sm text-neel-100">
            {balance < 0
              ? 'This is a fine you owe. Your next shift pay clears it.'
              : `Your pay lands here when a shift closes, and stays until you send it to your UPI.${upi && balance < 50 ? ' You can send ₹50 or more.' : ''}`}
          </div>
          {upi ? (
            <Button
              variant="haldi"
              size="lg"
              className="mt-5 w-full"
              onClick={() => {
                setAmount(String(most));
                setOpen(true);
              }}
              disabled={balance < 50}
            >
              Send to my UPI
            </Button>
          ) : (
            <Link to="/w/profile" className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-haldi-400 font-bold text-ink hover:bg-haldi-300">
              Add my UPI ID
            </Link>
          )}
          <div className="mt-4 flex items-start gap-2 text-xs text-neel-100">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Businesses lock your wage when you book, so the money is there when you finish.
          </div>
          {nudge && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl bg-white/10 p-3 text-sm">
              <Gift className="mt-0.5 h-4 w-4 shrink-0 text-haldi-200" />
              <span>
                <span className="font-bold text-haldi-200">Next reward:</span> finish {nudge.target - nudge.progress} more shift{nudge.target - nudge.progress === 1 ? '' : 's'} {PERIOD[nudge.period].when} to get {inr(nudge.amount)} extra.
              </span>
            </div>
          )}
        </section>
        <section className="sheet rounded-3xl border border-line bg-white p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="font-bold">Last 7 days</h2>
            <span className="num font-display text-xl font-bold">{inr(weekTotal)}</span>
          </div>
          <div className="mt-6 flex h-36 items-end gap-2" role="img" aria-label={`Earnings over the last 7 days, ${inr(weekTotal)} in total`}>
            {data.week.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                <div className="num text-[11px] text-slate-500">{d.amount ? inr(d.amount) : ''}</div>
                <div className={clsx('w-full rounded-t-md', d.amount ? 'bg-haldi-400' : 'bg-slate-100')} style={{ height: `${Math.max(4, (d.amount / max) * 100)}px` }} />
                <div className="text-xs text-slate-500">{new Date(d.day).toLocaleDateString('en-IN', { weekday: 'short' })}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-mist p-3">
              <div className="text-slate-500">Lifetime earnings</div>
              <div className="num font-bold">{inr(user.trust?.earned)}</div>
            </div>
            <div className="rounded-xl bg-mist p-3">
              <div className="text-slate-500">Shifts completed</div>
              <div className="num font-bold">{user.completed}</div>
            </div>
          </div>
        </section>
      </div>

      {data.rewards && <RewardsSection goals={data.rewards.goals} earnedTotal={data.rewards.earnedTotal} />}

      <section className="sheet rounded-3xl border border-line bg-white p-6">
        <h2 className="font-bold">Transactions</h2>
        <TxnList txns={data.transactions} />
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title="Send to my UPI">
        <label className="label" htmlFor="amt">
          Amount
        </label>
        <input id="amt" className="field num text-2xl font-bold" inputMode="numeric" value={amount} onFocus={(e) => e.target.select()} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder={String(most)} />
        <button className="mt-1 text-sm font-semibold text-neel-600" onClick={() => setAmount(String(most))}>
          Send everything{fee ? ` (${inr(most)} after the fee)` : ''}
        </button>
        <div className="mt-4">
          <Segmented
            value={speed}
            onChange={pickSpeed}
            options={[
              { value: 'standard', label: 'Tomorrow, free' },
              {
                value: 'instant',
                label: (
                  <>
                    <Zap className="h-3.5 w-3.5" />
                    Instant, {user.tier === 'Platinum' ? 'free' : inr(meta.rules.instantPayoutFee)}
                  </>
                ),
              },
            ]}
          />
        </div>
        <p className="mt-3 text-sm text-slate-600">
          To {upi}. {fee ? `${inr(fee)} instant payout fee is taken from your balance.` : ''} This is a demo: no real money moves.
        </p>
        <Button className="mt-5 w-full" size="lg" onClick={withdraw} loading={busy} disabled={!Number(amount)}>
          Send {amount ? inr(Number(amount)) : ''}
        </Button>
      </Modal>
    </div>
  );
}
