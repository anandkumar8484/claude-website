import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Activity, RotateCcw } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useAuth } from '../store/auth';
import { toast } from '../store/ui';
import { useSocketEvent } from '../lib/socket';
import { inr, relTime } from '../lib/format';
import { Button, Modal, PageLoader, Segmented, Stat, TierBadge } from '../components/ui';
import { BaseMap, Dot, JobPin, PersonPin, FitBounds } from '../components/MapView';
import type { DispatchState, TierId } from '../lib/types';

interface Overview {
  kpis: {
    workers: number;
    online: number;
    employers: number;
    openJobs: number;
    liveShifts: number;
    fillRate: number;
    noShowRate: number;
    avgRating: number;
    gmv: number;
    revenue: number;
    suspended: number;
  };
  revenue: { type: string; label: string; amount: number }[];
  tiers: Record<TierId, number>;
  plans: { plan: string; count: number }[];
  cities: { city: string; workers: number; online: number; openJobs: number }[];
  workers: { id: string; name: string; lat: number; lng: number; tier: TierId }[];
  jobs: { id: string; title: string; lat: number; lng: number; urgent: boolean; pay: number; city: string }[];
  live: { id: string; bookingId: string; name: string; lat: number; lng: number; eta?: number }[];
  dispatches: DispatchState[];
  events: { id: string; type: string; text: string; at: number }[];
}

const EVENT_TONE: Record<string, string> = {
  worker_cancelled: 'bg-sindoor-500',
  job_cancelled: 'bg-sindoor-500',
  no_show: 'bg-sindoor-500',
  dispatch_failed: 'bg-sindoor-500',
  penalty: 'bg-sindoor-500',
  dispatch_started: 'bg-haldi-400',
  dispatch_standby: 'bg-haldi-400',
  dispatch_matched: 'bg-mehendi-500',
  completed: 'bg-mehendi-500',
  checked_in: 'bg-mehendi-500',
  reward: 'bg-mehendi-500',
  confirmed: 'bg-neel-500',
  applied: 'bg-neel-300',
  job_posted: 'bg-neel-300',
  payout: 'bg-neel-300',
  tier_up: 'bg-haldi-400',
  subscription: 'bg-neel-500',
};

export default function Admin() {
  const logout = useAuth((s) => s.logout);
  const meta = useAuth((s) => s.meta)!;
  const [data, setData] = useState<Overview | null>(null);
  const [city, setCity] = useState('Delhi');
  const [layer, setLayer] = useState<'workers' | 'jobs'>('jobs');
  const [livePos, setLivePos] = useState<Record<string, { name: string; lat: number; lng: number; live: boolean }>>({});
  const [resetOpen, setResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => api.get<Overview>('/admin/overview').then(setData).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, []);

  useSocketEvent<Overview['events'][number]>('admin:event', (e) => setData((d) => (d ? { ...d, events: [e, ...d.events].slice(0, 80) } : d)));
  useSocketEvent<{ id: string; name: string; lat: number; lng: number; live: boolean }>('admin:location', (p) => {
    if (p.live) setLivePos((m) => ({ ...m, [p.id]: p }));
  });
  useSocketEvent<DispatchState>('dispatch:update', (d) =>
    setData((x) => {
      if (!x) return x;
      const rest = x.dispatches.filter((y) => y.id !== d.id);
      return { ...x, dispatches: d.status === 'searching' ? [d, ...rest] : rest };
    }),
  );

  const center = meta.cities.find((c) => c.name === city) || meta.cities[0];
  const inCity = useMemo(() => {
    if (!data) return { jobs: [], workers: [] };
    const near = (p: { lat: number; lng: number }) => Math.abs(p.lat - center.lat) < 0.5 && Math.abs(p.lng - center.lng) < 0.5;
    return { jobs: data.jobs.filter(near), workers: data.workers.filter(near) };
  }, [data, center]);

  if (!data) return <PageLoader />;
  const k = data.kpis;
  const liveList = [...data.live.map((l) => ({ ...l, live: true })), ...Object.values(livePos).filter((p) => !data.live.some((l) => l.id === (p as { id?: string }).id))];

  const reset = async () => {
    setBusy(true);
    try {
      await api.post('/admin/reset');
      toast({ title: 'Demo data recreated', body: 'Sign in again to continue.', tone: 'green' });
      await logout();
      window.location.href = '/login';
    } catch (e) {
      toast({ title: 'Reset failed', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold">Control room</h1>
          <p className="mt-1 text-slate-600">The whole marketplace, live. Refreshes every 20 seconds and on every event.</p>
        </div>
        <Button variant="outline" onClick={() => setResetOpen(true)}>
          <RotateCcw className="h-4 w-4" />
          Reset demo data
        </Button>
      </div>

      <div className="tiles grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Workers" value={k.workers.toLocaleString('en-IN')} hint={`${k.online} online now`} />
        <Stat label="Businesses" value={k.employers.toLocaleString('en-IN')} />
        <Stat label="Open shifts" value={k.openJobs} hint={`${k.liveShifts} in progress`} />
        <Stat label="Fill rate" value={`${k.fillRate}%`} tone={k.fillRate >= 70 ? 'green' : undefined} hint="Confirmed of all open spots" />
        <Stat label="No-show rate" value={`${k.noShowRate}%`} tone={k.noShowRate > 5 ? 'red' : 'green'} hint={`${k.suspended} workers paused`} />
        <Stat label="Avg worker rating" value={`${k.avgRating}★`} />
      </div>

      <div className="sheet-stack grid grid-cols-1 gap-6 max-md:gap-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="overflow-hidden sheet-flush rounded-3xl border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <select className="field w-auto" value={city} onChange={(e) => setCity(e.target.value)} aria-label="City">
              {meta.cities.map((c) => (
                <option key={c.name}>{c.name}</option>
              ))}
            </select>
            <Segmented
              value={layer}
              onChange={setLayer}
              options={[
                { value: 'jobs', label: `Open shifts (${inCity.jobs.length})` },
                { value: 'workers', label: `Online workers (${inCity.workers.length})` },
              ]}
            />
          </div>
          <div className="h-[460px]">
            <BaseMap center={center} zoom={11} scrollWheel>
              {layer === 'jobs' && inCity.jobs.map((j) => <JobPin key={j.id} position={j} pay={j.pay} urgent={j.urgent} label={j.title} />)}
              {layer === 'workers' && inCity.workers.map((w) => <Dot key={w.id} position={w} color={w.tier === 'Platinum' || w.tier === 'Gold' ? '#F2B705' : '#2E2A7A'} title={`${w.name}, ${w.tier}`} />)}
              {liveList.map((l) => (
                <PersonPin key={l.name + l.lat} position={l} name={l.name} live />
              ))}
              <FitBounds points={[center]} deps={city} maxZoom={11} />
            </BaseMap>
          </div>
        </section>

        <section className="flex max-h-[540px] flex-col sheet-flush rounded-3xl border border-line bg-white">
          <h2 className="flex items-center gap-2 p-4 pb-2 text-lg font-bold">
            <Activity className="h-5 w-5 text-neel-500" />
            Live events
          </h2>
          <ol className="flex-1 space-y-2.5 overflow-y-auto px-4 pb-4" aria-live="polite">
            {data.events.map((e) => (
              <li key={e.id} className={clsx('flex gap-2.5 rounded-lg text-sm', Date.now() - e.at < 5000 && 'animate-pop')}>
                <span className={clsx('mt-1.5 h-2 w-2 shrink-0 rounded-full', EVENT_TONE[e.type] || 'bg-slate-300')} />
                <span className="flex-1">{e.text}</span>
                <span className="shrink-0 text-xs text-slate-400">{relTime(e.at)}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {data.dispatches.length > 0 && (
        <section className="sheet rounded-3xl border border-sindoor-200 bg-white p-5">
          <h2 className="text-lg font-bold">Urgent searches running</h2>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {data.dispatches.map((d) => (
              <li key={d.id} className="rounded-2xl bg-sindoor-50 p-3 text-sm">
                <div className="font-semibold">{d.log[0]?.text || d.reason}</div>
                <div className="text-slate-600">
                  Round {d.ring + 1}, {d.radiusKm} km, {inr(d.bonus)} bonus, {d.notified} notified, {d.matched.length}/{d.needed} found
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="sheet-stack grid gap-6 max-md:gap-0 lg:grid-cols-3">
        <section className="sheet rounded-3xl border border-line bg-white p-5">
          <h2 className="text-lg font-bold">Platform revenue</h2>
          <p className="text-sm text-slate-600">From {inr(k.gmv)} in wages paid to workers</p>
          <dl className="mt-4 space-y-2 text-sm">
            {data.revenue.map((r) => (
              <div key={r.type} className="flex justify-between gap-3">
                <dt className="text-slate-600">{r.label}</dt>
                <dd className={clsx('num font-semibold', r.amount < 0 && 'text-sindoor-600')}>{inr(r.amount)}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-line pt-2 text-base font-bold">
              <dt>Net</dt>
              <dd className="num">{inr(k.revenue)}</dd>
            </div>
          </dl>
        </section>
        <section className="sheet rounded-3xl border border-line bg-white p-5">
          <h2 className="text-lg font-bold">Worker tiers</h2>
          <ul className="mt-4 space-y-3">
            {(Object.keys(data.tiers) as TierId[]).map((t) => {
              const n = data.tiers[t];
              return (
                <li key={t}>
                  <div className="mb-1 flex justify-between text-sm">
                    <TierBadge tier={t} />
                    <span className="num font-semibold">{n}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-neel-500" style={{ width: `${(n / Math.max(1, k.workers)) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
          <h3 className="mt-6 font-bold">Employer plans</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {data.plans.map((p) => (
              <li key={p.plan} className="flex justify-between">
                <span className="text-slate-600">{p.plan}</span>
                <span className="num font-semibold">{p.count}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="sheet rounded-3xl border border-line bg-white p-5">
          <h2 className="text-lg font-bold">Cities</h2>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="pb-2 font-semibold">City</th>
                <th className="pb-2 text-right font-semibold">Open shifts</th>
                <th className="pb-2 text-right font-semibold">Online</th>
              </tr>
            </thead>
            <tbody>
              {data.cities.map((c) => (
                <tr key={c.city} className="cursor-pointer border-t border-line hover:bg-mist" onClick={() => setCity(c.city)}>
                  <td className="py-1.5">{c.city}</td>
                  <td className="num py-1.5 text-right">{c.openJobs}</td>
                  <td className="num py-1.5 text-right">
                    {c.online}/{c.workers}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset all demo data?">
        <p className="text-sm text-slate-600">This deletes every shift, chat and account created while testing and recreates the starting demo data. Everyone is signed out.</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setResetOpen(false)}>
            Keep data
          </Button>
          <Button variant="danger" onClick={reset} loading={busy}>
            Reset
          </Button>
        </div>
      </Modal>
    </div>
  );
}
