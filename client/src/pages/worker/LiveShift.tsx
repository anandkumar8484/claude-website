import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, Check, ChevronLeft, Clock, MapPin, MessageCircle, Navigation, Phone, Play, Siren, Star, Undo2, Wallet } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { emit, useSocketEvent, useWatchJob } from '../../lib/socket';
import { fetchRoute, haversineKm, randomNear, resample, roadKm, useNow, fmtKm, CITY_SPEED, travelOptions, recommendTravel, useTravelChoice, TRAVEL_SPEED, TRAVEL_BY } from '../../lib/geo';
import { inr, timeFmt, dayLabel, clock, untilLabel, STATUS_LABEL } from '../../lib/format';
import { startCall } from '../../lib/call';
import { Badge, Button, Modal, PageLoader } from '../../components/ui';
import { BaseMap, VenuePin, PersonPin, RouteLine, FitBounds } from '../../components/MapView';
import { QuickRate } from '../../components/QuickRate';
import { SosHelp } from '../../components/SosHelp';
import { TravelPlanner } from '../../components/TravelPlanner';
import type { Booking, LatLng, LivePos, RouteInfo } from '../../lib/types';

// Three things the worker does. The number is the step they are on now.
const STEPS = ['Book', 'Reach and enter code', 'Get paid'];
const LEAVE_WINDOW_HOURS = 6;
const STEP_OF: Record<string, number> = { confirmed: 1, on_the_way: 1, arrived: 1, checked_in: 2, completed: 3 };
const REASONS = [
  ['emergency', 'Medical or family emergency'],
  ['transport', 'Transport problem'],
  ['clash', 'Exam or college clash'],
  ['personal', 'Personal reason'],
  ['other', 'Other reason'],
];

interface Preview {
  rule: string;
  label: string;
  fine: number;
  reliability: number;
  strike: boolean;
  waived?: boolean;
  strikesAfter?: number;
  willSuspend?: boolean;
  hoursBefore?: number;
}

export default function LiveShift() {
  const { id } = useParams();
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const now = useNow(1000);
  const [b, setB] = useState<Booking | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [myPos, setMyPos] = useState<LatLng | null>(user.location || user.home || null);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [mode, setMode] = useState<'off' | 'gps' | 'sim'>('off');
  const [eta, setEta] = useState<number | null>(null);
  const [employerPos, setEmployerPos] = useState<LatLng | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [reason, setReason] = useState('personal');
  const [preview, setPreview] = useState<Preview | null>(null);
  const watchId = useRef<number | null>(null);
  const simTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastEmit = useRef(0);
  const arriving = useRef(false);
  const [travel, setTravel] = useTravelChoice(b?.jobId, b);

  const load = async () => {
    try {
      const r = await api.get<{ booking: Booking }>(`/bookings/${id}`);
      setB(r.booking);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  useEffect(() => {
    load();
    return stopTracking;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useWatchJob(b?.jobId);
  useSocketEvent<Booking>('booking:update', (nb) => {
    if (nb.id === id) setB(nb);
  });
  useSocketEvent<LivePos>('location', (p) => {
    if (p.role === 'employer' && p.jobId === b?.jobId) setEmployerPos({ lat: p.lat, lng: p.lng });
  });
  useSocketEvent<{ role: string; jobId: string }>('location:stop', (p) => {
    if (p.role === 'employer' && p.jobId === b?.jobId) setEmployerPos(null);
  });

  const venue = b?.job?.location;

  // stop tracking once the journey is over
  useEffect(() => {
    if (b && !['on_the_way'].includes(b.status) && mode !== 'off') stopTracking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b?.status]);

  useEffect(() => {
    if (venue && myPos && !route && b && ['confirmed', 'on_the_way'].includes(b.status)) fetchRoute(myPos, venue).then(setRoute);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.lat, b?.status]);

  if (err) return <p className="rounded-2xl bg-white p-6">{err}</p>;
  if (!b || !b.job || !venue) return <PageLoader />;
  const job = b.job;
  // the worker's own travel pick, or the suggested one if they have not chosen
  const travelFrom = (p: LatLng) => {
    const opts = travelOptions(haversineKm(p, venue));
    return opts.find((o) => o.id === travel) || recommendTravel(opts, Math.round((job.startAt - Date.now()) / 60000));
  };
  const modeSpeed = TRAVEL_SPEED[b.travelMode || travel || ''] || CITY_SPEED;

  function stopTracking() {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    if (simTimer.current) clearInterval(simTimer.current);
    simTimer.current = null;
    setMode('off');
  }

  const sendPos = (p: LatLng, etaMin?: number, force = false) => {
    setMyPos(p);
    const e = etaMin ?? Math.max(0, Math.round((roadKm(p, venue) / modeSpeed) * 60));
    setEta(e);
    if (force || Date.now() - lastEmit.current > 900) {
      lastEmit.current = Date.now();
      emit('location:update', { bookingId: b.id, lat: p.lat, lng: p.lng, eta: e });
    }
  };

  const startGps = () => {
    if (!('geolocation' in navigator)) {
      toast({ title: 'GPS is not available', body: 'You can still check in with the code when you reach.', tone: 'red' });
      return;
    }
    stopTracking();
    setMode('gps');
    let first = true;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        sendPos(p);
        if (first) toast({ title: 'Live location is on', body: `${b.employer?.name} can see you on the map.`, tone: 'green' });
        first = false;
        // reaching the venue marks arrival by itself, so there is nothing to tap
        if (!arriving.current && haversineKm(p, venue) * 1000 <= meta.rules.geofenceMeters) {
          arriving.current = true;
          // success stops the tracking; after a miss, wait a little before trying again
          arrive(p).finally(() => setTimeout(() => (arriving.current = false), 15000));
        }
      },
      () => {
        toast({ title: 'Location is off', body: 'Allow location so the business can see you coming. You can still check in with the code when you reach.', tone: 'red' });
        setMode('off');
      },
      { enableHighAccuracy: true, maximumAge: 3000 },
    );
  };

  const startJourney = async (simulate = false) => {
    setBusy('start');
    try {
      let start = myPos;
      if (simulate) {
        if (!start || haversineKm(start, venue) < 1.2 || haversineKm(start, venue) > 20) start = randomNear(venue, 2.5, 4.5);
        setMyPos(start);
      }
      if (b.status === 'confirmed') {
        const how = start ? travelFrom(start) : null;
        const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/start`, { ...(start || {}), travelMode: how?.id, eta: how?.minutes });
        setB(r.booking);
      }
      if (simulate && start) await runSimulation(start);
      else startGps();
    } catch (e) {
      toast({ title: 'Could not start the journey', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const runSimulation = async (start: LatLng) => {
    stopTracking();
    const r = await fetchRoute(start, venue);
    setRoute(r);
    const pts = resample(r.points, 50);
    const total = travelFrom(start)?.minutes ?? r.durationMin;
    let i = 0;
    setMode('sim');
    simTimer.current = setInterval(() => {
      const p = pts[Math.min(i, pts.length - 1)];
      sendPos(p, Math.round(total * (1 - i / (pts.length - 1))), true);
      i += 1;
      if (i >= pts.length) {
        if (simTimer.current) clearInterval(simTimer.current);
        simTimer.current = null;
        setMode('off');
        arrive(venue);
      }
    }, 1000);
  };

  const arrive = async (at?: LatLng | null) => {
    setBusy('arrive');
    try {
      const p = at || myPos;
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/arrived`, p || {});
      setB(r.booking);
      stopTracking();
      toast({ title: 'You have arrived', body: 'Ask the manager for the 4-digit code.', tone: 'green' });
    } catch (e) {
      toast({ title: 'Not at the venue yet', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  // Runs by itself when the fourth digit is typed
  const checkIn = async (typed: string) => {
    setBusy('checkin');
    try {
      const here = b.status === 'arrived' ? null : await currentPos(meta.rules.geofenceMeters);
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/check-in`, { code: typed, ...(here || {}) });
      setB(r.booking);
      stopTracking();
      toast({ title: r.booking.late ? `Checked in, ${r.booking.lateMinutes} min late` : 'Checked in on time', body: 'Your shift has started. All the best!', tone: r.booking.late ? 'amber' : 'green' });
    } catch (e) {
      setCode('');
      toast({ title: 'Check-in failed', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const undo = async () => {
    setBusy('undo');
    try {
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/cancel`, { reason: 'other' });
      setB(r.booking);
      toast({ title: 'Booking undone', body: 'No fine, and nothing on your record.', tone: 'neutral' });
    } catch (e) {
      toast({ title: 'Could not undo', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const openCancel = async () => {
    setCancelOpen(true);
    loadPreview(reason);
  };
  const loadPreview = async (r: string) => {
    setReason(r);
    try {
      const { preview: p } = await api.get<{ preview: Preview }>(`/bookings/${b.id}/cancel-preview?reason=${r}`);
      setPreview(p);
    } catch {
      setPreview(null);
    }
  };
  const confirmCancel = async () => {
    setBusy('cancel');
    try {
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/cancel`, { reason });
      setB(r.booking);
      setCancelOpen(false);
      stopTracking();
      toast({ title: 'Shift cancelled', body: preview?.fine ? `${inr(preview.fine)} fine applied. We are finding a replacement for the employer.` : 'We are letting the employer know.', tone: 'neutral' });
    } catch (e) {
      toast({ title: 'Could not cancel', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const rate = async (stars: number, text: string) => {
    setBusy('rate');
    try {
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/rate`, { stars, text });
      setB(r.booking);
    } catch (e) {
      toast({ title: 'Could not save rating', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const step = STEP_OF[b.status] ?? -1;
  const distLeft = myPos ? haversineKm(myPos, venue) : null;
  const undoLeft = b.status === 'confirmed' && b.undoUntil ? Math.max(0, b.undoUntil - now) : 0;
  const leaveSoon = job.startAt - now <= LEAVE_WINDOW_HOURS * 3600000;
  const codeOpen = job.startAt - now <= meta.rules.checkInOpensHours * 3600000;
  const paidBy = job.endAt + meta.rules.autoCompleteHours * 3600000;
  const upi = user.profile?.upi;
  const autoPay = !!upi && user.profile?.autoPayout !== false;
  const codeBox = (hint: string) => <CodeBox code={code} setCode={setCode} onFull={checkIn} busy={busy === 'checkin'} hint={hint} focus={b.status === 'arrived'} />;
  const displayEta = eta ?? b.eta ?? (myPos ? Math.round((roadKm(myPos, venue) / CITY_SPEED) * 60) : null);
  const total = job.pay + (b.bonus || 0);
  const ended = ['cancelled', 'no_show', 'rejected', 'withdrawn'].includes(b.status);
  const minsToStart = Math.round((job.startAt - now) / 60000);
  const employerName = b.employer?.name || 'Employer';

  return (
    <div className="pb-6">
      <Link to="/w/shifts" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-ink">
        <ChevronLeft className="h-4 w-4" />
        My shifts
      </Link>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {/* On a phone the map only leads while travelling. Otherwise what to do next comes first. */}
        <div className={clsx('relative overflow-hidden rounded-3xl border border-line bg-white lg:sticky lg:top-6 lg:order-none lg:h-[calc(100vh-6rem)]', b.status === 'on_the_way' ? 'h-[30vh]' : 'order-last h-[38vh]')}>
          <BaseMap center={venue} zoom={14} scrollWheel>
            <VenuePin position={venue} label={employerName} />
            {route && ['confirmed', 'on_the_way'].includes(b.status) && <RouteLine points={route.points} />}
            {myPos && <PersonPin position={myPos} name={user.name} me live={mode !== 'off'} eta={b.status === 'on_the_way' && displayEta != null ? `${displayEta} min` : undefined} />}
            {employerPos && <PersonPin position={employerPos} name={employerName} color="#1F8A5B" live />}
            <FitBounds points={[venue, myPos, employerPos]} deps={`${b.status}-${route ? 1 : 0}-${employerPos ? 1 : 0}-${mode}`} maxZoom={16} />
          </BaseMap>
          {mode !== 'off' && (
            <div className="absolute left-3 top-3 z-[500] inline-flex items-center gap-2 rounded-full bg-ink/85 px-3 py-1.5 text-xs font-semibold text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-mehendi-400" />
              {mode === 'sim' ? 'Simulating travel (demo)' : 'Sharing live location'}
            </div>
          )}
          {employerPos && (
            <div className="absolute right-3 top-3 z-[500] rounded-full bg-mehendi-500 px-3 py-1.5 text-xs font-semibold text-white">{employerName} is sharing their location</div>
          )}
        </div>

        <div className="space-y-4">
          <section className="rounded-3xl border border-line bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={ended ? 'red' : 'neel'}>{STATUS_LABEL[b.status]}</Badge>
                  {b.isReplacement && <Badge tone="red">Urgent fill, +{inr(b.bonus)}</Badge>}
                </div>
                <h1 className="mt-2 text-xl font-extrabold leading-tight md:text-2xl">{job.title}</h1>
                <p className="text-sm text-slate-600">
                  {employerName}, {dayLabel(job.startAt)} {timeFmt(job.startAt)} to {timeFmt(job.endAt)}
                </p>
              </div>
              <div className="text-right">
                <div className="num font-display text-2xl font-extrabold">{inr(total)}</div>
                <div className="text-xs text-slate-500">{b.status === 'completed' ? 'paid' : ended ? 'not paid' : 'locked for you'}</div>
              </div>
            </div>

            {!ended && (
              <ol className="mt-5 grid grid-cols-3 gap-1" aria-label="Shift progress">
                {STEPS.map((s, i) => (
                  <li key={s} className="text-center">
                    <div className={clsx('mx-auto grid h-7 w-7 place-items-center rounded-full text-xs font-bold', i < step ? 'bg-mehendi-500 text-white' : i === step ? 'bg-neel-600 text-white ring-4 ring-neel-100' : 'bg-slate-100 text-slate-400')}>
                      {i < step ? <Check className="h-4 w-4" /> : i + 1}
                    </div>
                    <div className={clsx('mt-1 text-xs font-semibold leading-tight', i === step ? 'text-ink' : 'text-slate-500')}>{s}</div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {undoLeft > 0 && (
            <section className="flex items-center justify-between gap-3 rounded-2xl bg-mehendi-50 px-4 py-3">
              <p className="text-sm">
                <span className="font-bold text-mehendi-600">Booked. The shift is yours.</span> Wrong tap? Undo it free for <span className="num font-semibold">{clock(undoLeft / 1000)}</span>.
              </p>
              <Button size="sm" variant="outline" onClick={undo} loading={busy === 'undo'}>
                <Undo2 className="h-4 w-4" />
                Undo
              </Button>
            </section>
          )}

          {b.status === 'confirmed' && (
            <section className="space-y-4 rounded-3xl border border-line bg-white p-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm text-slate-600">Shift starts</div>
                  <div className="font-display text-2xl font-bold">{untilLabel(job.startAt)}</div>
                </div>
                {myPos && (
                  <div className="text-right">
                    <div className="text-sm text-slate-600">Distance</div>
                    <div className="font-display text-2xl font-bold">{fmtKm(haversineKm(myPos, venue) * 1.35)}</div>
                  </div>
                )}
              </div>
              {!leaveSoon && <p className="rounded-xl bg-mist px-4 py-3 text-sm font-semibold">Nothing to do until then. We remind you when it is time to leave.</p>}
              <div className={clsx('grid gap-2', leaveSoon && 'sm:grid-cols-2')}>
                {leaveSoon && (
                  <Button size="lg" onClick={() => startJourney(false)} loading={busy === 'start'}>
                    <Navigation className="h-4 w-4" />
                    I'm leaving now
                  </Button>
                )}
                <Button size="lg" variant="outline" onClick={() => startJourney(true)} disabled={busy === 'start'}>
                  <Play className="h-4 w-4" />
                  Simulate the ride (demo)
                </Button>
              </div>
              {leaveSoon && <p className="text-xs text-slate-500">Tap when you leave home. {employerName} sees you on the map until you reach, then sharing stops by itself.</p>}
              {myPos && <TravelPlanner distanceKm={haversineKm(myPos, venue)} startAt={job.startAt} from={myPos} to={venue} compact value={travel} onChange={setTravel} />}
              {codeOpen && (
                <details className="border-t border-line pt-4">
                  <summary className="cursor-pointer text-sm font-semibold text-neel-600">Already at the venue? Enter the code</summary>
                  <div className="mt-3">{codeBox(`The manager at ${employerName} has it in their app.`)}</div>
                </details>
              )}
            </section>
          )}

          {b.status === 'on_the_way' && (
            <section className="space-y-4 rounded-3xl border border-line bg-white p-5">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-neel-600 p-4 text-white">
                  <div className="text-sm text-neel-100">Arriving in{b.travelMode && TRAVEL_BY[b.travelMode] ? ` (${TRAVEL_BY[b.travelMode]})` : ''}</div>
                  <div className="num font-display text-3xl font-extrabold">{displayEta != null ? `${displayEta} min` : '…'}</div>
                </div>
                <div className={clsx('rounded-2xl p-4', minsToStart < (displayEta || 0) ? 'bg-sindoor-50 text-sindoor-600' : 'bg-mist')}>
                  <div className="text-sm">Shift starts</div>
                  <div className="num font-display text-3xl font-extrabold">{minsToStart > 0 ? `${minsToStart} min` : 'now'}</div>
                </div>
              </div>
              {minsToStart < (displayEta || 0) && (
                <p className="flex items-start gap-2 text-sm text-sindoor-600">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  You may be late. Message {employerName} so they can plan.
                </p>
              )}
              <div>
                <h2 className="font-bold">When you reach, enter the manager's code</h2>
                <div className="mt-2">{codeBox(distLeft != null ? `You are ${fmtKm(distLeft)} away. Your arrival is marked by itself when you reach.` : 'Your arrival is marked by itself when you reach.')}</div>
              </div>
              {mode === 'off' && (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={startGps}>
                    Share location
                  </Button>
                  <Button variant="outline" onClick={() => myPos && runSimulation(haversineKm(myPos, venue) < 1 ? randomNear(venue, 2.5, 4) : myPos)}>
                    Simulate (demo)
                  </Button>
                </div>
              )}
            </section>
          )}

          {b.status === 'arrived' && (
            <section className="rounded-3xl border border-line bg-white p-5">
              <h2 className="text-lg font-bold">You are here. Enter the manager's code</h2>
              <div className="mt-3">{codeBox(`The manager at ${employerName} has it in their app. Your shift starts on the last digit.`)}</div>
            </section>
          )}

          {b.status === 'checked_in' && (
            <section className="rounded-3xl bg-mehendi-500 p-5 text-white">
              <div className="flex items-center gap-2 text-sm text-mehendi-50">
                <Clock className="h-4 w-4" />
                Working since {timeFmt(b.checkInAt!)}
                {b.late && `, ${b.lateMinutes} min late`}
              </div>
              <div className="num mt-1 font-display text-4xl font-extrabold">{clock((now - (b.checkInAt || now)) / 1000)}</div>
              <p className="mt-2 text-sm text-mehendi-50">
                Nothing more to tap. The shift ends at {timeFmt(job.endAt)} and all {inr(total)} goes to {autoPay ? upi : 'your wallet'} when {employerName} closes it, by {timeFmt(paidBy)} at the latest.
              </p>
            </section>
          )}

          {b.status === 'completed' && (
            <section className="space-y-4 rounded-3xl border border-line bg-white p-5">
              <div className="flex items-center gap-3 rounded-2xl bg-mehendi-50 p-4">
                <Wallet className="h-8 w-8 text-mehendi-500" />
                <div>
                  <div className="num font-display text-2xl font-extrabold text-mehendi-600">{inr(b.paid || total)} paid</div>
                  {b.payout ? (
                    <p className="text-sm text-mehendi-600">
                      {b.payout < (b.paid || total) ? `${inr(b.payout)} sent to ${upi}. The rest cleared a fine you owed.` : `Your full wage was sent to ${upi}.`}
                    </p>
                  ) : (
                    <Link to={upi ? '/w/wallet' : '/w/profile'} className="text-sm font-semibold text-mehendi-600 underline">
                      {upi ? 'It is in your wallet. Send it to UPI' : 'It is in your wallet. Add your UPI ID to get it'}
                    </Link>
                  )}
                </div>
              </div>
              {b.ratedByEmployer && (
                <p className="flex items-center gap-2 text-sm">
                  <Star className="h-4 w-4 fill-haldi-400 text-haldi-400" />
                  {employerName} rated you {b.ratedByEmployer.stars}★{b.ratedByEmployer.text ? `: “${b.ratedByEmployer.text}”` : ''}
                </p>
              )}
              <QuickRate question={`How was ${employerName}?`} placeholder="Food, behaviour, work as described?" rated={b.ratedByWorker} onRate={rate} busy={busy === 'rate'} />
            </section>
          )}

          {ended && (
            <section className="rounded-3xl border border-line bg-white p-5">
              <h2 className="font-bold">{b.status === 'no_show' ? 'Marked as a no-show' : b.status === 'withdrawn' ? 'You are no longer on this shift' : 'This shift was cancelled'}</h2>
              <p className="mt-1 text-sm text-slate-600">{b.status === 'withdrawn' ? 'No fine, and nothing on your record.' : `${b.cancelReason ? `Reason: ${b.cancelReason}. ` : ''}Check your profile for any penalty applied.`}</p>
              <Link to="/w" className="mt-3 inline-flex font-semibold text-neel-600 hover:underline">
                Find another shift
              </Link>
            </section>
          )}

          {!ended && b.status !== 'completed' && (
            <section className="grid grid-cols-3 gap-2">
              <Link to={`/chat/${b.id}`} className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-white py-3 text-sm font-semibold hover:border-neel-300">
                <MessageCircle className="h-5 w-5 text-neel-600" />
                Chat
              </Link>
              <button onClick={() => b.employer && startCall({ id: b.employerId, name: employerName, role: 'employer' }, b.id)} className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-white py-3 text-sm font-semibold hover:border-neel-300">
                <Phone className="h-5 w-5 text-mehendi-500" />
                Call
              </button>
              <button onClick={() => setSosOpen(true)} className="flex flex-col items-center gap-1 rounded-2xl border border-sindoor-100 bg-sindoor-50 py-3 text-sm font-semibold text-sindoor-600 hover:bg-sindoor-100">
                <Siren className="h-5 w-5" />
                SOS
              </button>
            </section>
          )}

          <section className="rounded-3xl border border-line bg-white p-5 text-sm">
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <span>{job.address}</span>
            </div>
            <div className="mt-2 text-slate-600">Dress code: {job.dressCode || 'Neat clothes'}</div>
            {['confirmed', 'on_the_way', 'arrived'].includes(b.status) && (
              <button onClick={openCancel} className="mt-4 font-semibold text-sindoor-600 hover:underline">
                Cancel this shift
              </button>
            )}
          </section>
        </div>
      </div>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this shift?">
        <p className="text-sm text-slate-600">
          {employerName} is counting on you. Cancelling {preview?.hoursBefore != null ? `${preview.hoursBefore} hours` : ''} before the start costs:
        </p>
        <fieldset className="mt-4 space-y-2">
          <legend className="label">Why are you cancelling?</legend>
          {REASONS.map(([v, l]) => (
            <label key={v} className={clsx('flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm', reason === v ? 'border-neel-500 bg-neel-50' : 'border-line')}>
              <input type="radio" name="reason" value={v} checked={reason === v} onChange={() => loadPreview(v)} className="accent-neel-600" />
              {l}
            </label>
          ))}
        </fieldset>
        {preview && (
          <div className="mt-4 rounded-2xl bg-sindoor-50 p-4 text-sm text-sindoor-600">
            <div className="font-bold">{preview.label}</div>
            <ul className="mt-2 space-y-1">
              <li>Fine: {preview.fine ? inr(preview.fine) : preview.waived ? 'Waived (one emergency a month is forgiven)' : 'None'}</li>
              <li>Reliability: {preview.reliability ? `${preview.reliability} points` : 'No change'}</li>
              {preview.strike && (
                <li>
                  Strike: yes, {preview.strikesAfter} of {meta.rules.strikesToSuspend}
                  {preview.willSuspend ? `. Your account will be paused for ${meta.rules.suspensionDays} days.` : ''}
                </li>
              )}
            </ul>
            <p className="mt-2 text-xs">Your fine pays the urgent bonus for whoever replaces you.</p>
          </div>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setCancelOpen(false)}>
            Keep my shift
          </Button>
          <Button variant="danger" onClick={confirmCancel} loading={busy === 'cancel'}>
            Cancel shift
          </Button>
        </div>
      </Modal>

      <Modal open={sosOpen} onClose={() => setSosOpen(false)} title="Safety help">
        <div className="space-y-3">
          <SosHelp name={user.name} contact={user.profile?.emergencyContact} venue={{ ...venue, business: employerName, address: job.address, city: job.city }} />
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => {
              setSosOpen(false);
              toast({ title: 'Safety team notified', body: 'Someone from ShiftSathi will call you within 2 minutes.', tone: 'neel' });
            }}
          >
            Report a problem at the venue
          </Button>
        </div>
      </Modal>
    </div>
  );
}

// Quick one-off position for the check-in. Null when location is off or too rough
// to judge by, and then the manager's code alone is used.
function currentPos(maxErrorMeters: number): Promise<LatLng | null> {
  return new Promise((done) => {
    if (!('geolocation' in navigator)) return done(null);
    navigator.geolocation.getCurrentPosition(
      (p) => done(p.coords.accuracy <= maxErrorMeters ? { lat: p.coords.latitude, lng: p.coords.longitude } : null),
      () => done(null),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 4000 },
    );
  });
}

function CodeBox({ code, setCode, onFull, busy, hint, focus }: { code: string; setCode: (c: string) => void; onFull: (c: string) => void; busy: boolean; hint: string; focus?: boolean }) {
  return (
    <div>
      <input
        className="field num !w-48 text-center text-2xl font-bold tracking-[0.4em]"
        inputMode="numeric"
        maxLength={4}
        value={code}
        disabled={busy}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '');
          setCode(v);
          if (v.length === 4) onFull(v);
        }}
        placeholder="••••"
        aria-label="Check-in code from the manager"
        autoFocus={focus}
      />
      <p className="mt-2 text-sm text-slate-600" aria-live="polite">
        {busy ? 'Checking you in…' : hint}
      </p>
    </div>
  );
}
