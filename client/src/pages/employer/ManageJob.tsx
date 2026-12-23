import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, BadgeCheck, CheckCircle2, ChevronLeft, MapPin, MessageCircle, Navigation, Phone, Play, Radar, Repeat, Siren, UserCheck, UserX, Clock, IndianRupee, KeyRound, Users } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { emit, useSocketEvent, useWatchJob } from '../../lib/socket';
import { useNow, fmtKm, TRAVEL_BY } from '../../lib/geo';
import { inr, whenLabel, STATUS_LABEL, STATUS_TONE, timeFmt, relTime, untilLabel } from '../../lib/format';
import { crewText, GENDERS, listNames, workLine } from '../../lib/work';
import { addMoney, askForMoney } from '../../lib/money';
import { startCall } from '../../lib/call';
import { TravelTag, travelStage } from '../../components/TravelTag';
import { Avatar, Badge, Button, Empty, Modal, PageLoader, RatingInline, ReliabilityMeter, Segmented, TierBadge, Toggle } from '../../components/ui';
import { QuickRate } from '../../components/QuickRate';
import { BaseMap, VenuePin, PersonPin, RouteLine, Rings, Dot, FitBounds } from '../../components/MapView';
import type { Booking, DispatchState, Job, LatLng, LivePos } from '../../lib/types';

const TEAM = ['confirmed', 'on_the_way', 'arrived', 'checked_in', 'completed', 'no_show'];
const APPLICANTS = ['applied', 'standby'];
const genderName = (b: Booking) => GENDERS.find(([id]) => id === b.gender)?.[1];

// Friends who come together sit in one box, which says who brought whom
function GroupBox({ list, action, children }: { list: Booking[]; action?: ReactNode; children: ReactNode }) {
  const g = list[0].group!;
  const all = [{ name: list[0].worker!.name, status: list[0].status, lead: g.lead }, ...g.mates];
  const lead = all.find((m) => m.lead);
  const names = listNames(all.filter((m) => m !== lead).map((m) => m.name));
  // the rest of the group is in the other list
  const here = APPLICANTS.includes(list[0].status);
  const away = listNames(g.mates.filter((m) => APPLICANTS.includes(m.status) !== here).map((m) => m.name));
  const many = g.mates.filter((m) => APPLICANTS.includes(m.status) !== here).length > 1;
  return (
    <div className="sheet-flush sheet-group rounded-3xl border border-neel-200 bg-neel-50 p-2 max-md:px-0 max-md:pb-0" role="group" aria-label={`Group of ${all.length}`}>
      <div className="flex flex-wrap items-center gap-3 px-2 pb-3 max-md:px-4 pt-2">
        <Users className="h-5 w-5 shrink-0 text-neel-600" aria-hidden />
        <div className="min-w-[12rem] flex-1">
          <p className="font-bold">Group of {all.length}, coming together</p>
          <p className="text-sm text-slate-600">
            {lead ? `${lead.name} brought ${names}.` : `${names} know each other.`}
            {away && (here ? ` ${away} ${many ? 'are' : 'is'} already in your team.` : ` ${away} still ${many ? 'need' : 'needs'} your yes in Applicants.`)}
          </p>
        </div>
        {action}
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

export default function ManageJob() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const meta = useAuth((s) => s.meta)!;
  const user = useAuth((s) => s.user)!;
  const nav = useNavigate();
  const now = useNow(1000);
  const [job, setJob] = useState<Job | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [dispatch, setDispatch] = useState<DispatchState | null>(null);
  const [live, setLive] = useState<Record<string, LivePos>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [payAll, setPayAll] = useState(false);
  const [cancelJobOpen, setCancelJobOpen] = useState(false);
  const [dropId, setDropId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const watchRef = useRef<number | null>(null);
  const tab = (params.get('tab') as 'team' | 'applicants' | 'map') || 'team';
  const setTab = (t: string) => setParams({ tab: t }, { replace: true });

  const load = async () => {
    try {
      const r = await api.get<{ job: Job; bookings: Booking[]; dispatch: DispatchState | null }>(`/jobs/${id}`);
      setJob(r.job);
      setBookings(r.bookings || []);
      setDispatch(r.dispatch);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  useEffect(() => {
    load();
    return () => stopSharing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useWatchJob(id);
  useSocketEvent<Booking>('booking:update', (b) => {
    if (b.jobId === id) load();
  });
  useSocketEvent<Job>('job:update', (j) => {
    if (j.id === id) load();
  });
  useSocketEvent<DispatchState>('dispatch:update', (d) => {
    if (d.jobId === id) setDispatch(d);
  });
  useSocketEvent<LivePos>('location', (p) => {
    if (p.role === 'worker' && p.bookingId) setLive((m) => ({ ...m, [p.bookingId!]: p }));
  });

  if (err) return <p className="rounded-2xl bg-white p-6">{err}</p>;
  if (!job) return <PageLoader />;

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try {
      await fn();
      if (ok) toast({ title: ok, tone: 'green' });
      load();
    } catch (e) {
      if (!askForMoney(e, { label: 'Continue', run: () => act(key, fn, ok) })) toast({ title: 'That did not work', body: errMsg(e), tone: 'red' });
      load(); // what is on screen may be out of date
    } finally {
      setBusy(null);
    }
  };

  const findUrgently = () => act('urgent', () => api.post(`/jobs/${job.id}/urgent-fill`, { needed: job.slotsLeft }), 'Urgent search started');
  const closeShift = () =>
    act('close', async () => {
      const r = await api.post<{ workers: number; total: number; fee: number }>(`/jobs/${job.id}/close`);
      setPayAll(false);
      toast({ title: `${inr(r.total)} paid to ${r.workers} worker${r.workers > 1 ? 's' : ''}`, body: `Service fee ${inr(r.fee)}. Tap the stars below to rate them.`, tone: 'green' });
    });
  const confirmBest = () =>
    act('best', async () => {
      const r = await api.post<{ confirmed: number; names: string[]; short: number }>(`/jobs/${job.id}/confirm-best`);
      const done = `${r.confirmed} worker${r.confirmed > 1 ? 's' : ''} confirmed`;
      toast({ title: done, body: r.names.join(', '), tone: 'green' });
      if (r.short) addMoney({ short: r.short, text: `${done}. There is not enough money in your wallet for the rest. Please add ${inr(r.short)} to confirm them too.`, then: { label: 'Confirm the rest', run: confirmBest } });
      setTab('team');
    });

  function stopSharing() {
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    if (id) emit('location:stop', { jobId: id });
    setSharing(false);
  }
  const share = (on: boolean) => {
    if (!on) return stopSharing();
    if (!('geolocation' in navigator)) return toast({ title: 'Location is not available on this device', tone: 'red' });
    setSharing(true);
    watchRef.current = navigator.geolocation.watchPosition(
      (p) => emit('location:update', { jobId: id, lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {
        // fall back to the venue pin so workers can still see where to come
        emit('location:update', { jobId: id, ...job.location });
        toast({ title: 'Sharing the venue location', body: 'Location permission is off, so workers see the venue pin as your position.', tone: 'neutral' });
      },
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
  };

  const team = bookings.filter((b) => TEAM.includes(b.status));
  const applicants = bookings.filter((b) => APPLICANTS.includes(b.status));
  const dropFor = bookings.find((b) => b.id === dropId); // looked up, so it follows them as they travel
  const cancelCost = team.reduce((sum, b) => sum + (b.ifCancelled || 0), 0);
  const activeTeam = team.filter((b) => b.status !== 'no_show');
  const filled = bookings.filter((b) => ['confirmed', 'on_the_way', 'arrived', 'checked_in', 'completed'].includes(b.status)).length;
  const open = ['open', 'filled'].includes(job.status) && job.endAt > now;
  const searching = dispatch?.status === 'searching';
  const showRadar = dispatch && (searching || (dispatch.endedAt && now - dispatch.endedAt < 5 * 60000));
  const posOf = (b: Booking): LatLng | null => {
    const l = live[b.id];
    if (l) return { lat: l.lat, lng: l.lng };
    return b.lastLocation || null;
  };
  const etaOf = (b: Booking) => live[b.id]?.eta ?? b.eta;
  const travellers = team.filter((b) => ['on_the_way', 'arrived'].includes(b.status));
  const working = team.filter((b) => b.status === 'checked_in');
  const toPay = working.reduce((s, b) => s + job.pay + (b.bonus || 0), 0);
  const codeOpen = open && job.startAt - now <= meta.rules.checkInOpensHours * 3600000;
  const canConfirm = open && Math.min(job.slotsLeft, applicants.length);
  // One entry per worker, or per group where friends come together
  const byGroup = (list: Booking[], card: (b: Booking) => ReactNode) =>
    list.map((b) => {
      const g = b.group;
      if (!g) return card(b);
      const mates = list.filter((x) => x.group?.id === g.id);
      if (mates[0] !== b) return null; // already shown with the first of them
      const waiting = mates.filter((x) => APPLICANTS.includes(x.status)).length;
      return (
        <GroupBox
          key={g.id}
          list={mates}
          action={
            open && waiting > 1 ? (
              <Button size="sm" variant="success" className="max-sm:w-full" onClick={() => act(`grp-${g.id}`, () => api.post(`/bookings/${b.id}/accept-group`), `All ${waiting} confirmed. ${inr(job.pay * waiting)} locked for them.`)} loading={busy === `grp-${g.id}`}>
                <UserCheck className="h-4 w-4" />
                Confirm all {waiting}
              </Button>
            ) : undefined
          }
        >
          {mates.map(card)}
        </GroupBox>
      );
    });
  const bestButton = canConfirm ? (
    <Button variant="success" onClick={confirmBest} loading={busy === 'best'}>
      <UserCheck className="h-4 w-4" />
      Confirm the best {canConfirm > 1 ? canConfirm : 'match'}
    </Button>
  ) : null;
  const paidCount = team.filter((b) => b.status === 'completed').length;
  const paidTotal = team.reduce((s, b) => s + (b.status === 'completed' ? b.paid || 0 : 0), 0);

  return (
    <div className="space-y-5 pb-8">
      <button onClick={() => nav('/e')} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-ink">
        <ChevronLeft className="h-4 w-4" />
        Dashboard
      </button>

      <section className="sheet-flush ticket ticket-stack overflow-hidden" style={{ ['--notch' as string]: '#F3F4F8' }}>
        <div className="min-w-0 flex-1 p-5 max-md:px-4 md:p-6">
          <div className="flex flex-wrap items-center gap-2">
            {job.status === 'cancelled' && <Badge>Cancelled</Badge>}
            {job.status === 'completed' && <Badge tone="green">Completed</Badge>}
            {job.status === 'filled' && <Badge tone="green">All spots filled</Badge>}
            {job.urgent && open && <Badge tone="red">Urgent</Badge>}
            {job.boosted && <Badge tone="neel">Featured</Badge>}
          </div>
          <h1 className="mt-2 text-2xl font-extrabold leading-tight md:text-3xl">{job.title}</h1>
          <p className="mt-1 text-slate-600">
            {whenLabel(job.startAt, job.endAt)}
            {open && <span className="text-neel-600"> ({untilLabel(job.startAt)})</span>}
          </p>
          <p className="mt-1 flex items-start gap-1.5 text-sm text-slate-600">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
            {job.address}
          </p>
          {workLine(job) && (
            <p className="mt-1 text-sm text-slate-600">
              <span className="font-semibold">Work:</span> {workLine(job)}
            </p>
          )}
          <div className="mt-4 max-w-md">
            <div className="mb-1 flex justify-between text-sm">
              <span>
                <span className="font-bold">{Math.min(filled, job.slots)}</span> of {job.slots} confirmed, {inr(job.pay)} each
              </span>
              {job.standbySlots > 0 && <span className="text-slate-500">{bookings.filter((b) => b.status === 'standby').length}/{job.standbySlots} standby</span>}
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className={clsx('h-full rounded-full transition-all', filled >= job.slots ? 'bg-mehendi-500' : 'bg-neel-500')} style={{ width: `${Math.min(100, (filled / job.slots) * 100)}%` }} />
            </div>
            {job.split && job.splitLeft && (
              <p className="mt-1.5 text-sm text-slate-600">
                {job.split.male && job.split.female
                  ? `${job.split.male - job.splitLeft.male} of ${job.split.male} men and ${job.split.female - job.splitLeft.female} of ${job.split.female} women confirmed`
                  : crewText(job.split)}
              </p>
            )}
            {open && job.holds?.map((h) => (
              <p key={h.name + h.until} className="mt-1.5 text-sm text-slate-600">
                {h.spots > 1 ? `${h.spots} spots are kept for friends` : '1 spot is kept for a friend'} of {h.name} until {timeFmt(h.until)}.
              </p>
            ))}
          </div>
          {working.length > 0 && (
            <div className="mt-4">
              <Button size="lg" variant="success" className="max-sm:w-full" onClick={() => (now < job.endAt ? setPayAll(true) : closeShift())} loading={busy === 'close'}>
                <IndianRupee className="h-4 w-4" />
                Pay {working.length > 1 ? `all ${working.length} workers` : working[0].worker!.name.split(' ')[0]}, {inr(toPay)}
              </Button>
              <p className="mt-1.5 text-xs text-slate-500">
                If you forget, wages go out on their own at {timeFmt(job.endAt + meta.rules.autoCompleteHours * 3600000)}.
              </p>
            </div>
          )}
          {!open && (
            <div className="mt-4">
              <Link to={`/e/post?from=${job.id}`} className="inline-flex h-10 items-center gap-2 rounded-xl bg-haldi-400 px-4 font-semibold text-ink hover:bg-haldi-300">
                <Repeat className="h-4 w-4" />
                Post again
              </Link>
            </div>
          )}
          {open && (
            <div className="mt-4 flex flex-wrap gap-2">
              {job.slotsLeft > 0 && !searching && (
                <Button variant="danger" size="sm" onClick={findUrgently} loading={busy === 'urgent'}>
                  <Siren className="h-4 w-4" />
                  Find {job.slotsLeft} worker{job.slotsLeft > 1 ? 's' : ''} urgently
                </Button>
              )}
              {!working.length && (
                <Button variant="outline" size="sm" onClick={() => {
                    load();
                    setCancelJobOpen(true);
                  }}>
                  Cancel shift
                </Button>
              )}
            </div>
          )}
          {job.status === 'completed' && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-mehendi-500/30 bg-mehendi-50 px-3 py-1.5 text-sm font-semibold text-mehendi-600" role="status">
                <CheckCircle2 className="h-4 w-4" />
                Shift closed
              </span>
              <span className="text-sm text-slate-600">
                {paidCount} worker{paidCount === 1 ? '' : 's'} paid {inr(paidTotal)}. Nothing left to cancel.
              </span>
            </div>
          )}
        </div>
        <div className="ticket-stub flex w-[130px] flex-col items-center justify-center bg-haldi-50 px-3 text-center sm:w-[170px]">
          <div className="text-xs font-semibold text-slate-600">Check-in code</div>
          <div className="num mt-1 font-display text-4xl font-extrabold tracking-[0.15em]">{job.checkinCode}</div>
          <p className="mt-2 text-[11px] leading-tight text-slate-600">Tell it to each worker when they reach. It starts their shift.</p>
        </div>
      </section>

      {showRadar && dispatch && <DispatchPanel d={dispatch} job={job} now={now} onAddMoney={open && job.slotsLeft > 0 ? findUrgently : undefined} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'team', label: `Team (${activeTeam.length})` },
            { value: 'applicants', label: `Applicants (${applicants.length})` },
            { value: 'map', label: `Live map${travellers.length ? ` (${travellers.length})` : ''}` },
          ]}
        />
        {open && (
          <label className="flex items-center gap-2 text-sm font-semibold">
            Share my location with the team
            <Toggle checked={sharing} onChange={share} label="Share my location with the team" />
          </label>
        )}
      </div>

      {tab === 'team' && (
        <section className="space-y-3">
          {team.length === 0 && <Empty title="No one confirmed yet" body={applicants.length ? `${applicants.length} worker${applicants.length > 1 ? 's are' : ' is'} waiting for your yes.` : 'Nearby workers have been told. They appear here as soon as they book.'} action={bestButton} />}
          {byGroup(team, (b) => {
            const w = b.worker!;
            const neverWorked = b.status === 'arrived' && now > job.endAt;
            const canNoShow = (['confirmed', 'on_the_way'].includes(b.status) && now >= job.startAt + 15 * 60000) || neverWorked;
            return (
              <article key={b.id} className={clsx('sheet rounded-2xl border bg-white p-4', b.atRisk && ['confirmed', 'on_the_way'].includes(b.status) ? 'border-sindoor-300' : 'border-line')}>
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar name={w.name} size={44} />
                  <div className="min-w-[12rem] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{w.name}</span>
                      {genderName(b) && <Badge>{genderName(b)}</Badge>}
                      <TierBadge tier={w.tier} />
                      <Badge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
                      {b.isReplacement && <Badge tone="red">Replacement</Badge>}
                    </div>
                    <div className="mt-0.5 text-sm text-slate-600">
                      <WorkerLine b={b} eta={etaOf(b)} />
                    </div>
                    {travelStage(b.status) && b.travelMode && (
                      <div className="mt-1.5">
                        <TravelTag mode={b.travelMode} stage={travelStage(b.status)!} />
                      </div>
                    )}
                    {b.atRisk && ['confirmed', 'on_the_way'].includes(b.status) && (
                      <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-sindoor-600">
                        <AlertTriangle className="h-4 w-4" />
                        May be late. Message them, or start an urgent search as backup.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:pl-14">
                    {!['completed', 'no_show'].includes(b.status) && (
                      <>
                        <Link to={`/chat/${b.id}`} className="grid h-10 w-10 place-items-center rounded-xl border border-line hover:bg-mist" aria-label={`Chat with ${w.name}`}>
                          <MessageCircle className="h-4 w-4 text-neel-600" />
                        </Link>
                        <button onClick={() => startCall({ id: w.id, name: w.name, role: 'worker' }, b.id)} className="grid h-10 w-10 place-items-center rounded-xl border border-line hover:bg-mist" aria-label={`Call ${w.name}`}>
                          <Phone className="h-4 w-4 text-mehendi-500" />
                        </button>
                      </>
                    )}
                    {b.status === 'confirmed' && w.isBot && (
                      <Button size="sm" variant="outline" onClick={() => act(`sim-${b.id}`, () => api.post(`/bookings/${b.id}/simulate`), `${w.name} is on the way`)} loading={busy === `sim-${b.id}`}>
                        <Play className="h-3.5 w-3.5" />
                        Simulate travel
                      </Button>
                    )}
                    {codeOpen && (['on_the_way', 'arrived'].includes(b.status) || (b.status === 'confirmed' && now >= job.startAt - 45 * 60000)) && (
                      <Button size="sm" variant="outline" onClick={() => act(`ci-${b.id}`, () => api.post(`/bookings/${b.id}/check-in`, {}), `${w.name} is checked in`)} loading={busy === `ci-${b.id}`}>
                        <KeyRound className="h-4 w-4" />
                        Check in
                      </Button>
                    )}
                    {(neverWorked || (b.status === 'checked_in' && working.length > 1)) && (
                      <Button size="sm" variant="outline" onClick={() => act(`done-${b.id}`, () => api.post(`/bookings/${b.id}/complete`), `${inr(job.pay + (b.bonus || 0))} paid to ${w.name}`)} loading={busy === `done-${b.id}`}>
                        <IndianRupee className="h-4 w-4" />
                        Pay {w.name.split(' ')[0]}
                      </Button>
                    )}
                    {canNoShow && (
                      <Button size="sm" variant="danger" onClick={() => act(`ns-${b.id}`, () => api.post(`/bookings/${b.id}/no-show`), neverWorked ? 'Marked as did not work. Their wage is back in your wallet.' : 'Marked as no-show. Finding a replacement.')} loading={busy === `ns-${b.id}`}>
                        <UserX className="h-4 w-4" />
                        {neverWorked ? 'Did not work' : 'No-show'}
                      </Button>
                    )}
                    {['confirmed'].includes(b.status) && (
                      <Button size="sm" variant="ghost" onClick={() => {
                          load();
                          setDropId(b.id);
                        }}>
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
                {b.status === 'completed' && (
                  <div className="mt-3 border-t border-line pt-3">
                    <QuickRate
                      question={`How did ${w.name.split(' ')[0]} do?`}
                      placeholder="Punctual? Polite with guests?"
                      rated={b.ratedByEmployer}
                      onRate={(stars, text) => act(`rate-${b.id}`, () => api.post(`/bookings/${b.id}/rate`, { stars, text }))}
                      busy={busy === `rate-${b.id}`}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {tab === 'applicants' && (
        <section className="space-y-3">
          {applicants.length === 0 && <Empty title="Nobody is waiting" body={job.instantBook ? 'Checked workers book straight into your team. Only people who need your yes show up here.' : 'Matching workers nearby were told when you posted. New applications show up here.'} />}
          {bestButton && (
            <div className="flex flex-wrap items-center gap-3 sheet rounded-2xl bg-mehendi-50 p-4">
              <p className="min-w-[12rem] flex-1 text-sm">
                <span className="font-bold">{job.slotsLeft} spot{job.slotsLeft > 1 ? 's' : ''} open.</span> The list is sorted by rating, reliability and distance.
              </p>
              {bestButton}
            </div>
          )}
          {byGroup(applicants, (b) => {
            const w = b.worker!;
            return (
              <article key={b.id} className="sheet rounded-2xl border border-line bg-white p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <Avatar name={w.name} size={48} />
                  <div className="min-w-[12rem] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{w.name}</span>
                      {w.verified && <BadgeCheck className="h-4 w-4 text-neel-500" aria-label="ID verified" />}
                      {genderName(b) && <Badge>{genderName(b)}</Badge>}
                      <TierBadge tier={w.tier} />
                      {b.status === 'standby' && <Badge tone="amber">Standby</Badge>}
                      <Badge tone={b.score >= 75 ? 'green' : b.score >= 55 ? 'amber' : 'neutral'}>{b.score}% match</Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                      <RatingInline rating={w.rating} />
                      <span>{w.completed} shifts</span>
                      <span>{w.onTimeRate != null ? `${w.onTimeRate}% on time` : 'New worker'}</span>
                      {b.distanceKm > 0 && <span>{fmtKm(b.distanceKm)} away</span>}
                      {w.student && <span>Student{w.college ? `, ${w.college}` : ''}</span>}
                    </div>
                    <div className="mt-2 max-w-xs">
                      <ReliabilityMeter value={w.reliability ?? 80} />
                    </div>
                    {b.note && <p className="mt-2 rounded-xl bg-mist px-3 py-2 text-sm">“{b.note}”</p>}
                    {w.reviews?.[0]?.text && (
                      <p className="mt-2 text-sm text-slate-600">
                        Last review: “{w.reviews[0].text}” ({w.reviews[0].stars}★, {relTime(w.reviews[0].at)})
                      </p>
                    )}
                  </div>
                  {open && (
                    <div className="flex w-full gap-2 sm:w-auto sm:flex-col">
                      <Button size="sm" variant="success" className="flex-1 sm:flex-none" onClick={() => act(`acc-${b.id}`, () => api.post(`/bookings/${b.id}/accept`), `${w.name} confirmed. ${inr(job.pay)} locked for them.`)} loading={busy === `acc-${b.id}`}>
                        <UserCheck className="h-4 w-4" />
                        Confirm
                      </Button>
                      {b.status !== 'standby' && job.standbySlots > 0 && (
                        <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => act(`sb-${b.id}`, () => api.post(`/bookings/${b.id}/standby`), `${w.name} is on standby`)} loading={busy === `sb-${b.id}`}>
                          Standby
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="flex-1 sm:flex-none" onClick={() => act(`rej-${b.id}`, () => api.post(`/bookings/${b.id}/reject`))} loading={busy === `rej-${b.id}`}>
                        Decline
                      </Button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {tab === 'map' && (
        <section className="grid grid-cols-1 gap-4 max-md:gap-2 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="h-[60vh] overflow-hidden sheet-flush rounded-3xl border border-line bg-white">
            <BaseMap center={job.location} zoom={13} scrollWheel>
              <VenuePin position={job.location} label={user.business?.name} />
              {travellers.map((b) => {
                const p = posOf(b);
                if (!p) return null;
                return (
                  <span key={b.id}>
                    {b.route && b.status === 'on_the_way' && <RouteLine points={b.route.points} dashed color="#6B66B8" />}
                    <PersonPin position={p} name={b.worker!.name} live={b.status === 'on_the_way'} eta={b.status === 'on_the_way' && etaOf(b) != null ? `${etaOf(b)} min${b.travelMode && TRAVEL_BY[b.travelMode] ? ` ${TRAVEL_BY[b.travelMode]}` : ''}` : b.status === 'arrived' ? 'here' : undefined} />
                  </span>
                );
              })}
              <FitBounds points={[job.location, ...travellers.map(posOf)]} deps={`${travellers.length}`} maxZoom={15} />
            </BaseMap>
          </div>
          <div className="space-y-3">
            {travellers.length === 0 && (
              <Empty
                icon={<Navigation className="h-7 w-7" />}
                title="No one is travelling yet"
                body="Workers appear here as soon as they start their journey. Shifts starting soon show live ETAs."
              />
            )}
            {travellers.map((b) => (
              <div key={b.id} className="flex items-center gap-3 sheet rounded-2xl border border-line bg-white p-3">
                <Avatar name={b.worker!.name} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{b.worker!.name}</div>
                  {b.group && <div className="text-xs text-slate-500">Group with {listNames(b.group.mates.map((m) => m.name))}</div>}
                  <div className="text-sm text-slate-600">{b.status === 'arrived' ? 'At the venue, waiting for the code' : `${fmtKm(live[b.id]?.distanceKm ?? b.distanceLeftKm)} away`}</div>
                  {b.travelMode && (
                    <div className="mt-1.5">
                      <TravelTag mode={b.travelMode} stage={b.status === 'arrived' ? 'arrived' : 'travelling'} />
                    </div>
                  )}
                </div>
                {b.status === 'on_the_way' && (
                  <div className="text-right">
                    <div className="num font-display text-xl font-bold">{etaOf(b) ?? '…'}</div>
                    <div className="text-xs text-slate-500">min</div>
                  </div>
                )}
              </div>
            ))}
            {team
              .filter((b) => b.status === 'checked_in')
              .map((b) => (
                <div key={b.id} className="flex items-center gap-3 sheet rounded-2xl bg-mehendi-50 p-3 text-sm">
                  <Clock className="h-4 w-4 text-mehendi-600" />
                  <span className="flex-1">
                    <span className="font-semibold">{b.worker!.name}</span> working since {timeFmt(b.checkInAt!)}
                  </span>
                </div>
              ))}
          </div>
        </section>
      )}

      <Modal open={payAll} onClose={() => setPayAll(false)} title="Finish the shift now?">
        <p className="text-sm text-slate-600">
          It is planned until {timeFmt(job.endAt)}. Paying now ends it for {working.length} worker{working.length > 1 ? 's' : ''} and sends {inr(toPay)}. This cannot be undone.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setPayAll(false)}>
            Not yet
          </Button>
          <Button variant="success" loading={busy === 'close'} onClick={closeShift}>
            Pay {inr(toPay)}
          </Button>
        </div>
      </Modal>

      <Modal open={!!dropFor} onClose={() => setDropId(null)} title={dropFor ? `Remove ${dropFor.worker?.name}?` : ''}>
        <p className="text-sm text-slate-600">
          {dropFor?.ifCancelled
            ? `${dropFor.status === 'arrived' ? 'They have reached the venue' : dropFor.status === 'on_the_way' ? 'They are already on the way' : `The shift starts in under ${meta.rules.employerCancel.noticeHours} hours`}, so they are paid ${inr(dropFor.ifCancelled)}. It comes out of the wage set aside for them, and the rest goes back to your wallet.`
            : 'The wage and our fee set aside for them go back to your wallet. Removing workers often lowers your rating with workers.'}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setDropId(null)}>
            Keep them
          </Button>
          <Button
            variant="danger"
            loading={busy === 'drop'}
            onClick={() =>
              dropFor &&
              act('drop', async () => {
                await api.post(`/bookings/${dropFor.id}/cancel`, { reason: 'Plans changed', agreed: dropFor.ifCancelled || 0 });
                setDropId(null);
              }, 'Worker removed')
            }
          >
            {dropFor?.ifCancelled ? `Remove and pay ${inr(dropFor.ifCancelled)}` : 'Remove'}
          </Button>
        </div>
      </Modal>

      <Modal open={cancelJobOpen} onClose={() => setCancelJobOpen(false)} title="Cancel this whole shift?">
        <p className="text-sm text-slate-600">
          {cancelCost
            ? `Everyone is told straight away. It starts in under ${meta.rules.employerCancel.noticeHours} hours, so you pay:`
            : 'Everyone is told straight away. The wages and our fees set aside go back to your wallet.'}
        </p>
        {cancelCost > 0 && (
          <>
            <dl className="mt-3 space-y-2 rounded-2xl bg-mist p-4 text-sm">
              {(
                [
                  ['arrived', 'reached the venue'],
                  ['on_the_way', 'on the way'],
                  ['confirmed', 'not started yet'],
                ] as const
              ).map(([status, words]) => {
                const them = team.filter((b) => b.status === status && b.ifCancelled);
                if (!them.length) return null;
                return (
                  <div key={status} className="flex justify-between gap-4">
                    <dt className="text-slate-700">
                      {them.length === 1 ? `${them[0].worker?.name}, ${words}` : `${them.length} workers ${words}, ${inr(them[0].ifCancelled!)} each`}
                    </dt>
                    <dd className="num font-semibold">{inr(them.reduce((sum, b) => sum + b.ifCancelled!, 0))}</dd>
                  </div>
                );
              })}
              <div className="flex justify-between gap-4 border-t border-line pt-2 font-bold">
                <dt>Paid to workers</dt>
                <dd className="num">{inr(cancelCost)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-slate-600">It comes out of the wages set aside. The rest goes back to your wallet.</p>
          </>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setCancelJobOpen(false)}>
            Keep the shift
          </Button>
          <Button
            variant="danger"
            loading={busy === 'cancel'}
            onClick={() =>
              act('cancel', async () => {
                await api.post(`/jobs/${job.id}/cancel`, { agreed: cancelCost });
                setCancelJobOpen(false);
              }, 'Shift cancelled')
            }
          >
            {cancelCost ? `Cancel and pay ${inr(cancelCost)}` : 'Cancel shift'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function WorkerLine({ b, eta }: { b: Booking; eta?: number }) {
  const w = b.worker!;
  switch (b.status) {
    case 'on_the_way':
      return (
        <span className="font-semibold text-neel-600">
          On the way, {eta != null ? `${eta} min away` : 'ETA updating'}
          {b.distanceLeftKm != null ? ` (${fmtKm(b.distanceLeftKm)})` : ''}
        </span>
      );
    case 'arrived':
      return <span className="font-semibold text-mehendi-600">At the venue. Give them the code, or check them in here.</span>;
    case 'checked_in':
      return (
        <span className="font-semibold text-mehendi-600">
          Working since {timeFmt(b.checkInAt!)}
          {b.late ? `, ${b.lateMinutes} min late` : ', on time'}
        </span>
      );
    case 'completed':
      return <span>Shift completed</span>;
    case 'no_show':
      return <span className="text-sindoor-600">Did not show up. Replacement search was started.</span>;
    default:
      return (
        <span>
          {w.rating.count ? `${w.rating.avg.toFixed(1)}★, ` : ''}
          {w.reliability}% reliable, {w.completed} shifts{b.distanceKm > 0 ? `, ${fmtKm(b.distanceKm)} away` : ''}
        </span>
      );
  }
}

function DispatchPanel({ d, job, now, onAddMoney }: { d: DispatchState; job: Job; now: number; onAddMoney?: () => void }) {
  const searching = d.status === 'searching';
  const ringRadius = d.rings[d.ring] ?? d.radiusKm;
  return (
    <section className={clsx('overflow-hidden sheet-flush rounded-3xl border', searching ? 'border-sindoor-200 bg-white' : d.status === 'matched' ? 'border-mehendi-200 bg-white' : 'border-line bg-white')}>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="relative h-72 lg:h-auto lg:min-h-[320px]">
          <BaseMap center={job.location} zoom={12} scrollWheel={false}>
            <Rings center={job.location} radiiKm={d.rings} activeIndex={d.ring} />
            <VenuePin position={job.location} />
            {d.offers
              .filter((o) => o.lat != null && o.lng != null)
              .map((o) => (
                <Dot key={o.workerId} position={{ lat: o.lat!, lng: o.lng! }} color={o.status === 'accepted' ? '#1F8A5B' : o.status === 'declined' || o.status === 'expired' ? '#9CA3AF' : '#D93B30'} title={`${o.name}, ${o.status}`} />
              ))}
            <FitBounds points={[job.location]} deps={`ring-${d.ring}`} maxZoom={ringRadius <= 3 ? 13 : ringRadius <= 6 ? 12 : ringRadius <= 12 ? 11 : 10} />
          </BaseMap>
        </div>
        <div className="p-5">
          <div className="flex items-center gap-2">
            <Radar className={clsx('h-5 w-5', searching ? 'animate-spin text-sindoor-500 [animation-duration:3s]' : 'text-mehendi-500')} />
            <h2 className="text-lg font-bold">{searching ? 'Finding a replacement' : d.status === 'matched' ? 'Replacement found' : d.status === 'failed' ? 'No one available right now' : d.status === 'paused' ? 'Search paused' : 'Search stopped'}</h2>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {searching
              ? `Round ${d.ring + 1} of ${d.rings.length}: offering this shift to online workers within ${ringRadius} km, with a ${inr(d.bonus)} urgent bonus on top of the pay.`
              : d.status === 'matched'
                ? `${d.matched.map((m) => m.name).join(', ')} accepted in ${Math.max(1, Math.round(((d.matched[d.matched.length - 1]?.at || now) - d.startedAt) / 1000))} seconds.`
                : d.status === 'paused'
                  ? `There is not enough money in your wallet for one more worker. Please add ${inr(d.short || 0)} and the search carries on.`
                  : 'We have added sorry credit to your wallet. You can try again or raise the pay.'}
          </p>
          {d.status === 'paused' && onAddMoney && (
            <Button size="sm" className="mt-3" onClick={onAddMoney}>
              Add money and search again
            </Button>
          )}
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            <MiniStat label="Notified" value={d.notified} />
            <MiniStat label="Deciding" value={d.pending} />
            <MiniStat label="Declined" value={d.declined} />
            <MiniStat label="Found" value={`${d.matched.length}/${d.needed}`} good={d.matched.length > 0} />
          </div>
          <ol className="mt-4 max-h-40 space-y-1.5 overflow-y-auto text-sm" aria-live="polite">
            {[...d.log].reverse().map((l, i) => (
              <li key={i} className="flex gap-2">
                <span className="num shrink-0 text-xs text-slate-400">{timeFmt(l.at)}</span>
                <span>{l.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function MiniStat({ label, value, good }: { label: string; value: number | string; good?: boolean }) {
  return (
    <div className="rounded-xl bg-mist px-2 py-2">
      <div className={clsx('num font-display text-xl font-bold', good && 'text-mehendi-600')}>{value}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </div>
  );
}
