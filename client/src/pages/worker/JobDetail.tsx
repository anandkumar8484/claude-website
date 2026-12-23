import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Check, ChevronLeft, Clock, Gift, Lock, MapPin, Shirt, ShieldCheck, UserCheck, Users, Zap, CheckCircle2 } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { useSocketEvent } from '../../lib/socket';
import { fetchRoute, haversineKm, useNow, fmtKm } from '../../lib/geo';
import { inr, whenLabel, STATUS_LABEL, STATUS_TONE, clock, relTime, timeFmt } from '../../lib/format';
import { crewText } from '../../lib/work';
import { bookLabel, useBook } from '../../lib/book';
import { ActionBar, Badge, Button, PageLoader, RatingInline, Stars, Avatar } from '../../components/ui';
import { GenderPick } from '../../components/GenderPick';
import { BringFriends, InviteFriend } from '../../components/InviteFriend';
import { BaseMap, VenuePin, PersonPin, RouteLine, FitBounds } from '../../components/MapView';
import { TravelPlanner } from '../../components/TravelPlanner';
import { CategoryIcon } from '../../lib/categories';
import type { Booking, Gender, Job, Me, PublicUser, RouteInfo } from '../../lib/types';

export default function JobDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const friendCode = params.get('friend') || undefined;
  const user = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const meta = useAuth((s) => s.meta)!;
  const nav = useNavigate();
  const now = useNow(1000);
  const [job, setJob] = useState<Job | null>(null);
  const [employer, setEmployer] = useState<PublicUser | null>(null);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [note, setNote] = useState('');
  const [bring, setBring] = useState(0);
  const [mine, setMine] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { book, busy: booking } = useBook(() => load());

  const load = async () => {
    try {
      const r = await api.get<{ job: Job; employer: PublicUser }>(`/jobs/${id}${friendCode ? `?friend=${encodeURIComponent(friendCode)}` : ''}`);
      setJob(r.job);
      setEmployer(r.employer);
      // someone still waiting for a yes can already send the link to the friends they chose
      const mb = r.job.myBooking;
      setMine(mb && mb.status === 'applied' ? (await api.get<{ booking: Booking }>(`/bookings/${mb.id}`)).booking : null);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  useEffect(() => {
    load();
    // one-tap booking switches on once the ID check passes, so load again then
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user.verified]);
  useSocketEvent<{ jobId: string }>('booking:update', (b) => {
    if (b.jobId === id) load();
  });

  const origin = user.location || user.home;
  useEffect(() => {
    if (job && origin) fetchRoute(origin, job.location).then(setRoute);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id]);

  if (err) return <p className="rounded-2xl bg-white p-6">{err}</p>;
  if (!job) return <PageLoader />;

  const withdraw = async () => {
    if (!job.myBooking) return;
    setBusy(true);
    try {
      await api.post(`/bookings/${job.myBooking.id}/cancel`, { reason: 'other' });
      toast({ title: 'Application withdrawn', tone: 'neutral' });
      load();
    } catch (e) {
      toast({ title: 'Could not withdraw', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  const saveGender = async (gender: Gender) => {
    setBusy(true);
    try {
      const { user: u } = await api.patch<{ user: Me }>('/me', { profile: { gender } });
      setUser(u);
      await load();
    } catch (e) {
      toast({ title: 'Could not save that', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  const mb = job.myBooking;
  const crew = crewText(job.split);
  const invite = !mb && job.friendInvite;
  const room = job.friendRoom || 0;
  const friends = Math.min(bring, room); // spots can fill up while they are reading
  const lockedLeft = job.locked ? Math.max(0, (job.earlyAccessUntil - now) / 1000) : 0;
  const straightKm = haversineKm(origin, job.location);
  const perHour = Math.round(job.pay / job.hours);

  let cta: React.ReactNode;
  // the same main action, repeated in the bar at the bottom of a phone screen
  let bar: React.ReactNode = null;
  let ask: React.ReactNode = null; // friends, asked right above that button
  if (mb && ['confirmed', 'on_the_way', 'arrived', 'checked_in', 'completed'].includes(mb.status)) {
    cta = (
      <Link to={`/w/shifts/${mb.id}`} className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-neel-600 px-5 font-bold text-white hover:bg-neel-700">
        Open your shift
      </Link>
    );
    bar = cta;
  } else if (mb && ['applied', 'standby'].includes(mb.status)) {
    cta = (
      <div className="space-y-2">
        <div className="flex items-center gap-2 rounded-xl bg-haldi-50 px-4 py-3 text-sm font-semibold text-haldi-600">
          <CheckCircle2 className="h-4 w-4" />
          {mb.status === 'standby' ? 'You are on standby. You move up if someone drops out.' : 'Applied. Waiting for the employer.'}
        </div>
        <Button variant="outline" className="w-full" onClick={withdraw} loading={busy}>
          Withdraw application
        </Button>
        {mine && <InviteFriend b={mine} onChange={setMine} />}
      </div>
    );
  } else if (mb && mb.status === 'rejected') {
    cta = <div className="rounded-xl bg-mist px-4 py-3 text-sm font-semibold text-slate-600">The employer picked other workers for this shift.</div>;
  } else if (job.locked && lockedLeft > 0) {
    cta = (
      <div className="space-y-2">
        <Button size="lg" className="w-full" disabled>
          <Lock className="h-4 w-4" />
          Opens for you in {clock(lockedLeft)}
        </Button>
        <p className="text-center text-xs text-slate-500">Gold and Platinum workers get first pick of new shifts. Keep your reliability high to get there.</p>
      </div>
    );
  } else if (job.clash) {
    cta = <div className="rounded-xl bg-mist px-4 py-3 text-sm font-semibold text-slate-600">You already have a shift at this time. Pick one that starts later, or cancel the other one first.</div>;
  } else if (job.fits === false) {
    cta = <div className="rounded-xl bg-mist px-4 py-3 text-sm font-semibold text-slate-600">The business asked for {job.split?.male ? 'men' : 'women'} for this shift.</div>;
  } else if (job.needsGender) {
    cta = (
      <div className="space-y-2">
        <p className="text-sm font-semibold">This shift has separate spots for men and women. You are:</p>
        <GenderPick label="You are" onChange={saveGender} disabled={busy} />
        <p className="text-xs text-slate-500">Asked once. The business sees it, and you can change it in your profile.</p>
      </div>
    );
  } else {
    const main = (
      <Button size="lg" className="w-full" onClick={() => book(job, { note, friendCode, friends })} loading={booking === job.id} disabled={user.trust?.suspended}>
        {{ Book: 'Book this shift', Apply: 'Apply for this shift', Waitlist: 'Join the waitlist' }[bookLabel(job)]}
      </Button>
    );
    bar = main;
    if (room > 0) ask = <BringFriends max={room} value={friends} onChange={setBring} compact />;
    cta = (
      <div className="space-y-2">
        {!job.bookable && (
          <textarea className="field min-h-[72px] resize-none text-sm" placeholder="Add a note for the business (optional): experience, when you can reach" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        )}
        {room > 0 && <BringFriends max={room} value={friends} onChange={setBring} />}
        {main}
        <p className="text-center text-xs text-slate-500">
          {job.bookable
            ? `No approval needed. Wrong tap? Undo it free for ${meta.rules.undoMinutes} minutes.`
            : job.slotsLeft <= 0
              ? 'You move up if someone drops out.'
              : !user.verified
                ? 'Your ID check is still running. Once it passes, you book in one tap.'
                : (user.reliability ?? 0) < meta.rules.instantBook.minReliability
                  ? `You book in one tap once your reliability is ${meta.rules.instantBook.minReliability} or more.`
                  : 'The business says yes to each worker for this shift.'}
        </p>
      </div>
    );
  }

  return (
    <div className="pb-6">
      <button onClick={() => nav(-1)} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-ink">
        <ChevronLeft className="h-4 w-4" />
        Back
      </button>

      {invite && invite.full && (
        <p className="mb-4 flex items-start gap-2 sheet rounded-2xl bg-haldi-50 p-4 text-sm text-haldi-600" role="status">
          <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            {invite.full === 'spots' ? (
              <>
                <span className="font-bold">The spots are all taken, so you cannot join {invite.name} on this shift.</span> You can find another shift near you.
              </>
            ) : (
              <>
                <span className="font-bold">Everyone {invite.name} chose to bring has already booked.</span> {job.slotsLeft > 0 ? 'You can still book this shift on your own.' : 'No spots are left on this shift now.'}
              </>
            )}
          </span>
        </p>
      )}
      {invite && !invite.full && (
        <p className="mb-4 flex items-start gap-2 sheet rounded-2xl bg-mehendi-50 p-4 text-sm text-mehendi-600" role="status">
          <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            <span className="font-bold">{invite.name} wants you to come along.</span> {invite.heldUntil > now ? `A spot is kept for you until ${timeFmt(invite.heldUntil)}. ` : ''}Read what the work is, then book your own spot.
          </span>
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 max-md:gap-2 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <section className="sheet-flush ticket ticket-stack overflow-hidden" style={{ ['--notch' as string]: '#F3F4F8' }}>
            <div className="min-w-0 p-5 max-md:px-4 md:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neel">
                  <CategoryIcon id={job.category} className="h-3.5 w-3.5" />
                  {meta.categories.find((c) => c.id === job.category)?.name}
                </Badge>
                {job.urgent && job.status === 'open' && (
                  <Badge tone="red">
                    <Zap className="h-3 w-3" />
                    Urgent
                  </Badge>
                )}
                {job.bookable && !mb && <Badge tone="green">Book in one tap</Badge>}
                {job.invited && !mb && <Badge tone="green">{job.employer?.name} asked you back</Badge>}
                {mb && <Badge tone={STATUS_TONE[mb.status]}>{STATUS_LABEL[mb.status]}</Badge>}
              </div>
              <h1 className="mt-3 text-2xl font-extrabold leading-tight md:text-3xl">{job.title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-slate-600">
                <span className="font-semibold text-ink">{job.employer?.name}</span>
                {job.employer?.verified && <BadgeCheck className="h-4 w-4 text-neel-500" aria-label="Verified" />}
                <RatingInline rating={job.employer?.rating} />
              </div>
              <ul className="mt-4 space-y-2 text-[15px]">
                <li className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-slate-400" />
                  {whenLabel(job.startAt, job.endAt)} ({job.hours} h)
                </li>
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>
                    {job.address}
                    {Number.isFinite(straightKm) && <span className="text-slate-500"> ({fmtKm(straightKm)} from you)</span>}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-slate-400" />
                  <span>
                    {job.slotsLeft > 0 ? `${job.slotsLeft} of ${job.slots} spots left` : 'All spots filled, waitlist open'}
                    {job.applied > 0 && <span className="text-slate-500">, {job.applied} applied</span>}
                  </span>
                </li>
                {crew && (
                  <li className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-slate-400" />
                    {job.split!.male && job.split!.female ? `The business wants ${crew}` : crew}
                  </li>
                )}
              </ul>
            </div>
            <div className="ticket-stub flex w-[120px] flex-col items-center justify-center bg-haldi-50 px-2 text-center sm:w-[150px]">
              <div className="num font-display text-3xl font-extrabold">{inr(job.pay + (mb?.bonus || 0))}</div>
              <div className="text-xs text-slate-600">per shift</div>
              <div className="mt-2 rounded-full bg-white px-2 py-0.5 text-xs font-semibold">{inr(perHour)}/hour</div>
              <div className="mt-2 text-[11px] text-mehendi-600">You keep 100%</div>
            </div>
          </section>

          <section className="sheet rounded-2xl border border-line bg-white p-5">
            <h2 className="text-lg font-bold">What you will do</h2>
            {job.tasks.length > 0 && (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {job.tasks.map((t) => (
                  <li key={t} className="flex items-start gap-2 text-[15px] font-medium">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-mehendi-500" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            )}
            {job.description && <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-slate-700">{job.description}</p>}
            {!job.tasks.length && !job.description && <p className="mt-2 text-[15px] text-slate-700">The business has not written the details. Ask them in the chat once you book.</p>}
            <div className="mt-5 grid gap-5 sm:grid-cols-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold">
                  <ShieldCheck className="h-4 w-4 text-neel-500" />
                  Requirements
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {job.requirements.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold">
                  <Gift className="h-4 w-4 text-mehendi-500" />
                  Perks
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {job.perks.length ? job.perks.map((r) => <li key={r}>{r}</li>) : <li className="text-slate-500">None listed</li>}
                </ul>
              </div>
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold">
                  <Shirt className="h-4 w-4 text-haldi-500" />
                  Dress code
                </h3>
                <p className="mt-2 text-sm text-slate-700">{job.dressCode || 'Neat and clean clothes'}</p>
              </div>
            </div>
          </section>

          <section className="overflow-hidden sheet-flush rounded-2xl border border-line bg-white">
            <div className="h-64 md:h-80">
              <BaseMap center={job.location} zoom={13}>
                <VenuePin position={job.location} label={job.employer?.name} />
                {origin && <PersonPin position={origin} name={user.name} me />}
                {route && <RouteLine points={route.points} />}
                <FitBounds points={[job.location, origin]} />
              </BaseMap>
            </div>
            <div className="p-5 max-md:px-4">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-lg font-bold">Getting there</h2>
                {route && (
                  <span className="text-sm text-slate-600">
                    {fmtKm(route.distanceKm)} by road, about {route.durationMin} min
                  </span>
                )}
              </div>
              {Number.isFinite(straightKm) && <TravelPlanner distanceKm={straightKm} startAt={job.startAt} from={origin} to={job.location} jobId={job.id} booking={mb} />}
            </div>
          </section>

          {employer && (
            <section className="sheet rounded-2xl border border-line bg-white p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold">What workers say about {employer.businessName}</h2>
                <RatingInline rating={employer.rating} />
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {employer.businessType}, {employer.hired} shifts completed
                {employer.cancellations ? `, ${employer.cancellations} late cancellations` : ', no late cancellations'}
              </p>
              <ul className="mt-4 space-y-3">
                {(employer.reviews || []).slice(0, 3).map((r, i) => (
                  <li key={i} className="flex gap-3">
                    <Avatar name={r.byName} size={32} />
                    <div>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold">{r.byName}</span>
                        <Stars value={r.stars} size={12} />
                        <span className="text-xs text-slate-500">{relTime(r.at)}</span>
                      </div>
                      {r.text && <p className="text-sm text-slate-700">{r.text}</p>}
                    </div>
                  </li>
                ))}
                {!employer.reviews?.length && <li className="text-sm text-slate-500">No written reviews yet.</li>}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <div className="sticky top-6 space-y-4">
            <div className="sheet rounded-2xl border border-line bg-white p-5">
              <div className="mb-4 flex items-baseline justify-between">
                <span className="text-sm text-slate-600">You earn</span>
                <span className="num font-display text-3xl font-extrabold">{inr(job.pay + (mb?.bonus || 0))}</span>
              </div>
              {cta}
              <p className="mt-3 text-xs text-slate-500">The business locks your wage when you book. You get all of it in your wallet when the shift ends, and can send it to your UPI from there.</p>
            </div>
            <div className="sheet rounded-2xl border border-line bg-white p-5">
              <h2 className="font-bold">If you need to cancel</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {meta.rules.cancellation.map((r) => (
                  <li key={r.id} className="flex justify-between gap-3">
                    <span className="text-slate-600">{r.label.replace(/ \(.*\)/, '')}</span>
                    <span className="num shrink-0 font-semibold">
                      {r.fine ? inr(r.fine) : 'No fine'}
                      {r.reliability ? `, ${r.reliability}` : ''}
                    </span>
                  </li>
                ))}
                <li className="flex justify-between gap-3 text-sindoor-600">
                  <span>No-show</span>
                  <span className="num font-semibold">
                    {inr(meta.rules.noShow.fine)}, {meta.rules.noShow.reliability}
                  </span>
                </li>
              </ul>
              <h2 className="mt-5 font-bold">If the business cancels late</h2>
              <p className="mt-1 text-sm text-slate-600">In the last {meta.rules.employerCancel.noticeHours} hours before the start, it pays you:</p>
              <ul className="mt-2 space-y-2 text-sm">
                {(
                  [
                    ['Before you set off', 0],
                    ['Once you are on the way', meta.rules.employerCancel.onTheWay],
                    ['Once you reach the venue', meta.rules.employerCancel.arrived],
                  ] as [string, number][]
                ).map(([when, share]) => (
                  <li key={when} className="flex justify-between gap-3">
                    <span className="text-slate-600">{when}</span>
                    <span className="num shrink-0 font-semibold">{inr(Math.max(meta.rules.employerCancel.compensation, Math.round(job.pay * share)))}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      </div>
      {bar && (
        <ActionBar top={ask}>
          <div className="shrink-0">
            <div className="text-xs text-slate-500">You earn</div>
            <div className="num font-display text-2xl font-extrabold leading-tight">{inr(job.pay + (mb?.bonus || 0))}</div>
          </div>
          <div className="min-w-0 flex-1">{bar}</div>
        </ActionBar>
      )}
    </div>
  );
}
