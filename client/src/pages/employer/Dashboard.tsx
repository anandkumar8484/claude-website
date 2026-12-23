import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, ChevronRight, FlaskConical, MapPin, Navigation, Plus, Repeat, UserX, Users, Wallet } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { addMoney, askForMoney } from '../../lib/money';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { useSocketEvent } from '../../lib/socket';
import { TRAVEL_BY } from '../../lib/geo';
import { whoText } from '../../lib/work';
import { inr, pct, timeFmt, dateLabel, untilLabel, STATUS_LABEL } from '../../lib/format';
import { Badge, Button, Empty, PageLoader, Segmented, Stat } from '../../components/ui';
import { CategoryIcon } from '../../lib/categories';
import type { BookingStatus, Job } from '../../lib/types';

interface Stats {
  activeShifts: number;
  openSlots: number;
  pendingApplicants: number;
  confirmedUpcoming: number;
  hired: number;
  spentThisMonth: number;
  atRisk: number;
  live: { id: string; status: BookingStatus; eta?: number; travelMode?: string; jobId: string; jobTitle: string; startAt: number; worker: { id: string; name: string } }[];
}

// Below this a business can hardly pay for one more worker
const LOW_WALLET = 500;

export default function Dashboard() {
  const user = useAuth((s) => s.user)!;
  const nav = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const [jobs, setJobs] = useState<{ upcoming: Job[]; past: Job[] } | null>(null);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => {
    api.get<Stats>('/employer/stats').then(setStats).catch(() => {});
    api.get<{ upcoming: Job[]; past: Job[] }>('/employer/jobs').then(setJobs).catch(() => {});
  };
  useEffect(() => {
    load();
  }, []);
  useSocketEvent('booking:update', load);
  useSocketEvent('job:update', load);

  const scenario = async (type: 'cancellation' | 'tracking') => {
    setBusy(type);
    try {
      const r = await api.post<{ jobId: string }>('/demo/scenario', { type });
      toast({
        title: type === 'cancellation' ? 'Shift created with 3 confirmed workers' : 'Two workers are on their way',
        body: type === 'cancellation' ? 'Watch: one of them cancels in a few seconds and the replacement search starts on its own.' : 'Open the live map to watch them travel.',
        tone: 'neel',
      });
      nav(`/e/jobs/${r.jobId}${type === 'tracking' ? '?tab=map' : ''}`);
    } catch (e) {
      if (!askForMoney(e, { label: 'Start the demo', run: () => scenario(type) })) toast({ title: 'Demo failed', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  if (!stats || !jobs) return <PageLoader />;
  const list = tab === 'upcoming' ? jobs.upcoming : jobs.past;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold md:text-4xl">{user.business?.name || user.name}</h1>
          <p className="mt-1 text-slate-600">
            {user.planInfo?.name} plan, {pct(user.planInfo?.feePct ?? 0)} service fee. Wallet {inr(Math.max(0, user.wallet.balance))}, {inr(user.wallet.escrow)} held for upcoming shifts.
          </p>
        </div>
        <Link to="/e/post" className="inline-flex h-12 items-center gap-2 rounded-xl bg-haldi-400 px-5 font-bold text-ink hover:bg-haldi-300">
          <Plus className="h-5 w-5" />
          Post a shift
        </Link>
      </div>

      <div className="tiles grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Open spots to fill" value={stats.openSlots} hint={`across ${stats.activeShifts} active shifts`} />
        <Stat label="Applicants waiting" value={stats.pendingApplicants} hint="Review and confirm" />
        <Stat label="Workers confirmed" value={stats.confirmedUpcoming} hint={`${stats.hired} shifts completed so far`} />
        <Stat label="Spent this month" value={inr(stats.spentThisMonth)} hint="Wages and fees" />
      </div>

      {user.wallet.balance < LOW_WALLET && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-haldi-50 p-4">
          <Wallet className="h-5 w-5 shrink-0 text-haldi-600" aria-hidden />
          <p className="min-w-0 flex-1 basis-56 text-sm">
            <span className="font-bold">{user.wallet.balance > 0 ? `Your wallet has ${inr(user.wallet.balance)} left.` : 'Your wallet is empty.'}</span> Please add money for your next shift, so workers can book it.
          </p>
          <Button size="sm" onClick={() => addMoney()}>
            Add money
          </Button>
        </div>
      )}

      {stats.atRisk > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-sindoor-100 bg-sindoor-50 p-4 text-sindoor-600">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm">
            <span className="font-bold">{stats.atRisk} worker{stats.atRisk > 1 ? 's are' : ' is'} at risk of arriving late.</span> Open the shift to message them, or start an urgent replacement search.
          </p>
        </div>
      )}

      {stats.live.length > 0 && (
        <section className="sheet rounded-3xl border border-line bg-white p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-mehendi-500" />
            Live now
          </h2>
          <ul className="mt-3 divide-y divide-line">
            {stats.live.map((l) => (
              <li key={l.id}>
                <Link to={`/e/jobs/${l.jobId}?tab=map`} className="flex items-center gap-3 py-3 hover:text-neel-600">
                  <span className={clsx('grid h-9 w-9 place-items-center rounded-full', l.status === 'on_the_way' ? 'bg-neel-50 text-neel-600' : 'bg-mehendi-50 text-mehendi-600')}>
                    {l.status === 'on_the_way' ? <Navigation className="h-4 w-4" /> : <MapPin className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{l.worker.name}</div>
                    <div className="truncate text-sm text-slate-600">{l.jobTitle}</div>
                  </div>
                  <span className="text-sm font-semibold">{l.status === 'on_the_way' && l.eta != null ? `${l.eta} min away${l.travelMode && TRAVEL_BY[l.travelMode] ? ` ${TRAVEL_BY[l.travelMode]}` : ''}` : STATUS_LABEL[l.status]}</span>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Your shifts</h2>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'upcoming', label: `Upcoming (${jobs.upcoming.length})` },
              { value: 'past', label: 'Past' },
            ]}
          />
        </div>
        {list.length === 0 ? (
          <Empty
            icon={<Users className="h-8 w-8" />}
            title={tab === 'upcoming' ? 'No upcoming shifts' : 'No past shifts yet'}
            body="Three answers and your shift is live. Matching workers nearby are told straight away."
            action={
              <Link to="/e/post" className="inline-flex h-10 items-center rounded-xl bg-neel-600 px-4 font-semibold text-white">
                Post a shift
              </Link>
            }
          />
        ) : (
          <ul className="space-y-3">
            {list.map((j) => {
              const filled = Math.min(j.slots, j.confirmed);
              return (
                <li key={j.id} className={clsx(tab === 'past' && 'flex flex-col gap-2 md:flex-row md:items-center')}>
                  <Link to={`/e/jobs/${j.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-4 rounded-2xl border border-line bg-white p-4 transition hover:border-neel-300 sm:flex-nowrap">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-neel-50 text-neel-600">
                      <CategoryIcon id={j.category} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-bold">{j.title}</span>
                        {j.dispatchId && j.status === 'open' && <Badge tone="red">Finding replacement</Badge>}
                        {j.urgent && j.status === 'open' && !j.dispatchId && <Badge tone="red">Urgent</Badge>}
                        {j.status === 'cancelled' && <Badge>Cancelled</Badge>}
                        {j.status === 'completed' && <Badge tone="green">Completed</Badge>}
                      </div>
                      <div className="text-sm text-slate-600">
                        <span className="font-semibold text-ink">
                          {dateLabel(j.startAt)}, {timeFmt(j.startAt)}
                        </span>
                        {tab === 'upcoming' && <span className="text-neel-600"> ({untilLabel(j.startAt)})</span>}
                        <span className="block">
                          {inr(j.pay)} each. {whoText(j.split)}.
                        </span>
                      </div>
                    </div>
                    <div className="w-full sm:w-44">
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="text-slate-500">
                          {filled} of {j.slots} confirmed
                        </span>
                        {j.applied > 0 && <span className="font-semibold text-haldi-600">{j.applied} applied</span>}
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className={clsx('h-full rounded-full', filled >= j.slots ? 'bg-mehendi-500' : 'bg-neel-500')} style={{ width: `${(filled / j.slots) * 100}%` }} />
                      </div>
                    </div>
                    {tab === 'upcoming' && (
                      <div className="flex items-baseline gap-2 text-center sm:block">
                        <div className="text-xs text-slate-500">Check-in code</div>
                        <div className="num font-display text-lg font-bold tracking-widest">{j.checkinCode}</div>
                      </div>
                    )}
                    <ChevronRight className="hidden h-5 w-5 shrink-0 text-slate-400 sm:block" />
                  </Link>
                  {tab === 'past' && (
                    <Link to={`/e/post?from=${j.id}`} className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-haldi-400 px-4 font-semibold text-ink hover:bg-haldi-300">
                      <Repeat className="h-4 w-4" />
                      Post again
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <details className="rounded-2xl border border-dashed border-neel-200 bg-white p-4">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-bold text-neel-700">
          <FlaskConical className="h-5 w-5" />
          Demo controls: see the safety net in action
        </summary>
        <p className="mt-2 text-sm text-slate-600">The workers here are simulated. These create a real shift on your account so you can watch each system work.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Button variant="danger" onClick={() => scenario('cancellation')} loading={busy === 'cancellation'}>
            <UserX className="h-4 w-4" />
            A worker cancels last minute
          </Button>
          <Button onClick={() => scenario('tracking')} loading={busy === 'tracking'}>
            <Navigation className="h-4 w-4" />
            Track workers on their way
          </Button>
        </div>
      </details>
    </div>
  );
}
