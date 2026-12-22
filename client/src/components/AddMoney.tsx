import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, CreditCard, Landmark, Loader2, Smartphone } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { inr } from '../lib/format';
import { useAuth } from '../store/auth';
import { useUI } from '../store/ui';
import { Button, Modal } from './ui';
import type { Wallet } from '../lib/types';

type Method = 'upi' | 'card' | 'netbanking';
const METHODS: { id: Method; title: string; body: string; icon: typeof CreditCard; options: string[] }[] = [
  { id: 'upi', title: 'UPI', body: 'Google Pay, PhonePe, Paytm or any UPI ID', icon: Smartphone, options: ['Google Pay', 'PhonePe', 'Paytm', 'BHIM', 'UPI ID'] },
  { id: 'card', title: 'Card', body: 'Debit or credit card', icon: CreditCard, options: ['Debit card', 'Credit card'] },
  { id: 'netbanking', title: 'Net banking', body: 'Pay from your bank account', icon: Landmark, options: ['SBI', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak', 'PNB', 'Bank of Baroda', 'Another bank'] },
];
const QUICK = [1000, 2000, 5000, 10000, 25000, 50000];
const UPI_ID = /^[\w.-]{2,}@[a-z]{2,}$/i;

/** One box for the whole business side: pick the amount, pick how to pay, done. */
export function AddMoney() {
  const ask = useUI((s) => s.money);
  if (!ask) return null;
  return <Box key={`${ask.short}-${ask.text}`} />;
}

function Box() {
  const { short = 0, text, then } = useUI((s) => s.money)!;
  const setMoney = useUI((s) => s.setMoney);
  const user = useAuth((s) => s.user)!;
  const patchUser = useAuth((s) => s.patchUser);
  const { min, max, upiMax } = useAuth((s) => s.meta)!.rules.topUp;
  const need = short ? Math.max(short, min) : 0;
  const [amount, setAmount] = useState(String(need || 5000));
  const [method, setMethod] = useState<Method>(need > upiMax ? 'netbanking' : 'upi');
  const [via, setVia] = useState<Record<Method, string>>({ upi: 'Google Pay', card: 'Debit card', netbanking: 'SBI' });
  const [upiId, setUpiId] = useState('');
  const [step, setStep] = useState<'choose' | 'pay' | 'done'>('choose');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [balance, setBalance] = useState(user.wallet.balance);
  const close = () => !busy && setMoney(null);
  useEffect(() => setError(null), [amount, method, via, upiId]);

  const n = Number(amount) || 0;
  const byId = method === 'upi' && via.upi === 'UPI ID';
  const name = byId ? upiId : via[method];
  const problem =
    n < min ? `Add ${inr(min)} or more.`
    : n > max ? `You can add up to ${inr(max)} at a time.`
    : method === 'upi' && n > upiMax ? `UPI allows up to ${inr(upiMax)} in one payment. Choose card or net banking for more.`
    : byId && !UPI_ID.test(upiId) ? 'Enter your UPI ID, like name@bank.'
    : null;

  const pay = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ wallet: Wallet }>('/wallet/topup', { amount: n, method, via: name });
      patchUser({ wallet: r.wallet });
      setBalance(r.wallet.balance);
      setStep('done');
    } catch (e) {
      setError(errMsg(e));
      setStep('choose');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'done') {
    const left = short - n;
    return (
      <Modal open onClose={close} title="Money added">
        <div className="text-center" role="status">
          <CheckCircle2 className="mx-auto h-14 w-14 text-mehendi-500" aria-hidden />
          <p className="num mt-3 font-display text-3xl font-extrabold">{inr(n)}</p>
          <p className="mt-1 text-slate-600">
            Your wallet now has <span className="num font-bold text-ink">{inr(balance)}</span>
          </p>
        </div>
        {then && left <= 0 ? (
          <Button
            size="lg"
            className="mt-6 w-full"
            onClick={() => {
              setMoney(null);
              then.run();
            }}
          >
            {then.label}
          </Button>
        ) : (
          <Button size="lg" className="mt-6 w-full" onClick={close}>
            Done
          </Button>
        )}
      </Modal>
    );
  }

  if (step === 'pay')
    return (
      <Modal open onClose={close} title={`Pay ${inr(n)}`}>
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-mist px-4 py-7 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-neel-500" aria-hidden />
          <p className="font-bold">
            {byId ? `Approve the request sent to ${upiId}` : method === 'upi' ? `Approve the payment in ${name}` : method === 'card' ? 'The secure card page opens here' : name === 'Another bank' ? 'The list of all banks opens here' : `The ${name} sign-in page opens here`}
          </p>
          <p className="text-sm text-slate-600">
            {method === 'upi' ? 'You enter your UPI PIN only inside your own app.' : method === 'card' ? 'You type the card number there, never in ShiftSathi.' : 'You sign in to your bank there, never in ShiftSathi.'}
          </p>
        </div>
        <p className="mt-4 rounded-xl bg-haldi-50 p-3 text-sm text-haldi-600">This is a demo, so no real money is taken. Tap the button below as if you had paid.</p>
        <Button size="lg" className="mt-4 w-full" onClick={pay} loading={busy}>
          I have paid {inr(n)}
        </Button>
        <Button size="lg" variant="ghost" className="mt-2 w-full" onClick={() => setStep('choose')} disabled={busy}>
          Cancel payment
        </Button>
      </Modal>
    );

  return (
    <Modal
      open
      onClose={close}
      title={short ? 'Add money to continue' : 'Add money'}
      footer={
        <>
          {(error || problem) && <p className="mb-2 text-sm font-medium text-sindoor-600">{error || problem}</p>}
          <Button size="lg" className="w-full" onClick={() => setStep('pay')} disabled={!!problem}>
            Pay {inr(n)}
          </Button>
        </>
      }
    >
      {text && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-haldi-50 px-4 py-3" role="alert">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-haldi-600" aria-hidden />
          <p className="text-sm">{text}</p>
        </div>
      )}
      <label className="label" htmlFor="add-amount">
        Amount
      </label>
      <div className="flex gap-2">
        <span className="field w-auto shrink-0 bg-mist font-semibold text-slate-600">₹</span>
        <input id="add-amount" className="field num text-lg font-bold" inputMode="numeric" value={amount} onFocus={(e) => e.target.select()} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))} />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {[...(need ? [need] : []), ...QUICK.filter((v) => v > need)].slice(0, need ? 4 : 6).map((v) => (
          <button key={v} onClick={() => setAmount(String(v))} aria-pressed={n === v} className={clsx('chip num', n === v && 'chip-on')}>
            {inr(v)}
          </button>
        ))}
      </div>

      <div className="label mt-4">How do you want to pay?</div>
      <div className="space-y-2" role="radiogroup" aria-label="How do you want to pay?">
        {METHODS.map((x) => {
          const on = x.id === method;
          return (
            <div key={x.id} className={clsx('rounded-2xl border', on ? 'border-neel-500 bg-neel-50/50' : 'border-line')}>
              <button role="radio" aria-checked={on} onClick={() => setMethod(x.id)} className="flex w-full items-center gap-3 px-3.5 py-2 text-left">
                <x.icon className="h-5 w-5 shrink-0 text-neel-500" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{x.title}</span>
                  {!on && <span className="block text-sm text-slate-600">{x.body}</span>}
                </span>
                <span className={clsx('h-5 w-5 shrink-0 rounded-full border-2', on ? 'border-[6px] border-neel-600' : 'border-slate-300')} aria-hidden />
              </button>
              {on && (
                <div className="px-3.5 pb-3">
                  <div className="flex flex-wrap gap-1.5">
                    {x.options.map((o) => (
                      <button key={o} onClick={() => setVia({ ...via, [x.id]: o })} aria-pressed={via[x.id] === o} className={clsx('chip px-2.5', via[x.id] === o && 'chip-on')}>
                        {o}
                      </button>
                    ))}
                  </div>
                  {byId && <input className="field mt-3" aria-label="Your UPI ID" placeholder="name@bank" autoCapitalize="none" value={upiId} onChange={(e) => setUpiId(e.target.value.trim())} />}
                  {x.id === 'card' && <p className="mt-2 text-xs text-slate-600">ShiftSathi never sees or saves your card number.</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
