import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { AlertOctagon, ChevronRight, FlaskConical, List, LocateFixed, Map as MapIcon, Navigation, RefreshCw, Search, Zap, SlidersHorizontal } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { useGeolocation, useNow } from '../../lib/geo';
import { inr, timeFmt, dateLabel, untilLabel, STATUS_LABEL } from '../../lib/format';
import { bookLabel, useBook } from '../../lib/book';
import { taskLine } from '../../lib/work';
import { Badge, Button, Empty, Segmented, Toggle, Spinner } from '../../components/ui';
import { JobTicket } from '../../components/JobTicket';
import { BaseMap, JobPin, PersonPin, FitBounds } from '../../components/MapView';
import { CATEGORY_ICON } from '../../lib/categories';
import type { Booking, Job, LatLng, Me } from '../../lib/types';

interface Feed {
  jobs: Job[];
  total: number;
  origin: LatLng;
  radius: number;
  city: string;
  outsideCount: number;
  nearestOutsideKm: number | null;
}

export default function WorkerHome() {
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const setUser = useAuth((s) => s.setUser);
  const nav = useNavigate();
  const geo = useGeolocation();
  const [origin, setOrigin] = useState<LatLng | null>(user.location || user.home || null);
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('best');
  const [radius, setRadius] = useState(user.profile?.radiusKm && user.profile.radiusKm > 10 ? user.profile.radiusKm : 15);
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(false); // phones only: search, sort and distance stay folded
  const [view, setView] = useState<'list' | 'map'>('list');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [hover, setHover] = useState<string | null>(null);
  const [next, setNext] = useState<Booking | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  useNow(30000);
  const { book, busy: booking } = useBook((jobId, b) =>
    setFeed((f) => f && { ...f, jobs: f.jobs.map((j) => (j.id === jobId ? { ...j, applied: j.applied + 1, myBooking: { id: b.id, status: b.status, bonus: 0 } } : j)) }),
  );

  const load = useCallback(async () => {
    setLoading(true);
    const p = new URLSearchParams({ radius: String(radius), sort, category });
    if (origin) {
      p.set('lat', String(origin.lat));
      p.set('lng', String(origin.lng));
    }
    if (q.trim()) p.set('q', q.trim());
    try {
      setFeed(await api.get<Feed>(`/jobs?${p}`));
    } catch (e) {
      toast({ title: 'Could not load shifts', body: errMsg(e), tone: 'red' });
    } finally {
      setLoading(false);
    }
    // the Book buttons switch on once the ID check passes, so load again then
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin, radius, sort, category, q, user.verified]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  useEffect(() => {
    api
      .get<{ bookings: Booking[] }>('/bookings/mine')
      .then((r) => setNext(r.bookings.find((b) => ['confirmed', 'on_the_way', 'arrived', 'checked_in'].includes(b.status)) || null))
      .catch(() => {});
  }, []);

  const locate = async () => {
    const p = await geo.request();
    if (p) {
      setOrigin(p);
      api.post('/me/location', p).catch(() => {});
      toast({ title: 'Showing shifts near your current location', tone: 'green' });
    }
  };

  const goOnline = async (online: boolean) => {
    setOnlineBusy(true);
    try {
      const { user: u } = await api.post<{ user: Me }>('/me/online', { online, lat: origin?.lat, lng: origin?.lng });
      setUser(u);
      toast({ title: online ? 'You are online' : 'You are offline', body: online ? 'Urgent shifts near you will pop up with a countdown.' : undefined, tone: online ? 'green' : 'neutral' });
    } catch (e) {
      toast({ title: 'Could not change status', body: errMsg(e), tone: 'red' });
    } finally {
      setOnlineBusy(false);
    }
  };

  const scenario = async (type: 'urgent-offer' | 'shift-soon') => {
    setBusy(type);
    try {
      const r = await api.post<{ bookingId?: string }>('/demo/scenario', { type, lat: origin?.lat, lng: origin?.lng });
      if (type === 'urgent-offer') {
        if (!user.online) useAuth.getState().patchUser({ online: true });
        toast({ title: 'You are online', body: 'An urgent shift offer will pop up in a moment.', tone: 'neel' });
      } else if (r.bookingId) nav(`/w/shifts/${r.bookingId}`);
    } catch (e) {
      toast({ title: 'Demo failed', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const seedNearby = async () => {
    setBusy('seed');
    try {
      const r = await api.post<{ created: number; city: string }>('/demo/nearby-jobs', origin || {});
      toast({ title: `${r.created} sample shifts added near you`, tone: 'green' });
      load();
    } catch (e) {
      toast({ title: 'Could not add shifts', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  // what can be booked now comes first; shifts already held or clashing go last
  const jobs = useMemo(() => {
    const all = feed?.jobs || [];
    const free = (j: Job) => !j.myBooking && !j.clash;
    return [...all.filter(free), ...all.filter((j) => !free(j))];
  }, [feed]);
  const center = origin || feed?.origin || { lat: 28.61, lng: 77.2 };
  const picked = meta.categories.find((c) => c.id === category);
  const suspended = user.trust?.suspended;
  const firstName = user.name.split(' ')[0];
  const mapPoints = useMemo(() => [center, ...jobs.slice(0, 40).map((j) => j.location)], [center, jobs]);

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold md:text-4xl">Namaste, {firstName}</h1>
          <button onClick={locate} className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-neel-600">
            <LocateFixed className="h-4 w-4" />
            {geo.loading ? 'Finding you…' : `Shifts near ${feed?.city || user.city}`}
            <span className="text-neel-600">Use my location</span>
          </button>
          {geo.error && <p className="mt-1 text-sm text-sindoor-600">{geo.error}</p>}
        </div>
        <div className="hidden gap-2 md:flex">
          <Badge tone="neel" className="!px-3 !py-1 text-sm">
            {user.rating.count ? `${user.rating.avg.toFixed(1)}★` : 'New'}, {user.reliability}% reliable
          </Badge>
          <Badge tone="amber" className="!px-3 !py-1 text-sm">
            {user.tier} tier
          </Badge>
        </div>
      </div>

      {suspended && (
        <div className="flex items-start gap-3 rounded-2xl border border-sindoor-100 bg-sindoor-50 p-4 text-sindoor-600">
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="font-bold">Your account is paused until {new Date(user.trust!.suspendedUntil!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
            <p className="text-sm">You reached {user.trust?.strikeLimit} strikes for no-shows or last-minute cancellations. You can browse, but not apply or go online.</p>
          </div>
        </div>
      )}

      <div className={clsx('flex items-center justify-between gap-4 rounded-2xl px-4 py-2.5 md:hidden', user.online ? 'bg-mehendi-500 text-white' : 'bg-white')}>
        <div>
          <div className="flex items-center gap-2 font-display font-bold">
            {user.online && <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" />}
            {user.online ? 'Available now' : 'You are offline'}
          </div>
          <p className={clsx('text-sm', user.online ? 'text-mehendi-50' : 'text-slate-600')}>{user.online ? 'Urgent shifts nearby will pop up here.' : 'Go online for urgent shifts.'}</p>
        </div>
        <Toggle checked={user.online} onChange={goOnline} disabled={onlineBusy || suspended} label="Available for urgent shifts" />
      </div>

      {!user.verified && !suspended && (
        <p className="flex items-center gap-2 rounded-2xl bg-haldi-50 px-4 py-3 text-sm font-semibold text-haldi-600" role="status">
          <Spinner className="h-4 w-4" />
          Checking your ID. The Book buttons turn on by themselves in a moment.
        </p>
      )}

      {next && next.job && (
        <Link to={`/w/shifts/${next.id}`} className="flex items-center gap-3 rounded-2xl bg-neel-600 px-4 py-3 text-white transition hover:bg-neel-700 md:gap-4 md:p-5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10">
            <Navigation className="h-6 w-6 text-haldi-300" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm text-neel-100">
              Your next shift, {STATUS_LABEL[next.status].toLowerCase()}, {untilLabel(next.job.startAt)}
            </div>
            <div className="truncate font-display font-bold md:text-lg">{next.job.title}</div>
            <div className="hidden truncate text-sm text-neel-100 sm:block">
              {next.job.employer?.name}, {dateLabel(next.job.startAt)}, {timeFmt(next.job.startAt)}
            </div>
            <div className="text-sm text-neel-100 sm:hidden">
              {dateLabel(next.job.startAt)}, {timeFmt(next.job.startAt)}
            </div>
          </div>
          <div className="hidden text-right sm:block">
            <div className="num font-display text-2xl font-extrabold">{inr(next.job.pay + (next.bonus || 0))}</div>
            <div className="text-xs text-neel-100">{next.status === 'confirmed' ? 'Tap when you leave' : 'Open live view'}</div>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0" />
        </Link>
      )}

      <div className="space-y-3">
        <div className={clsx('flex flex-wrap items-center gap-2', !filters && 'max-sm:hidden')}>
          <div className="relative min-w-0 flex-1 sm:min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className="field pl-9" placeholder="Search work, like serving or packing" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search shifts" />
          </div>
          <div className="order-last flex w-full gap-2 sm:order-none sm:w-auto">
            <select className="field min-w-0 flex-1 sm:w-auto sm:flex-none" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
              <option value="best">Best match</option>
              <option value="nearest">Nearest first</option>
              <option value="pay">Highest pay</option>
              <option value="soonest">Soonest first</option>
            </select>
            <select className="field min-w-0 flex-1 sm:w-auto sm:flex-none" value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Distance">
              {[3, 5, 10, 15, 25, 50].map((r) => (
                <option key={r} value={r}>
                  Within {r} km
                </option>
              ))}
            </select>
            <button onClick={load} className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-xl border border-line bg-white text-slate-600 hover:text-ink" aria-label="Refresh">
              <RefreshCw className={clsx('h-4 w-4', loading && 'animate-spin')} />
            </button>
          </div>
        </div>
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
          <button onClick={() => setFilters(!filters)} className="chip shrink-0 sm:hidden" aria-expanded={filters}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            Filter
          </button>
          <button onClick={() => setCategory('all')} className={clsx('chip shrink-0', category === 'all' && 'chip-on')}>
            All shifts
          </button>
          {meta.categories.map((c) => {
            const Icon = CATEGORY_ICON[c.id];
            return (
              <button key={c.id} onClick={() => setCategory(c.id)} className={clsx('chip shrink-0', category === c.id && 'chip-on')}>
                {Icon && <Icon className="h-4 w-4" aria-hidden />}
                {c.short}
              </button>
            );
          })}
        </div>
        {picked && (
          <p className="text-sm text-slate-600">
            <span className="font-semibold text-ink">{picked.short} work is usually:</span> {taskLine(picked.tasks).toLowerCase().replace('excel', 'Excel')}. Each shift below says exactly what you will do.
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
        <span className="inline-flex items-center gap-2">
          {loading ? 'Looking for shifts…' : `${feed?.total ?? 0} shifts within ${radius} km`}
          {loading && <Spinner className="h-4 w-4" />}
        </span>
        <Segmented
          className="lg:hidden"
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: <List className="h-4 w-4" aria-label="List" /> },
            { value: 'map', label: <MapIcon className="h-4 w-4" aria-label="Map" /> },
          ]}
        />
      </div>

      <div className="!mt-3 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_460px]">
        <div className={clsx('space-y-4', view === 'map' && 'hidden lg:block')}>
          {!loading && jobs.length === 0 && (
            <Empty
              icon={<Search className="h-8 w-8" />}
              title={`No shifts within ${radius} km`}
              body={feed?.nearestOutsideKm ? `The nearest open shift is ${feed.nearestOutsideKm} km away. Widen your search, or add sample shifts around you to try the app.` : 'Try a different kind of work, or add sample shifts around you to try the app.'}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {radius < 50 && (
                    <Button variant="outline" onClick={() => setRadius(50)}>
                      Search 50 km
                    </Button>
                  )}
                  <Button onClick={seedNearby} loading={busy === 'seed'}>
                    Add sample shifts near me
                  </Button>
                </div>
              }
            />
          )}
          {jobs.map((j) => (
            <JobTicket
              key={j.id}
              job={j}
              to={`/w/jobs/${j.id}`}
              active={hover === j.id}
              onHover={setHover}
              action={
                j.myBooking || j.locked || j.clash || j.needsGender ? undefined : (
                  <Button variant={j.bookable ? 'primary' : 'outline'} className="w-full !px-2 !text-sm" onClick={() => book(j)} loading={booking === j.id} disabled={suspended || !!booking} aria-label={`${bookLabel(j)}: ${j.title}, ${inr(j.pay)}`}>
                    {bookLabel(j)}
                  </Button>
                )
              }
            />
          ))}
        </div>

        <div className={clsx(view === 'list' && 'hidden lg:block')}>
          <div className="sticky top-6 h-[70vh] overflow-hidden sheet-flush rounded-2xl border border-line bg-white lg:h-[calc(100vh-7rem)]">
            <BaseMap center={center} zoom={12} scrollWheel>
              {origin && <PersonPin position={origin} name={user.name} me live={user.online} />}
              {jobs.map((j) => (
                <JobPin key={j.id} position={j.location} pay={j.pay} urgent={j.urgent} active={hover === j.id} label={j.title} onClick={() => nav(`/w/jobs/${j.id}`)} />
              ))}
              <FitBounds points={mapPoints} deps={`${jobs.length}-${center.lat.toFixed(3)}`} maxZoom={14} />
            </BaseMap>
          </div>
        </div>
      </div>

      <details className="rounded-2xl border border-dashed border-neel-200 bg-white p-4 open:pb-5">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-bold text-neel-700">
          <FlaskConical className="h-5 w-5" />
          Demo controls: try the live flows
        </summary>
        <p className="mt-2 text-sm text-slate-600">The other people in this prototype are simulated. These buttons create real shifts near you so you can see each part working.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <Button variant="danger" onClick={() => scenario('urgent-offer')} loading={busy === 'urgent-offer'} disabled={suspended}>
            <Zap className="h-4 w-4" />
            Send me an urgent offer
          </Button>
          <Button onClick={() => scenario('shift-soon')} loading={busy === 'shift-soon'} disabled={suspended}>
            Book me a shift in 45 min
          </Button>
          <Button variant="outline" onClick={seedNearby} loading={busy === 'seed'}>
            Add sample shifts near me
          </Button>
        </div>
      </details>
    </div>
  );
}
