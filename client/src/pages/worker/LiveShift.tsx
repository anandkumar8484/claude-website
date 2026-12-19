import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, Check, ChevronLeft, Clock, MapPin, MessageCircle, Navigation, Phone, Play, Siren, Star, Wallet } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { emit, useSocketEvent, useWatchJob } from '../../lib/socket';
import { fetchRoute, haversineKm, randomNear, resample, roadKm, useNow, fmtKm, CITY_SPEED, travelOptions, recommendTravel, useTravelChoice, TRAVEL_SPEED, TRAVEL_BY } from '../../lib/geo';
import { inr, timeFmt, dayLabel, clock, untilLabel, STATUS_LABEL } from '../../lib/format';
import { startCall } from '../../lib/call';
import { Badge, Button, Modal, PageLoader, StarInput } from '../../components/ui';
import { BaseMap, VenuePin, PersonPin, RouteLine, FitBounds } from '../../components/MapView';
import { TravelPlanner } from '../../components/TravelPlanner';
import type { Booking, LatLng, LivePos, RouteInfo } from '../../lib/types';

const STEPS = ['Confirmed', 'On the way', 'Arrived', 'Working', 'Paid'];
const STEP_OF: Record<string, number> = { confirmed: 0, on_the_way: 1, arrived: 2, checked_in: 3, completed: 4 };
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
  const [stars, setStars] = useState(5);
  const [review, setReview] = useState('');
  const watchId = useRef<number | null>(null);
  const simTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastEmit = useRef(0);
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
      toast({ title: 'GPS is not available', body: 'Use the demo simulation instead.', tone: 'red' });
      return;
    }
    stopTracking();
    setMode('gps');
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => sendPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {
        toast({ title: 'Location permission needed', body: 'Allow location so the employer can see you coming, or use the demo simulation.', tone: 'red' });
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
      toast({ title: 'Live location is on', body: `${b.employer?.name} can see you on the map.`, tone: 'green' });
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
      toast({ title: 'Marked as arrived', body: 'Ask the manager for the 4-digit check-in code.', tone: 'green' });
    } catch (e) {
      toast({ title: 'Not at the venue yet', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const checkIn = async () => {
    setBusy('checkin');
    try {
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/check-in`, { code });
      setB(r.booking);
      toast({ title: r.booking.late ? `Checked in, ${r.booking.lateMinutes} min late` : 'Checked in on time', body: 'Your shift has started. All the best!', tone: r.booking.late ? 'amber' : 'green' });
    } catch (e) {
      toast({ title: 'Check-in failed', body: errMsg(e), tone: 'red' });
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

  const rate = async () => {
    setBusy('rate');
    try {
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/rate`, { stars, text: review });
      setB(r.booking);
      toast({ title: 'Thanks for rating', body: 'This helps other workers choose good employers.', tone: 'green' });
    } catch (e) {
      toast({ title: 'Could not save rating', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const step = STEP_OF[b.status] ?? -1;
  const distLeft = myPos ? haversineKm(myPos, venue) : null;
  const inFence = distLeft != null && distLeft * 1000 <= meta.rules.geofenceMeters;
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

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="relative h-[46vh] overflow-hidden rounded-3xl border border-line bg-white lg:sticky lg:top-6 lg:h-[calc(100vh-6rem)]">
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
                <div className="text-xs text-slate-500">{b.status === 'completed' ? 'paid' : 'in escrow'}</div>
              </div>
            </div>

            {!ended && (
              <ol className="mt-5 grid grid-cols-5 gap-1" aria-label="Shift progress">
                {STEPS.map((s, i) => (
                  <li key={s} className="text-center">
                    <div className={clsx('mx-auto grid h-7 w-7 place-items-center rounded-full text-xs font-bold', i < step ? 'bg-mehendi-500 text-white' : i === step ? 'bg-neel-600 text-white ring-4 ring-neel-100' : 'bg-slate-100 text-slate-400')}>
                      {i < step ? <Check className="h-4 w-4" /> : i + 1}
                    </div>
                    <div className={clsx('mt-1 text-[11px] font-semibold leading-tight', i === step ? 'text-ink' : 'text-slate-500')}>{s}</div>
                  </li>
                ))}
              </ol>
            )}
          </section>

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
              <div className="grid gap-2 sm:grid-cols-2">
                <Button size="lg" onClick={() => startJourney(false)} loading={busy === 'start'}>
                  <Navigation className="h-4 w-4" />
                  Start journey
                </Button>
                <Button size="lg" variant="outline" onClick={() => startJourney(true)} disabled={busy === 'start'}>
                  <Play className="h-4 w-4" />
                  Simulate the ride (demo)
                </Button>
              </div>
              <p className="text-xs text-slate-500">Starting the journey shares your live location with {employerName} until you arrive. It stops automatically at the venue.</p>
              {myPos && <TravelPlanner distanceKm={haversineKm(myPos, venue)} startAt={job.startAt} from={myPos} to={venue} compact value={travel} onChange={setTravel} />}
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
              <div className="grid gap-2 sm:grid-cols-2">
                <Button size="lg" variant="success" onClick={() => arrive()} loading={busy === 'arrive'}>
                  <MapPin className="h-4 w-4" />
                  {inFence ? 'I have arrived' : `I have arrived (${fmtKm(distLeft)} away)`}
                </Button>
                {mode === 'off' && (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" onClick={startGps}>
                      Resume GPS
                    </Button>
                    <Button variant="outline" onClick={() => myPos && runSimulation(haversineKm(myPos, venue) < 1 ? randomNear(venue, 2.5, 4) : myPos)}>
                      Simulate
                    </Button>
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-500">You can mark arrival within {meta.rules.geofenceMeters} m of the venue.</p>
            </section>
          )}

          {b.status === 'arrived' && (
            <section className="rounded-3xl border border-line bg-white p-5">
              <h2 className="text-lg font-bold">Enter the check-in code</h2>
              <p className="mt-1 text-sm text-slate-600">The manager at {employerName} has a 4-digit code in their app. It proves you are really at the venue, like the OTP at the start of a ride.</p>
              <div className="mt-4 flex gap-2">
                <input
                  className="field num w-40 text-center text-2xl font-bold tracking-[0.4em]"
                  inputMode="numeric"
                  maxLength={4}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  aria-label="Check-in code"
                  autoFocus
                />
                <Button size="lg" onClick={checkIn} disabled={code.length !== 4} loading={busy === 'checkin'}>
                  Check in
                </Button>
              </div>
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
                Shift ends at {timeFmt(job.endAt)}. {inr(total)} is released to your wallet the moment {employerName} closes the shift.
              </p>
            </section>
          )}

          {b.status === 'completed' && (
            <section className="space-y-4 rounded-3xl border border-line bg-white p-5">
              <div className="flex items-center gap-3 rounded-2xl bg-mehendi-50 p-4">
                <Wallet className="h-8 w-8 text-mehendi-500" />
                <div>
                  <div className="num font-display text-2xl font-extrabold text-mehendi-600">{inr(b.paid || total)} paid</div>
                  <Link to="/w/wallet" className="text-sm font-semibold text-mehendi-600 underline">
                    Withdraw to UPI
                  </Link>
                </div>
              </div>
              {b.ratedByEmployer && (
                <p className="flex items-center gap-2 text-sm">
                  <Star className="h-4 w-4 fill-haldi-400 text-haldi-400" />
                  {employerName} rated you {b.ratedByEmployer.stars}★{b.ratedByEmployer.text ? `: “${b.ratedByEmployer.text}”` : ''}
                </p>
              )}
              {b.ratedByWorker ? (
                <p className="text-sm text-slate-600">You rated this employer {b.ratedByWorker.stars}★. Thank you.</p>
              ) : (
                <div>
                  <h2 className="font-bold">How was {employerName}?</h2>
                  <div className="mt-2">
                    <StarInput value={stars} onChange={setStars} />
                  </div>
                  <textarea className="field mt-3 min-h-[70px] text-sm" placeholder="Was the pay on time? Food, behaviour, work as described?" value={review} onChange={(e) => setReview(e.target.value)} />
                  <Button className="mt-3" onClick={rate} loading={busy === 'rate'}>
                    Submit rating
                  </Button>
                </div>
              )}
            </section>
          )}

          {ended && (
            <section className="rounded-3xl border border-line bg-white p-5">
              <h2 className="font-bold">{b.status === 'no_show' ? 'Marked as a no-show' : 'This shift was cancelled'}</h2>
              <p className="mt-1 text-sm text-slate-600">{b.cancelReason ? `Reason: ${b.cancelReason}.` : ''} Check your profile for any penalty applied.</p>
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
          <a href="tel:112" className="flex h-12 items-center justify-center gap-2 rounded-xl bg-sindoor-500 font-bold text-white hover:bg-sindoor-600">
            <Phone className="h-5 w-5" />
            Call 112 (emergency)
          </a>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => {
              setSosOpen(false);
              toast({ title: 'Live location shared', body: 'Your emergency contact and the ShiftSathi safety team can now see where you are.', tone: 'red' });
            }}
          >
            Share live location with my emergency contact
          </Button>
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
