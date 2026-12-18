import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Check, Lock } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { useSocketEvent } from '../../lib/socket';
import { inr, pct } from '../../lib/format';
import { Button, Modal, PageLoader } from '../../components/ui';
import { TxnList } from '../worker/Wallet';
import type { Me, Txn, Wallet } from '../../lib/types';

export default function EmployerWallet() {
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const setUser = useAuth((s) => s.setUser);
  const refresh = useAuth((s) => s.refresh);
  const [data, setData] = useState<{ wallet: Wallet; transactions: Txn[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(5000);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => api.get<{ wallet: Wallet; transactions: Txn[] }>('/wallet').then(setData);
  useEffect(() => {
    load();
  }, []);
  useSocketEvent('wallet:update', load);

  const topUp = async () => {
    setBusy('topup');
    try {
      await api.post('/wallet/topup', { amount });
      toast({ title: `${inr(amount)} added to your wallet`, body: 'Demo top-up. No real money was charged.', tone: 'green' });
      setOpen(false);
      load();
      refresh();
    } catch (e) {
      toast({ title: 'Could not add money', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const subscribe = async (plan: string) => {
    setBusy(plan);
    try {
      const { user: u } = await api.post<{ user: Me }>('/plans/subscribe', { plan });
      setUser(u);
      toast({ title: `You are on the ${u.planInfo?.name} plan`, tone: 'green' });
      load();
    } catch (e) {
      toast({ title: 'Could not change plan', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  if (!data) return <PageLoader />;
  const current = user.business?.plan || 'free';

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Wallet and plans</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-3xl bg-neel-600 p-6 text-white">
          <div className="text-sm text-neel-100">Available balance</div>
          <div className="num mt-1 font-display text-5xl font-extrabold">{inr(data.wallet.balance)}</div>
          <Button variant="haldi" size="lg" className="mt-5 w-full" onClick={() => setOpen(true)}>
            Add money
          </Button>
        </section>
        <section className="rounded-3xl border border-line bg-white p-6">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Lock className="h-4 w-4" />
            Held in escrow
          </div>
          <div className="num mt-1 font-display text-4xl font-bold">{inr(data.wallet.escrow)}</div>
          <p className="mt-3 text-sm text-slate-600">
            Wages for confirmed workers stay here until you close each shift. If a worker cancels or does not show up, their share comes straight back to your balance.
          </p>
        </section>
      </div>

      <section>
        <h2 className="mb-3 text-lg font-bold">Plans</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {Object.values(meta.plans).map((p) => {
            const on = p.id === current;
            return (
              <article key={p.id} className={clsx('flex flex-col rounded-3xl border bg-white p-5', on ? 'border-neel-500 ring-2 ring-neel-100' : 'border-line')}>
                <div className="flex items-baseline justify-between">
                  <h3 className="text-xl font-bold">{p.name}</h3>
                  {on && <span className="text-sm font-semibold text-neel-600">Current plan</span>}
                </div>
                <div className="mt-2">
                  <span className="num font-display text-3xl font-extrabold">{p.price ? inr(p.price) : 'Free'}</span>
                  {p.price > 0 && <span className="text-slate-500"> a month</span>}
                </div>
                <ul className="mt-4 flex-1 space-y-2 text-sm">
                  <li className="flex gap-2">
                    <Check className="h-4 w-4 shrink-0 text-mehendi-500" />
                    {pct(p.feePct)} service fee on wages
                  </li>
                  <li className="flex gap-2">
                    <Check className="h-4 w-4 shrink-0 text-mehendi-500" />
                    {p.monthlyPosts > 999 ? 'Unlimited shift posts' : `${p.monthlyPosts} shift posts a month`}
                  </li>
                  <li className="flex gap-2">
                    <Check className="h-4 w-4 shrink-0 text-mehendi-500" />
                    {p.urgentFee ? `Urgent search for ${inr(p.urgentFee)}` : 'Urgent search included'}
                  </li>
                  {p.perks.map((x) => (
                    <li key={x} className="flex gap-2">
                      <Check className="h-4 w-4 shrink-0 text-mehendi-500" />
                      {x}
                    </li>
                  ))}
                </ul>
                {!on && (
                  <Button className="mt-5" variant={p.id === 'pro' ? 'primary' : 'outline'} onClick={() => subscribe(p.id)} loading={busy === p.id}>
                    Switch to {p.name}
                  </Button>
                )}
              </article>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-slate-500">Plan charges come from your wallet balance. This is a demo, no real money is involved.</p>
      </section>

      <section className="rounded-3xl border border-line bg-white p-6">
        <h2 className="font-bold">Transactions</h2>
        <TxnList txns={data.transactions} />
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title="Add money">
        <div className="grid grid-cols-3 gap-2">
          {[2000, 5000, 10000, 25000, 50000, 100000].map((v) => (
            <button key={v} onClick={() => setAmount(v)} className={clsx('chip justify-center', amount === v && 'chip-on')}>
              {inr(v)}
            </button>
          ))}
        </div>
        <p className="mt-4 text-sm text-slate-600">In the real product this opens UPI or card checkout. Here it adds demo money instantly.</p>
        <Button className="mt-4 w-full" size="lg" onClick={topUp} loading={busy === 'topup'}>
          Add {inr(amount)}
        </Button>
      </Modal>
    </div>
  );
}
