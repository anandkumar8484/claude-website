import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  CalendarClock,
  CircleCheck,
  HandCoins,
  KeyRound,
  ListOrdered,
  MapPin,
  Navigation,
  Repeat,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, homeFor } from '../store/auth';
import { inr, pct } from '../lib/format';
import { Logo, Badge } from '../components/ui';
import { JobTicket } from '../components/JobTicket';
import { CATEGORY_ICON } from '../lib/categories';
import type { Job } from '../lib/types';

interface Stats {
  workers: number;
  employers: number;
  cities: number;
  openShifts: number;
  paidOut: number;
  online: number;
}

// Someone who is signed in goes straight to the page. Everyone else signs in first and lands there after.
function useStart() {
  const user = useAuth((s) => s.user);
  const is = (role: string) => user?.role === role && user.onboarded;
  return { find: is('worker') ? '/w' : '/login?role=worker', post: is('employer') ? '/e/post' : '/login?role=employer&next=/e/post' };
}

export function PublicNav({ dark }: { dark?: boolean }) {
  const user = useAuth((s) => s.user);
  return (
    <header className={dark ? 'text-white' : ''}>
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-4 py-4 md:px-8">
        <Link to="/" aria-label="ShiftSathi home">
          <Logo light={dark} />
        </Link>
        <nav className="hidden items-center gap-6 text-[15px] font-semibold md:flex" aria-label="Site">
          <Link to="/#workers" className={dark ? 'text-neel-100 hover:text-white' : 'text-slate-600 hover:text-ink'}>
            For workers
          </Link>
          <Link to="/#business" className={dark ? 'text-neel-100 hover:text-white' : 'text-slate-600 hover:text-ink'}>
            For businesses
          </Link>
          <Link to="/research" className={dark ? 'text-neel-100 hover:text-white' : 'text-slate-600 hover:text-ink'}>
            How the big apps work
          </Link>
        </nav>
        {user ? (
          <Link to={user.onboarded ? homeFor(user.role) : '/onboarding'} className="rounded-xl bg-haldi-400 px-4 py-2 text-sm font-bold text-ink hover:bg-haldi-300">
            Open app
          </Link>
        ) : (
          <Link to="/login" className={dark ? 'rounded-xl bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20' : 'rounded-xl bg-neel-600 px-4 py-2 text-sm font-bold text-white hover:bg-neel-700'}>
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}

export function PublicFooter() {
  const meta = useAuth((s) => s.meta);
  const start = useStart();
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto grid max-w-[1200px] gap-8 px-4 py-10 md:grid-cols-[1.2fr_2fr] md:px-8">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-slate-600">Part-time shifts for students and workers across India. Workers keep every rupee of their wages.</p>
          <p className="mt-4 text-xs text-slate-500">Prototype with simulated businesses and workers. No real money moves.</p>
        </div>
        <div>
          <h3 className="text-sm font-bold">Live in {meta?.cities.length || 16} cities</h3>
          <p className="mt-2 text-sm leading-7 text-slate-600">{meta?.cities.map((c) => c.name).join(', ')}</p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm font-semibold">
            <Link to={start.find} className="text-neel-600 hover:underline">
              Find shifts
            </Link>
            <Link to={start.post} className="text-neel-600 hover:underline">
              Hire staff
            </Link>
            <Link to="/research" className="text-neel-600 hover:underline">
              Research: Zomato, Swiggy, Uber, Rapido
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

const WORKER_FEATURES = [
  { icon: KeyRound, title: 'Book in one tap', body: 'Once your ID is checked, tap Book and the shift is yours. No calls and no waiting for approval on most shifts.' },
  { icon: Wallet, title: 'Full wage, paid the same night', body: 'Your wage is locked when you book. When the shift ends, all of it lands in your wallet, ready to send to your UPI.' },
  { icon: Zap, title: 'Go online, get urgent shifts', body: 'Switch on "Available now". When a shift nearby needs someone fast, it pops up with an urgent bonus.' },
  { icon: CalendarClock, title: 'Shifts around your classes', body: 'Filter by distance, pay and start time. Evening catering, weekend shop counters, Sunday salon rush.' },
  { icon: Navigation, title: 'Know how to get there', body: 'Road route, live ETA and the fare for bike taxi, auto, bus or metro, so you pick the cheapest way that still gets you there early.' },
  { icon: TrendingUp, title: 'Good work brings more work', body: 'Stars and a reliability score build your record. Gold and Platinum workers get first pick of new shifts.' },
];

const BUSINESS_FEATURES = [
  { icon: ShieldCheck, title: 'A replacement, or credit', body: 'If a worker does not come, we look for another one nearby at no extra fee. If nobody can come, you get credit.' },
  { icon: Sparkles, title: 'Post with three answers', body: 'What work, when and how many, and the pay we suggest for your city, day and season.' },
  { icon: ListOrdered, title: 'Checked workers, or your own pick', body: 'Workers with a checked ID and a good record book straight in. Prefer to choose? Confirm the best matches in one tap.' },
  { icon: MapPin, title: 'See who is coming', body: 'Live location and ETA for every worker. Each shift has a check-in code, so you know they are really at the venue.' },
  { icon: HandCoins, title: 'Pay everyone in one tap', body: 'Close the shift and the whole team is paid. If someone cancels or does not come, their wage goes back to your wallet.' },
  { icon: Repeat, title: 'Good team? Post it again', body: 'Copy a past shift in one tap. The people who worked it are asked first.' },
];

const STEPS = [
  {
    who: 'If you want work',
    steps: [
      ['Book', 'Tap Book on a shift near you. Your wage is locked for you.'],
      ['Reach and enter the code', 'The manager gives you 4 digits. The last one starts your shift.'],
      ['Get paid', 'When the shift ends, your full wage lands in your wallet the same night. Send it to your UPI when you like.'],
    ],
  },
  {
    who: 'If you need people',
    steps: [
      ['Post', 'Say what work, when, how many and the pay. Checked workers book in.'],
      ['Tell them the code', 'Watch the team arrive on the map and give each one your 4-digit code.'],
      ['Pay everyone', 'One tap pays the whole team. Tap the stars to rate them.'],
    ],
  },
];

export default function Landing() {
  const meta = useAuth((s) => s.meta);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const start = useStart();
  const sorry = meta?.rules.sorryCredit;
  const credit = sorry ? `${inr(sorry.standard)} credit (${inr(sorry.guarantee)} on Business)` : 'credit';

  useEffect(() => {
    api.get<{ jobs: Job[] }>('/public/jobs?limit=3').then((r) => setJobs(r.jobs)).catch(() => {});
    api.get<Stats>('/public/stats').then(setStats).catch(() => {});
  }, []);

  return (
    <div className="bg-mist">
      <section className="relative overflow-hidden bg-neel-800 pb-16 text-white md:pb-24">
        <PublicNav dark />
        <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 pt-8 md:px-8 md:pt-14 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 className="font-display text-[44px] font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-6xl lg:text-[76px]">
              Book a shift in one tap. Full wage the same night.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-neel-100">
              Catering at banquet halls, shop counters, salons, garages and wholesale markets. Pick a part-time shift near you, reach on time, and all of your pay lands in your wallet when it ends.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={start.find} className="inline-flex h-12 items-center rounded-xl bg-haldi-400 px-6 text-base font-bold text-ink hover:bg-haldi-300">
                Find shifts near me
              </Link>
              <Link to={start.post} className="inline-flex h-12 items-center rounded-xl border border-white/25 px-6 text-base font-bold text-white hover:bg-white/10">
                Hire staff for a shift
              </Link>
            </div>
            <ul className="mt-9 grid max-w-xl gap-3 text-sm text-neel-100 sm:grid-cols-3">
              <li className="flex items-start gap-2">
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-haldi-300" aria-hidden />
                Workers keep 100% of their wages
              </li>
              <li className="flex items-start gap-2">
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-haldi-300" aria-hidden />
                Your pay is locked before you leave home
              </li>
              <li className="flex items-start gap-2">
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-haldi-300" aria-hidden />
                Verified businesses and workers
              </li>
            </ul>
          </div>

          <div className="relative">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-neel-100">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mehendi-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-mehendi-400" />
              </span>
              {stats ? `${stats.openShifts} shifts open right now, ${stats.online} workers online` : 'Shifts open right now'}
            </div>
            <div className="space-y-4">
              {jobs.map((j, i) => (
                <div key={j.id} className="animate-deal" style={{ ['--r' as string]: `${[-1.2, 0.8, -0.4][i]}deg`, animationDelay: `${i * 140}ms` }}>
                  <Link to={start.find}>
                    <JobTicket job={j} notch="#1D1A4D" />
                  </Link>
                </div>
              ))}
              {!jobs.length && <div className="h-[420px] rounded-2xl bg-white/5" />}
            </div>
          </div>
        </div>
      </section>

      {stats && (
        <section className="border-b border-line bg-white">
          <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-6 px-4 py-8 md:grid-cols-4 md:px-8">
            {[
              ['Workers', stats.workers.toLocaleString('en-IN')],
              ['Businesses hiring', stats.employers.toLocaleString('en-IN')],
              ['Cities', String(stats.cities)],
              ['Paid to workers', inr(stats.paidOut)],
            ].map(([k, v]) => (
              <div key={k}>
                <div className="num font-display text-2xl font-extrabold min-[360px]:text-3xl">{v}</div>
                <div className="text-sm text-slate-600">{k}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-[1200px] px-4 py-16 md:px-8 md:py-24">
        <h2 className="max-w-2xl text-4xl font-extrabold leading-tight md:text-5xl">One app for both sides of a shift</h2>
        <p className="mt-4 max-w-2xl text-lg text-slate-600">
          The same way Rapido has riders and captains, ShiftSathi has job seekers and job makers. Each side gets its own app, built around what they worry about.
        </p>
        <div className="mt-10 grid gap-6 max-md:gap-0 lg:grid-cols-2">
          <div id="workers" className="scroll-mt-4 sheet rounded-3xl bg-white p-6 md:p-7">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <h3 className="text-2xl font-bold lg:text-[22px]">For students and job seekers</h3>
              <Link to={start.find} className="inline-flex h-11 items-center rounded-xl bg-neel-600 px-5 font-bold text-white hover:bg-neel-700">
                Find a shift
              </Link>
            </div>
            <ul className="mt-5 space-y-4">
              {WORKER_FEATURES.map((f) => (
                <li key={f.title} className="flex gap-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-haldi-100 text-haldi-600">
                    <f.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <div className="font-bold">{f.title}</div>
                    <p className="mt-0.5 text-[15px] leading-relaxed text-slate-600">{f.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div id="business" className="scroll-mt-4 sheet rounded-3xl bg-neel-600 p-6 text-white md:p-7">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <h3 className="text-2xl font-bold lg:text-[22px]">For halls, shops and garages</h3>
              <Link to={start.post} className="inline-flex h-11 items-center rounded-xl bg-haldi-400 px-5 font-bold text-ink hover:bg-haldi-300">
                Post a shift
              </Link>
            </div>
            <ul className="mt-5 space-y-4">
              {BUSINESS_FEATURES.map((f) => (
                <li key={f.title} className="flex gap-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-haldi-300">
                    <f.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <div className="font-bold">{f.title}</div>
                    <p className="mt-0.5 text-[15px] leading-relaxed text-neel-100">{f.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-wrap gap-2">
          {meta?.categories.map((c) => {
            const Icon = CATEGORY_ICON[c.id];
            return (
              <span key={c.id} className="chip cursor-default">
                {Icon && <Icon className="h-4 w-4 text-neel-500" aria-hidden />}
                {c.name}
              </span>
            );
          })}
        </div>
      </section>

      <section className="bg-white py-16 md:py-24">
        <div className="mx-auto max-w-[1200px] px-4 md:px-8">
          <h2 className="max-w-2xl text-4xl font-extrabold leading-tight md:text-5xl">How a shift works</h2>
          <p className="mt-4 max-w-2xl text-lg text-slate-600">Three steps on each side, from finding the shift to the money.</p>
          <div className="mt-10 space-y-10">
            {STEPS.map((side) => (
              <div key={side.who} className="grid gap-4 border-t border-line pt-6 lg:grid-cols-[220px_minmax(0,1fr)]">
                <h3 className="text-xl font-bold">{side.who}</h3>
                <ol className="grid gap-6 sm:grid-cols-3">
                  {side.steps.map(([title, body], i) => (
                    <li key={title}>
                      <span className="num grid h-9 w-9 place-items-center rounded-full bg-haldi-400 font-display text-lg font-extrabold text-ink">{i + 1}</span>
                      <div className="mt-3 text-lg font-bold leading-snug">{title}</div>
                      <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{body}</p>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 py-16 md:px-8 md:py-24 lg:grid-cols-2">
        <div>
          <h2 className="text-4xl font-extrabold leading-tight md:text-5xl">When someone drops out an hour before the wedding</h2>
          <p className="mt-4 text-lg text-slate-600">This is the problem catering contractors lose sleep over. ShiftSathi handles it the way Uber re-dispatches a cancelled ride.</p>
          <ol className="mt-8 space-y-4">
            {[
              ['Standby moves up', 'If you booked standby workers, the first one is confirmed instantly.'],
              ['Nearby, online workers get the offer', 'Workers within 3 km who are online get a popup with an urgent bonus. First to accept wins.'],
              ['The search widens', 'No taker in a few seconds? The radius grows to 5, 7, then 10 km, and the bonus grows with it. It stops at 10 km so whoever accepts can still reach in time.'],
              ['The no-show pays for the fix', 'The cancelling worker’s fine funds the bonus, so you pay no urgent fee.'],
              ['Still nobody? You are covered', `You get ${credit} in your wallet and your shift stays open to other workers.`],
            ].map(([t, b], i) => (
              <li key={t} className="flex gap-4">
                <span className="num grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sindoor-50 text-sm font-bold text-sindoor-600">{i + 1}</span>
                <div>
                  <div className="font-bold">{t}</div>
                  <p className="text-[15px] text-slate-600">{b}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <DispatchIllustration />
      </section>

      <section className="bg-white py-16 md:py-24">
        <div className="mx-auto max-w-[1200px] px-4 md:px-8">
          <h2 className="max-w-3xl text-4xl font-extrabold leading-tight md:text-5xl">Fair rules, shown before anyone commits</h2>
          <p className="mt-4 max-w-2xl text-lg text-slate-600">Reliability is the product. Workers see exactly what a cancellation costs before they confirm it, and businesses pay workers when they cancel late too.</p>
          <div className="mt-10 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="overflow-x-auto sheet-flush rounded-2xl border border-line">
              <table className="w-full min-w-[520px] text-left text-sm">
                <caption className="px-4 md:px-5 pt-4 text-left font-bold">If a worker cancels a confirmed shift</caption>
                <thead className="text-slate-500">
                  <tr className="border-b border-line">
                    <th className="px-4 md:px-5 py-3 font-semibold">Notice given</th>
                    <th className="px-3 py-3 font-semibold">Fine</th>
                    <th className="px-3 py-3 font-semibold">Reliability</th>
                    <th className="px-3 py-3 font-semibold">Strike</th>
                  </tr>
                </thead>
                <tbody>
                  {meta?.rules.cancellation.map((r) => (
                    <tr key={r.id} className="border-b border-line last:border-0">
                      <td className="px-4 md:px-5 py-3 font-medium">{r.label}</td>
                      <td className="num px-3 py-3">{r.fine ? inr(r.fine) : 'None'}</td>
                      <td className="num px-3 py-3">{r.reliability || 'No change'}</td>
                      <td className="px-3 py-3">{r.strike ? <Badge tone="red">Yes</Badge> : 'No'}</td>
                    </tr>
                  ))}
                  {meta && (
                    <tr className="bg-sindoor-50/60">
                      <td className="px-4 md:px-5 py-3 font-semibold text-sindoor-600">No-show (did not come, no message)</td>
                      <td className="num px-3 py-3 font-semibold">{inr(meta.rules.noShow.fine)}</td>
                      <td className="num px-3 py-3 font-semibold">{meta.rules.noShow.reliability}</td>
                      <td className="px-3 py-3">
                        <Badge tone="red">Yes</Badge>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {meta && (
                <p className="border-t border-line px-4 md:px-5 py-3 text-sm text-slate-600">
                  {meta.rules.strikesToSuspend} strikes in {meta.rules.strikeWindowDays} days pause the account for {meta.rules.suspensionDays} days. One genuine emergency a month is forgiven. Businesses that cancel within {meta.rules.employerCancel.noticeHours} hours pay the worker {inr(meta.rules.employerCancel.compensation)} or more: {pct(meta.rules.employerCancel.onTheWay)} of the wage if they are on the way, {pct(meta.rules.employerCancel.arrived)} if they have arrived.
                </p>
              )}
            </div>
            <div className="sheet rounded-2xl border border-line p-5">
              <h3 className="font-bold">Tiers reward reliability</h3>
              <ul className="mt-4 space-y-4">
                {meta?.tiers.map((t) => (
                  <li key={t.id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-display text-lg font-bold">{t.id}</span>
                      <span className="text-xs text-slate-500">{t.minShifts ? `${t.minShifts}+ shifts, ${t.minRating}★, ${t.minReliability}% reliable` : 'Everyone starts here'}</span>
                    </div>
                    <p className="text-sm text-slate-600">{t.perks.join(', ')}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-16 md:px-8 md:py-24">
        <h2 className="text-4xl font-extrabold leading-tight md:text-5xl">Pricing for businesses</h2>
        <p className="mt-4 max-w-2xl text-lg text-slate-600">Workers never pay to find work. Businesses pay a small service fee on wages, lower on monthly plans.</p>
        <div className="mt-10 grid gap-5 max-md:gap-0 md:grid-cols-3">
          {meta &&
            Object.values(meta.plans).map((p) => (
              <div key={p.id} className={p.id === 'pro' ? 'sheet rounded-3xl bg-neel-600 p-6 text-white' : 'sheet rounded-3xl border border-line bg-white p-6'}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-bold">{p.name}</h3>
                  {p.id === 'pro' && <span className="rounded-full bg-haldi-400 px-2.5 py-0.5 text-xs font-bold text-ink">Most banquet halls pick this</span>}
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="num font-display text-4xl font-extrabold">{p.price ? inr(p.price) : 'Free'}</span>
                  {p.price > 0 && <span className={p.id === 'pro' ? 'text-neel-100' : 'text-slate-500'}>/month</span>}
                </div>
                <ul className="mt-5 space-y-2 text-[15px]">
                  {p.perks.map((x) => (
                    <li key={x} className="flex gap-2">
                      <CircleCheck className={p.id === 'pro' ? 'mt-0.5 h-4 w-4 shrink-0 text-haldi-300' : 'mt-0.5 h-4 w-4 shrink-0 text-mehendi-500'} aria-hidden />
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      </section>

      <section className="bg-neel-800 text-white">
        <div className="mx-auto grid max-w-[1200px] items-center gap-8 px-4 py-14 md:grid-cols-[1.4fr_1fr] md:px-8">
          <div>
            <h2 className="text-3xl font-extrabold md:text-4xl">How Zomato, Swiggy, Uber and Rapido actually work</h2>
            <p className="mt-3 max-w-xl text-neel-100">The dispatch, pricing, rating and money systems behind India’s biggest gig platforms, and which parts ShiftSathi borrows.</p>
          </div>
          <div className="flex flex-wrap gap-3 md:justify-end">
            <Link to="/research" className="inline-flex h-12 items-center rounded-xl bg-haldi-400 px-6 font-bold text-ink hover:bg-haldi-300">
              Read the research
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}

function DispatchIllustration() {
  const dots = [
    { r: 60, a: 30, s: 'declined' },
    { r: 72, a: 160, s: 'declined' },
    { r: 118, a: 250, s: 'pending' },
    { r: 128, a: 95, s: 'accepted' },
    { r: 165, a: 200, s: 'idle' },
    { r: 175, a: 330, s: 'idle' },
    { r: 150, a: 20, s: 'idle' },
  ];
  const color = { declined: '#94A3B8', pending: '#F2B705', accepted: '#1F8A5B', idle: '#C7C9D9' } as Record<string, string>;
  return (
    <figure className="sheet rounded-3xl bg-white p-6">
      <svg viewBox="0 0 400 400" className="mx-auto w-full max-w-[420px]" role="img" aria-label="Search rings expanding from the venue to find a replacement worker">
        {[180, 135, 90, 45].map((r, i) => (
          <circle key={r} cx="200" cy="200" r={r} fill={i === 1 ? 'rgba(217,59,48,0.05)' : 'none'} stroke={i === 1 ? '#D93B30' : '#B6B2E6'} strokeWidth={i === 1 ? 2 : 1} strokeDasharray={i === 1 ? undefined : '4 6'} />
        ))}
        <circle cx="200" cy="200" r="45" fill="none" stroke="#D93B30" strokeWidth="2" className="origin-center animate-ring" style={{ transformBox: 'fill-box' }} />
        {dots.map((d, i) => {
          const x = 200 + d.r * Math.cos((d.a * Math.PI) / 180);
          const y = 200 + d.r * Math.sin((d.a * Math.PI) / 180);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={d.s === 'accepted' ? 11 : 8} fill={color[d.s]} stroke="#fff" strokeWidth="3" />
              {d.s === 'accepted' && <line x1={x} y1={y} x2="200" y2="200" stroke="#1F8A5B" strokeWidth="3" strokeDasharray="3 6" strokeLinecap="round" />}
            </g>
          );
        })}
        <rect x="181" y="181" width="38" height="38" rx="10" fill="#2E2A7A" />
        <text x="200" y="207" textAnchor="middle" fill="#F2B705" fontSize="20" fontWeight="800" fontFamily="Bricolage Grotesque">
          ₹
        </text>
        <text x="200" y="35" textAnchor="middle" fill="#64748B" fontSize="12">10 km</text>
        <text x="200" y="80" textAnchor="middle" fill="#64748B" fontSize="12">7 km</text>
        <text x="200" y="125" textAnchor="middle" fill="#D93B30" fontSize="12" fontWeight="700">5 km, bonus ₹160</text>
        <text x="200" y="170" textAnchor="middle" fill="#64748B" fontSize="12">3 km</text>
      </svg>
      <figcaption className="mt-4 flex flex-wrap justify-center gap-4 text-sm text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-mehendi-500" />
          Accepted
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-haldi-400" />
          Deciding
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-slate-400" />
          Said no
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" aria-hidden />
          Online workers
        </span>
        <span className="inline-flex items-center gap-1.5">
          <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
          Ranked by rating and distance
        </span>
      </figcaption>
    </figure>
  );
}
