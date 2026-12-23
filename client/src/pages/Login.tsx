import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Briefcase, ChevronLeft, GraduationCap, Radar, Store } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useAuth, homeFor, nextPath } from '../store/auth';
import { toast } from '../store/ui';
import { Button, Logo } from '../components/ui';
import type { Me } from '../lib/types';

type Role = 'worker' | 'employer';

export default function Login() {
  const [params] = useSearchParams();
  const next = nextPath(params);
  // a link to a worker's or a business's page already says who is signing in
  const initialRole = (params.get('role') as Role | null) || (next?.startsWith('/w') ? 'worker' : next?.startsWith('/e') ? 'employer' : null);
  const [role, setRole] = useState<Role | null>(initialRole);
  const [step, setStep] = useState<'role' | 'phone' | 'otp'>(initialRole ? 'phone' : 'role');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState(['', '', '', '']);
  const [demoOtp, setDemoOtp] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const login = useAuth((s) => s.login);
  const current = useAuth((s) => s.user);
  const nav = useNavigate();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const finish = (token: string, user: Me, isNew?: boolean) => {
    login(token, user);
    if (!user.onboarded && user.role !== 'admin') nav(next ? `/onboarding?next=${encodeURIComponent(next)}` : '/onboarding');
    else nav(next || homeFor(user.role));
    if (!isNew) toast({ title: `Welcome back, ${user.name.split(' ')[0]}`, tone: 'green' });
  };

  const sendOtp = async () => {
    setError(null);
    setBusy('otp');
    try {
      const r = await api.post<{ demoOtp: string; existingRole: Role | null }>('/auth/otp', { phone });
      setDemoOtp(r.demoOtp);
      if (r.existingRole && r.existingRole !== role) setRole(r.existingRole);
      setStep('otp');
      setOtp(['', '', '', '']);
      // unless they are already typing: moving the cursor back would lose a digit
      setTimeout(() => !boxes.current.some((b) => b && b === document.activeElement) && boxes.current[0]?.focus(), 50);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const verify = async (code = otp.join('')) => {
    if (code.length < 4) return;
    setError(null);
    setBusy('verify');
    try {
      const r = await api.post<{ token: string; user: Me; isNew: boolean }>('/auth/verify', { phone, otp: code, role });
      finish(r.token, r.user, r.isNew);
    } catch (e) {
      setError(errMsg(e));
      setOtp(['', '', '', '']);
      boxes.current[0]?.focus();
    } finally {
      setBusy(null);
    }
  };

  const demo = async (as: 'worker' | 'employer' | 'admin') => {
    setBusy(as);
    try {
      const r = await api.post<{ token: string; user: Me }>('/auth/demo', { as });
      finish(r.token, r.user);
    } catch (e) {
      toast({ title: 'Demo sign-in failed', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const setDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, '');
    let nextOtp = [...otp];
    let last = i;
    if (d.length >= 4) {
      // the whole code, pasted or filled in by the phone
      nextOtp = d.slice(0, 4).split('');
      last = 3;
    } else if (d.length > 1) {
      // typed faster than the cursor moves: the extra digits belong in the next empty boxes
      let at = i;
      for (const c of otp[i] && d.startsWith(otp[i]) ? d.slice(1) : d) {
        const empty = nextOtp.findIndex((x, k) => k >= i && !x);
        at = empty < 0 ? i : empty;
        nextOtp[at] = c;
      }
      last = at;
    } else nextOtp[i] = d;
    setOtp(nextOtp);
    if (d && last < 3) boxes.current[last + 1]?.focus();
    if (nextOtp.every(Boolean)) verify(nextOtp.join(''));
  };

  useEffect(() => {
    setError(null);
  }, [step]);

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[1fr_1.1fr]">
      {/* as tall as the screen and fixed beside the form, so the line is always in view */}
      <aside className="hidden overflow-hidden bg-neel-800 p-10 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <Link to="/" aria-label="ShiftSathi home">
          <Logo light />
        </Link>
        <div className="relative z-10 m-auto max-w-md pb-10">
          <p className="font-display text-4xl font-extrabold leading-tight xl:text-5xl">Kaam paas mein. Paisa usi din.</p>
          <p className="mt-4 text-lg text-neel-100">Work close to home, money the same day. Thousands of shifts at banquet halls, shops, salons and garages across 16 cities.</p>
        </div>
        <div className="pointer-events-none absolute -right-24 top-24 h-80 w-80 rounded-full border-[40px] border-white/5" />
        <div className="pointer-events-none absolute -right-8 top-56 h-40 w-40 rounded-full border-[24px] border-haldi-400/20" />
      </aside>

      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <Link to="/" className="lg:hidden" aria-label="ShiftSathi home">
            <Logo />
          </Link>
          <Link to="/" className="text-sm font-semibold text-slate-600 hover:text-ink">
            Back to home
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-10">
          {current && (current.onboarded || current.role === 'admin') && (
            <div className="mb-8 rounded-2xl border border-neel-100 bg-white p-4">
              <p className="text-sm text-slate-600">
                This tab is signed in as <span className="font-semibold text-ink">{current.businessName || current.name}</span>. Sign in below with another account to use both side by side: your other tabs stay signed in.
              </p>
              <Button size="sm" className="mt-3" onClick={() => nav(homeFor(current.role))}>
                Continue as {current.businessName || current.name.split(' ')[0]}
              </Button>
            </div>
          )}
          {next?.includes('friend=') && <p className="mb-6 rounded-2xl bg-mehendi-50 p-4 text-sm font-semibold text-mehendi-600">A friend shared a shift with you. Sign in to read about it and book your own spot.</p>}
          {step === 'role' && (
            <>
              <h1 className="text-3xl font-extrabold">What brings you here?</h1>
              <p className="mt-2 text-slate-600">You can use the same number for one role.</p>
              <div className="mt-6 grid gap-3">
                <RoleCard
                  icon={<GraduationCap className="h-6 w-6" />}
                  title="I want work"
                  body="Students and job seekers: find part-time shifts near you and get paid the same day."
                  onClick={() => {
                    setRole('worker');
                    setStep('phone');
                  }}
                />
                <RoleCard
                  icon={<Store className="h-6 w-6" />}
                  title="I want to hire"
                  body="Banquet halls, caterers, shops, salons, garages: get reliable staff for a shift."
                  onClick={() => {
                    setRole('employer');
                    setStep('phone');
                  }}
                />
              </div>
            </>
          )}

          {step === 'phone' && (
            <>
              <button onClick={() => setStep('role')} className="mb-6 inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-ink">
                <ChevronLeft className="h-4 w-4" />
                {role === 'employer' ? 'Hiring staff' : 'Looking for work'}
              </button>
              <h1 className="text-3xl font-extrabold">{role === 'employer' ? 'Sign in to post a shift' : 'Sign in to find a shift'}</h1>
              <p className="mt-2 text-slate-600">Enter your mobile number and we will send a 4-digit OTP. No passwords to remember.</p>
              <form
                className="mt-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendOtp();
                }}
              >
                <label className="label" htmlFor="phone">
                  Mobile number
                </label>
                <div className="flex gap-2">
                  <span className="field w-auto shrink-0 bg-mist font-semibold text-slate-600">+91</span>
                  <input
                    id="phone"
                    className="field num text-lg tracking-wider"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="98765 43210"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    autoFocus
                  />
                </div>
                {error && <p className="mt-2 text-sm font-medium text-sindoor-600">{error}</p>}
                <Button type="submit" size="lg" className="mt-4 w-full" disabled={phone.length !== 10} loading={busy === 'otp'}>
                  Send OTP
                </Button>
              </form>
            </>
          )}

          {step === 'otp' && (
            <>
              <button onClick={() => setStep('phone')} className="mb-6 inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-ink">
                <ChevronLeft className="h-4 w-4" />
                Change number
              </button>
              <h1 className="text-3xl font-extrabold">Enter the OTP</h1>
              <p className="mt-2 text-slate-600">Sent to +91 {phone.replace(/(\d{5})(\d{5})/, '$1 $2')}</p>
              {demoOtp && (
                <p className="mt-4 rounded-xl bg-haldi-50 px-4 py-3 text-sm text-haldi-600">
                  Prototype mode: no SMS is sent. Your OTP is <span className="num font-bold text-ink">{demoOtp}</span>
                </p>
              )}
              <div className="mt-6 flex gap-3" role="group" aria-label="One-time password">
                {otp.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => (boxes.current[i] = el)}
                    className="field num h-14 w-14 text-center text-2xl font-bold"
                    inputMode="numeric"
                    autoComplete={i === 0 ? 'one-time-code' : 'off'}
                    maxLength={4}
                    value={d}
                    aria-label={`Digit ${i + 1}`}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setDigit(i, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' && !otp[i] && i > 0) boxes.current[i - 1]?.focus();
                    }}
                  />
                ))}
              </div>
              {error && <p className="mt-3 text-sm font-medium text-sindoor-600">{error}</p>}
              <Button size="lg" className="mt-5 w-full" onClick={() => verify()} disabled={otp.join('').length < 4} loading={busy === 'verify'}>
                Verify and continue
              </Button>
              <button onClick={sendOtp} className="mt-3 w-full text-sm font-semibold text-neel-600 hover:underline">
                Send a new OTP
              </button>
            </>
          )}

          <div className="mt-10 border-t border-line pt-6">
            <h2 className="text-sm font-bold">Explore with a demo account</h2>
            <p className="mt-1 text-sm text-slate-600">Open the worker in one tab and the business in another to chat, call and track each other live.</p>
            <div className="mt-4 grid grid-cols-1 gap-2">
              <DemoButton icon={<GraduationCap className="h-5 w-5" />} title="Rahul, college student" body="Worker in Delhi, Silver tier, 14 shifts done" onClick={() => demo('worker')} loading={busy === 'worker'} />
              <DemoButton icon={<Briefcase className="h-5 w-5" />} title="Royal Palace Banquet" body="Banquet hall in Rajouri Garden, Delhi, Pro plan" onClick={() => demo('employer')} loading={busy === 'employer'} />
              <DemoButton icon={<Radar className="h-5 w-5" />} title="Ops control room" body="Live map, revenue and events across all cities" onClick={() => demo('admin')} loading={busy === 'admin'} />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function RoleCard({ icon, title, body, onClick }: { icon: React.ReactNode; title: string; body: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-start gap-4 rounded-2xl border border-line bg-white p-5 text-left transition hover:border-neel-400 hover:shadow-ticket">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-haldi-100 text-haldi-600">{icon}</span>
      <span>
        <span className="block font-display text-xl font-bold">{title}</span>
        <span className="mt-1 block text-sm text-slate-600">{body}</span>
      </span>
    </button>
  );
}

function DemoButton({ icon, title, body, onClick, loading }: { icon: React.ReactNode; title: string; body: string; onClick: () => void; loading?: boolean }) {
  return (
    <button onClick={onClick} disabled={loading} className={clsx('flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 text-left transition hover:border-neel-300 hover:bg-neel-50', loading && 'opacity-60')}>
      <span className="text-neel-500">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-bold">{title}</span>
        <span className="block truncate text-xs text-slate-500">{body}</span>
      </span>
    </button>
  );
}
