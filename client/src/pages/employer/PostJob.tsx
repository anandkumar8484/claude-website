import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { ChevronDown, Lightbulb, MapPin, Repeat, Rocket, Siren, Users, Zap } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { addMoney, askForMoney } from '../../lib/money';
import { dateLabel, inr, pct, timeFmt } from '../../lib/format';
import { whoText } from '../../lib/work';
import { ActionBar, Button, Toggle } from '../../components/ui';
import { BaseMap, VenuePin, ClickToPick, FitBounds } from '../../components/MapView';
import { CATEGORY_ICON } from '../../lib/categories';
import type { Booking, Job, LatLng } from '../../lib/types';

const TITLE_IDEAS: Record<string, string[]> = {
  catering: ['Catering staff for wedding reception', 'Buffet counter helper', 'Waiter for corporate lunch'],
  event: ['Decor setup crew', 'Event registration desk', 'Stage and sound helper'],
  retail: ['Shop assistant for festive rush', 'Billing counter helper', 'Stock and display helper'],
  wholesale: ['Loading and unloading helper', 'Godown packing staff', 'Order picking helper'],
  salon: ['Salon helper for wedding season', 'Reception and booking helper', 'Hair wash and cleanup assistant'],
  mechanic: ['Two-wheeler service helper', 'Car wash and detailing helper', 'Tyre shop helper'],
  restaurant: ['Kitchen helper for dinner rush', 'Dishwasher for weekend', 'Table service staff'],
  delivery: ['Local delivery runner', 'Parcel pickup runner', 'Bike delivery for pharmacy'],
  warehouse: ['Packing staff for online orders', 'Inventory counting helper', 'Sorting and labelling helper'],
  tutor: ['Maths tutor for class 8', 'English speaking practice tutor', 'Homework help for class 5'],
  office: ['Data entry operator', 'Front desk helper', 'Survey data entry'],
  promo: ['Flyer distribution near metro', 'Product sampling promoter', 'Store opening promoter'],
  cleaning: ['Post-party venue cleanup', 'Office deep cleaning helper', 'Banquet hall housekeeping'],
  valet: ['Valet driver for wedding', 'Parking attendant for event', 'Valet for restaurant weekend'],
};
const REQ_PRESETS = ['18+ years', 'Basic Hindi or English', 'Can stand for long hours', 'Prior experience preferred', 'Own two-wheeler', 'Valid driving licence', 'Neat appearance'];
const PERK_PRESETS = ['Meal provided', '₹50 travel allowance', 'Drop home after midnight', 'Uniform given', 'Tips allowed', 'Repeat work for good performers'];
const URGENT_WINDOW_MIN = 180;
type Crew = 'any' | 'men' | 'women' | 'mix';

const two = (n: number) => String(n).padStart(2, '0');
function localDate(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
function localTime(ms: number) {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}
const clockText = (hhmm: string) => timeFmt(new Date(`2000-01-01T${hhmm}`).getTime());
// Same weekday and time as last time, on the next date that is still ahead
function nextSameDay(ms: number) {
  const d = new Date(ms);
  while (d.getTime() < Date.now() + 3600000) d.setDate(d.getDate() + 7);
  return d.getTime();
}

interface Suggest {
  hourly: number;
  recommended: number;
  min: number;
  max: number;
  factors: string[];
  outlook: { label: string; level: 'fast' | 'good' | 'slow' | 'poor' } | null;
}

// Three questions: what, when and who, how much. The business answers each one itself, so
// nothing about the shift is a guess. The rest has a sensible answer under "More options".
export default function PostJob() {
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const refresh = useAuth((s) => s.refresh);
  const nav = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  const plan = user.planInfo!;
  const firstCategory = user.business?.categories?.[0] || 'catering';
  const dressFor = (id: string) => meta.categories.find((c) => c.id === id)?.dressCode || '';
  const [category, setCategory] = useState(firstCategory);
  const [title, setTitle] = useState('');
  const [tasks, setTasks] = useState<string[]>([]);
  const [tried, setTried] = useState(false); // pressed Post with something still to fill
  const [description, setDescription] = useState('');
  const [crew, setCrew] = useState<Crew | ''>('');
  const [men, setMen] = useState(2);
  const [friends, setFriends] = useState(true);
  const [date, setDate] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [slots, setSlots] = useState(0);
  const [standby, setStandby] = useState(1);
  const [pay, setPay] = useState<number | ''>('');
  const [loc, setLoc] = useState<LatLng>(user.home || { lat: 28.61, lng: 77.2 });
  const [address, setAddress] = useState(user.business?.address || '');
  const [reqs, setReqs] = useState<string[]>(['18+ years']);
  const [perks, setPerks] = useState<string[]>([]);
  const [dressCode, setDressCode] = useState(dressFor(firstCategory));
  const [instantBook, setInstantBook] = useState(true);
  const [boosted, setBoosted] = useState(false);
  const [urgent, setUrgent] = useState(false);
  const [more, setMore] = useState(!user.business?.address);
  const [again, setAgain] = useState<{ id: string; title: string; crew: number; day: number } | null>(null);
  const [sugg, setSugg] = useState<Suggest | null>(null);
  const [busy, setBusy] = useState(false);

  const cat = meta.categories.find((c) => c.id === category)!;
  const startAt = useMemo(() => new Date(`${date}T${start}`).getTime(), [date, start]);
  const endAt = useMemo(() => {
    let e = new Date(`${date}T${end}`).getTime();
    if (e <= startAt) e += 86400000; // ends after midnight
    return e;
  }, [date, end, startAt]);
  const hours = Math.max(0, (endAt - startAt) / 3600000);

  // one tap for the days most shifts are on
  const days = useMemo(() => {
    const ahead = (n: number) => Date.now() + n * 86400000;
    const weekday = new Date().getDay();
    const all = [ahead(0), ahead(1), ahead((6 - weekday + 7) % 7), ahead((7 - weekday) % 7), ...(again ? [again.day] : [])];
    return [...new Map(all.sort((a, b) => a - b).map((ms) => [localDate(ms), dateLabel(ms)]))];
  }, [again]);

  // "Post again": copy a past shift, all but its date
  useEffect(() => {
    if (!from) return;
    api
      .get<{ job: Job; bookings?: Booking[] }>(`/jobs/${from}`)
      .then(({ job, bookings }) => {
        if (!bookings) return; // not this business's shift
        setCategory(job.category);
        setTitle(job.title);
        setTasks(job.tasks);
        setDescription(job.description);
        setCrew(!job.split ? 'any' : !job.split.female ? 'men' : !job.split.male ? 'women' : 'mix');
        if (job.split) setMen(job.split.male);
        setFriends(job.friends || job.slots < meta.rules.friends.minSlots);
        setStart(localTime(job.startAt));
        setEnd(localTime(job.endAt));
        setSlots(job.slots);
        setStandby(job.standbySlots);
        setPay(job.pay);
        setLoc(job.location);
        setAddress(job.address);
        setReqs(job.requirements);
        setPerks(job.perks);
        setDressCode(job.dressCode);
        setInstantBook(job.instantBook);
        setAgain({ id: job.id, title: job.title, crew: bookings.filter((b) => b.status === 'completed').length, day: nextSameDay(job.startAt) });
      })
      .catch((e) => toast({ title: 'Could not copy that shift', body: errMsg(e), tone: 'red' }));
  }, [from, meta.rules.friends.minSlots]);

  useEffect(() => {
    if (!hours) return setSugg(null);
    const p = new URLSearchParams({ category, city: user.city, hours: String(hours), startAt: String(startAt), pay: String(pay || 0) });
    const t = setTimeout(() => api.get<Suggest>(`/meta/suggest-pay?${p}`).then(setSugg).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [category, hours, startAt, pay, user.city]);

  const pickCategory = (id: string) => {
    setCategory(id);
    setDressCode(dressFor(id));
    setTasks([]);
    setTitle(''); // the title is suggested from the kind of work
  };

  const menN = Math.max(1, Math.min(men, slots - 1));
  const who = crew === 'mix' && slots < 2 ? '' : crew; // one worker cannot be some of each
  const split = who === 'men' ? { male: slots, female: 0 } : who === 'women' ? { male: 0, female: slots } : who === 'mix' ? { male: menN, female: slots - menN } : null;
  const whenText = hours ? `${dateLabel(startAt)}, ${timeFmt(startAt)} to ${timeFmt(endAt)}` : '';
  const pickCrew = (id: Crew) => {
    setCrew(id);
    if (id === 'mix' && slots < 2) setSlots(2);
  };
  const canPair = slots >= meta.rules.friends.minSlots;
  const workMissing = !tasks.length && description.trim().length < 10;
  const payN = Number(pay) || 0;
  const wages = payN * slots;
  const fee = Math.round(payN * plan.feePct) * slots;
  const extras = (boosted ? meta.rules.boostFee : 0) + (urgent ? plan.urgentFee : 0);
  const total = wages + fee + extras;
  const balance = Math.max(0, user.wallet.balance);
  const short = payN && slots ? Math.max(0, total - user.wallet.balance) : 0;
  const minutesAway = Math.round((startAt - Date.now()) / 60000);
  const soon = minutesAway > 0 && minutesAway < URGENT_WINDOW_MIN;
  const problem = !hours ? null : minutesAway <= -5 ? 'That start time has already passed.' : hours > 14 ? 'A shift can be at most 14 hours.' : null;
  const missing = [
    workMissing && { id: 'work', name: 'the work' },
    !date && { id: 'date', name: 'date' },
    !(start && end) && { id: 'time', name: 'time' },
    !slots && { id: 'slots', name: 'workers' },
    !who && { id: 'crew', name: 'men or women' },
    payN < 100 && { id: 'pay', name: 'pay' },
    !address.trim() && { id: 'addr', name: 'address' },
  ].filter((x): x is { id: string; name: string } => !!x);
  const need = (id: string) => tried && missing.some((m) => m.id === id);

  const askMoney = () =>
    addMoney({
      short,
      text: `${balance ? `Your wallet has ${inr(balance)}, but this shift needs ${inr(total)}` : `Your wallet is empty and this shift needs ${inr(total)}`} for ${slots} worker${slots > 1 ? 's' : ''}. Please add ${inr(short)} to post it.`,
      then: { label: urgent ? 'Post and search now' : 'Post the shift', run: () => postNow.current() },
    });
  const submit = async (paid = false) => {
    const first = missing[0]?.id || (problem && 'time');
    if (first) {
      setTried(true);
      if (first === 'addr') setMore(true);
      setTimeout(() => document.getElementById(`ask-${first}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    if (short && !paid) return askMoney();
    setBusy(true);
    try {
      const r = await api.post<{ job: Job; alerted: number; invited: number; dispatchId: string | null }>('/jobs', {
        category,
        title: title || TITLE_IDEAS[category]?.[0],
        tasks,
        description,
        split,
        friends,
        startAt,
        endAt,
        pay: payN,
        slots,
        standbySlots: standby,
        location: loc,
        address,
        requirements: reqs,
        perks,
        dressCode,
        instantBook,
        boosted,
        urgent,
        inviteFrom: again?.id,
      });
      refresh();
      toast({
        title: urgent ? 'Shift posted, urgent search started' : 'Shift posted',
        body: urgent
          ? 'Online workers nearby are getting a countdown offer now.'
          : r.invited
            ? `The ${r.invited} worker${r.invited > 1 ? 's' : ''} from last time ${r.invited > 1 ? 'were' : 'was'} asked first.`
            : 'Matching workers nearby have been told. You get an alert as each spot fills.',
        tone: 'green',
      });
      nav(`/e/jobs/${r.job.id}`);
    } catch (e) {
      if (!askForMoney(e, { label: 'Post the shift', run: () => postNow.current() })) toast({ title: 'Could not post the shift', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  // the "Add money" box carries on from here, with the form as it is by then
  const postNow = useRef(() => {});
  postNow.current = () => submit(true);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const postButton = (
    <Button size="lg" className="w-full" onClick={() => submit()} loading={busy}>
      {urgent ? 'Post and search now' : 'Post shift'}
    </Button>
  );
  const toFill = missing.length > 0 && (
    <p className={clsx('text-sm', tried ? 'font-semibold text-sindoor-600' : 'text-slate-600')} role={tried ? 'alert' : undefined}>
      Still to fill: {missing.map((m) => m.name).join(', ')}
    </p>
  );
  const urgentOption = (
    <Option
      icon={<Siren className="h-5 w-5 text-sindoor-500" />}
      title={`Urgent search${plan.urgentFee ? ` for ${inr(plan.urgentFee)}` : ', free on your plan'}`}
      body={`Online workers nearby get a ${meta.rules.dispatch.offerSeconds}-second offer, from ${meta.rules.dispatch.rings[0]} km out to ${meta.rules.dispatch.rings[meta.rules.dispatch.rings.length - 1]} km, with a bonus that rises each round.`}
      checked={urgent}
      onChange={setUrgent}
    />
  );

  return (
    <div className="pb-8">
      <h1 className="text-3xl font-extrabold">{again ? 'Post it again' : 'Post a shift'}</h1>
      <p className="mt-1 text-slate-600">{again ? 'Everything else is copied from last time. Choose the new date and post.' : 'Fill in the details, so workers know exactly what to do, when to come and who you need.'}</p>

      <div className="mt-6 grid grid-cols-1 gap-6 max-md:gap-2 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {again && (
            <div className="flex items-start gap-3 rounded-2xl bg-mehendi-50 p-4 text-sm">
              <Repeat className="mt-0.5 h-5 w-5 shrink-0 text-mehendi-600" />
              <p>
                <span className="font-bold">{again.title}.</span>{' '}
                {again.crew > 0 ? `The ${again.crew} worker${again.crew > 1 ? 's' : ''} who finished it ${again.crew > 1 ? 'are' : 'is'} asked first, and can book before anyone else.` : 'Nobody finished it last time, so nearby workers are told as usual.'}
              </p>
            </div>
          )}

          <section className="sheet rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">1. What kind of work?</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {meta.categories.map((c) => {
                const Icon = CATEGORY_ICON[c.id];
                return (
                  <button key={c.id} onClick={() => pickCategory(c.id)} className={clsx('chip', category === c.id && 'chip-on')} aria-pressed={category === c.id}>
                    {Icon && <Icon className="h-4 w-4" aria-hidden />}
                    {c.short}
                  </button>
                );
              })}
            </div>
            <div id="ask-work" className="mt-5">
              <div className="label" id="work-label">
                What will they do? Tap all that apply.
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="work-label">
                {[...new Set([...cat.tasks, ...tasks])].map((t) => (
                  <button key={t} onClick={() => toggle(tasks, setTasks, t)} className={clsx('chip', tasks.includes(t) && 'chip-on')} aria-pressed={tasks.includes(t)}>
                    {t}
                  </button>
                ))}
              </div>
              {need('work') && <Missing>Tap at least one, so workers know the work before they book.</Missing>}
              <label className="label mt-4" htmlFor="desc">
                Anything else they should know? (optional)
              </label>
              <textarea id="desc" rows={2} className="field" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="About 400 guests. Ask for Mr Sharma at the back gate." maxLength={1200} />
            </div>
          </section>

          <section className="sheet rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">2. When, and who do you need?</h2>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick dates">
              {days.map(([d, name]) => (
                <button key={d} onClick={() => setDate(d)} className={clsx('chip', date === d && 'chip-on')} aria-pressed={date === d}>
                  {name}
                </button>
              ))}
            </div>
            <div id="ask-time" className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div id="ask-date" className="col-span-2 sm:col-span-1">
                <label className="label" htmlFor="date">
                  Date
                </label>
                <input id="date" type="date" className={clsx('field', need('date') && '!border-sindoor-500')} value={date} min={localDate(Date.now())} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="start">
                  Starts
                </label>
                <input id="start" type="time" className={clsx('field', need('time') && !start && '!border-sindoor-500')} value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="end">
                  Ends
                </label>
                <input id="end" type="time" className={clsx('field', need('time') && !end && '!border-sindoor-500')} value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </div>
            {need('date') || need('time') ? (
              <Missing>{need('date') && need('time') ? 'Choose the date, the start time and the end time.' : need('date') ? 'Choose the date.' : 'Choose the start time and the end time.'}</Missing>
            ) : (
              !!hours && <p className={clsx('mt-2 text-sm', problem ? 'font-semibold text-sindoor-600' : 'text-slate-600')}>{problem || `${whenText}. ${hours.toFixed(1).replace('.0', '')} hour shift.`}</p>
            )}
            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-5">
              <div id="ask-slots">
                <Counter label="Workers needed" value={slots} set={setSlots} min={slots ? 1 : 0} max={50} />
                {need('slots') && <Missing>Say how many.</Missing>}
              </div>
              <div id="ask-crew">
                <div className="label" id="crew-label">
                  Men or women?
                </div>
                <div className="flex flex-wrap gap-1.5 sm:min-h-[44px] sm:items-center" role="radiogroup" aria-labelledby="crew-label">
                  {(
                    [
                      ['any', 'Anyone'],
                      ['men', 'Men'],
                      ['women', 'Women'],
                      ['mix', 'Choose numbers'],
                    ] as [Crew, string][]
                  )
                    .filter(([id]) => id !== 'mix' || slots !== 1)
                    .map(([id, name]) => (
                      <button key={id} role="radio" aria-checked={who === id} onClick={() => pickCrew(id)} className={clsx('chip px-2.5', who === id && 'chip-on', need('crew') && 'border-sindoor-500')}>
                        {name}
                      </button>
                    ))}
                </div>
                {need('crew') && <Missing>Choose who can come.</Missing>}
              </div>
            </div>
            {who === 'mix' && (
              <div className="mt-5 flex flex-wrap gap-x-10 gap-y-4">
                <Counter label="Men" value={menN} set={setMen} min={1} max={slots - 1} />
                <Counter label="Women" value={slots - menN} set={(n) => setMen(slots - n)} min={1} max={slots - 1} />
              </div>
            )}
            {split && (
              <p className="mt-3 text-sm text-slate-600">
                Use this only when the work needs it, like helping in a women's changing room. Indian law asks for equal chances and equal pay for the same work, so the pay stays the same for everyone.
              </p>
            )}
            <div className="mt-5">
              <Counter label="Extra workers on standby" hint="They step in if someone drops out. You pay them only if they work." value={standby} set={setStandby} min={0} max={10} />
            </div>
            {soon && <div className="mt-5">{urgentOption}</div>}
          </section>

          <section className="sheet rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">3. Pay per worker</h2>
            <div id="ask-pay" className="mt-3 flex flex-wrap items-center gap-3">
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-slate-400">₹</span>
                <input
                  className={clsx('field num w-44 pl-9 text-2xl font-bold', need('pay') && '!border-sindoor-500')}
                  inputMode="numeric"
                  value={pay}
                  placeholder={sugg ? String(sugg.recommended) : ''}
                  onChange={(e) => setPay(e.target.value ? Number(e.target.value.replace(/\D/g, '')) : '')}
                  aria-label="Pay per worker in rupees"
                />
              </div>
              {sugg && (
                <div className="flex flex-wrap gap-2">
                  {[sugg.min, sugg.recommended, sugg.max].map((v, i) => (
                    <button key={i} onClick={() => setPay(v)} className={clsx('chip', payN === v && 'chip-on')}>
                      {inr(v)}
                      <span className="text-xs opacity-70">{['Low', 'Suggested', 'Fills fastest'][i]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {need('pay') && <Missing>{sugg ? 'Tap one of these, or type the pay (at least ₹100).' : 'Type the pay, at least ₹100.'}</Missing>}
            {!sugg && !hours && <p className="mt-3 text-sm text-slate-600">Choose the date and time first, and we suggest a fair pay.</p>}
            {sugg && (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-haldi-50 p-4 text-sm">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-haldi-600" />
                <div>
                  <p>
                    We suggest {inr(sugg.recommended)}: about {inr(sugg.hourly)} an hour for {cat.name.toLowerCase()} in {user.city}.{sugg.factors.length ? ` Includes ${sugg.factors.join(', ').toLowerCase()}.` : ''}
                  </p>
                  {sugg.outlook && payN > 0 && (
                    <p className={clsx('mt-1 font-semibold', sugg.outlook.level === 'poor' ? 'text-sindoor-600' : sugg.outlook.level === 'slow' ? 'text-haldi-600' : 'text-mehendi-600')}>
                      At {inr(payN)}: {sugg.outlook.label.toLowerCase()}.
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          <section className="sheet-flush rounded-3xl border border-line bg-white">
            <button onClick={() => setMore(!more)} aria-expanded={more} className="flex w-full items-center gap-3 rounded-3xl p-5 max-md:px-4 text-left md:px-6">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold">More options</h2>
                <p className="flex items-center gap-1.5 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="truncate">{address || 'Add the address'}</span>
                </p>
                <p className="text-sm text-slate-600">
                  {[title || TITLE_IDEAS[category]?.[0], canPair && friends && 'can bring friends'].filter(Boolean).join(', ')}
                </p>
              </div>
              <ChevronDown className={clsx('h-5 w-5 shrink-0 text-slate-500 transition', more && 'rotate-180')} aria-hidden />
            </button>

            {more && (
              <div className="space-y-7 border-t border-line p-5 max-md:px-4 md:p-6">
                {canPair && (
                  <Option
                    icon={<Users className="h-5 w-5 text-neel-500" />}
                    title="Workers can bring friends"
                    body={`A worker can choose up to ${meta.rules.friends.max} friends before booking, while spots are left. You see them as one group. Each books their own spot and is paid separately.`}
                    checked={friends}
                    onChange={setFriends}
                  />
                )}

                <div>
                  <label className="label" htmlFor="title">
                    Shift title
                  </label>
                  <input id="title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={TITLE_IDEAS[category]?.[0]} maxLength={90} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {TITLE_IDEAS[category]?.map((t) => (
                      <button key={t} onClick={() => setTitle(t)} className="rounded-full bg-mist px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-neel-50">
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div id="ask-addr">
                  <label className="label" htmlFor="addr">
                    Address and landmark
                  </label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input id="addr" className="field pl-9" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Building, street, landmark" />
                  </div>
                  {need('addr') && <Missing>Add the address, so workers know where to come.</Missing>}
                  <p className="mb-2 mt-3 text-sm text-slate-600">Tap the map to put the pin on the entrance. Workers use it for directions and check-in.</p>
                  <div className="h-64 overflow-hidden rounded-2xl border border-line">
                    <BaseMap center={loc} zoom={15}>
                      <VenuePin position={loc} />
                      <ClickToPick onPick={setLoc} />
                      <FitBounds points={[loc]} deps={again?.id || 'once'} maxZoom={15} />
                    </BaseMap>
                  </div>
                </div>

                <div>
                  <div className="label">Requirements</div>
                  <div className="flex flex-wrap gap-2">
                    {REQ_PRESETS.map((r) => (
                      <button key={r} onClick={() => toggle(reqs, setReqs, r)} className={clsx('chip', reqs.includes(r) && 'chip-on')} aria-pressed={reqs.includes(r)}>
                        {r}
                      </button>
                    ))}
                  </div>
                  <div className="label mt-4">Perks that attract workers</div>
                  <div className="flex flex-wrap gap-2">
                    {PERK_PRESETS.map((r) => (
                      <button key={r} onClick={() => toggle(perks, setPerks, r)} className={clsx('chip', perks.includes(r) && 'chip-on')} aria-pressed={perks.includes(r)}>
                        {r}
                      </button>
                    ))}
                  </div>
                  <label className="label mt-4" htmlFor="dress">
                    Dress code
                  </label>
                  <input id="dress" className="field" value={dressCode} onChange={(e) => setDressCode(e.target.value)} />
                </div>

                <div className="space-y-4">
                  <Option
                    icon={<Zap className="h-5 w-5 text-mehendi-500" />}
                    title="Let checked workers book in one tap"
                    body={`Workers with a checked ID and ${meta.rules.instantBook.minReliability}+ reliability get the spot without waiting for you. Turn it off to approve each person yourself.`}
                    checked={instantBook}
                    onChange={setInstantBook}
                  />
                  <Option icon={<Rocket className="h-5 w-5 text-neel-500" />} title={`Feature this shift for ${inr(meta.rules.boostFee)}`} body="Shows at the top of the feed with a highlight for 24 hours." checked={boosted} onChange={setBoosted} />
                  {!soon && urgentOption}
                </div>
              </div>
            )}
          </section>
        </div>

        <aside>
          <div className="sticky top-6 space-y-4 sheet rounded-3xl border border-line bg-white p-5">
            <h2 className="text-lg font-bold">Your shift</h2>
            <dl className="space-y-2 text-sm">
              <Row k="Date" v={date ? dateLabel(new Date(`${date}T12:00`).getTime()) : ''} />
              <Row k="Time" v={start && end ? `${clockText(start)} to ${clockText(end)}` : ''} />
              <Row k="Workers" v={slots ? `${slots}${standby ? `, and ${standby} extra on standby` : ''}` : ''} />
              <Row k="Who can come" v={who && slots ? whoText(split) : ''} />
              <Row k="Pay each" v={payN ? inr(payN) : ''} />
            </dl>
            <dl className="space-y-2 border-t border-line pt-4 text-sm">
              {slots > 0 && payN > 0 && <Row k={`Wages, ${slots} × ${inr(payN)}`} v={inr(wages)} />}
              {slots > 0 && payN > 0 && <Row k={`Service fee, ${pct(plan.feePct)} (${plan.name})`} v={inr(fee)} />}
              {boosted && <Row k="Featured boost" v={inr(meta.rules.boostFee)} />}
              {urgent && <Row k="Urgent search" v={plan.urgentFee ? inr(plan.urgentFee) : 'Free'} />}
              <div className={clsx('flex justify-between text-base font-bold', total > 0 && 'border-t border-line pt-2')}>
                <dt>Total if all spots fill</dt>
                <dd className="num">{inr(total)}</dd>
              </div>
            </dl>
            <p className="text-xs text-slate-500">
              {extras ? `${inr(extras)} is charged when you post. ` : 'Nothing is charged now. '}When a worker books, their wage and our fee are set aside in your wallet. The wage is paid when you close the shift. If someone does not come, you get both back.
            </p>
            {short > 0 && (
              <div className="rounded-xl bg-haldi-50 p-3 text-sm">
                <p>
                  {balance ? `Your wallet has ${inr(balance)}.` : 'Your wallet is empty.'} Please add <span className="num font-bold">{inr(short)}</span> to post this shift.
                </p>
                <button onClick={askMoney} className="mt-1 min-h-9 font-bold text-neel-600 underline">
                  Add money
                </button>
              </div>
            )}
            <div className="space-y-2 max-lg:hidden">
              {toFill}
              {postButton}
            </div>
            <p className="text-center text-xs text-slate-500">
              {plan.name} plan: {plan.monthlyPosts > 999 ? 'unlimited posts' : `${plan.monthlyPosts} posts a month`}
            </p>
          </div>
        </aside>
      </div>

      <ActionBar top={toFill}>
        <div className="shrink-0">
          <div className="text-xs text-slate-500">Total if filled</div>
          <div className="num font-display text-2xl font-extrabold leading-tight">{inr(total)}</div>
        </div>
        <div className="min-w-0 flex-1">{postButton}</div>
      </ActionBar>
    </div>
  );
}

/** What is still missing, right where it has to be filled in */
function Missing({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 text-sm font-semibold text-sindoor-600">{children}</p>;
}

function Counter({ label, hint, value, set, min, max }: { label: string; hint?: string; value: number; set: (n: number) => void; min: number; max: number }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="flex items-center gap-3">
        <button onClick={() => set(Math.max(min, value - 1))} className="grid h-11 w-11 place-items-center rounded-xl border border-line text-xl font-bold hover:bg-mist" aria-label={`Fewer ${label.toLowerCase()}`}>
          −
        </button>
        <span className="num w-10 text-center font-display text-2xl font-bold">{value}</span>
        <button onClick={() => set(Math.min(max, value + 1))} className="grid h-11 w-11 place-items-center rounded-xl border border-line text-xl font-bold hover:bg-mist" aria-label={`More ${label.toLowerCase()}`}>
          +
        </button>
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Option({ icon, title, body, checked, onChange }: { icon: React.ReactNode; title: string; body: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={clsx('flex items-start gap-4 rounded-2xl border p-4', checked ? 'border-neel-300 bg-neel-50/50' : 'border-line')}>
      <div className="mt-0.5">{icon}</div>
      <div className="flex-1">
        <div className="font-semibold">{title}</div>
        <p className="text-sm text-slate-600">{body}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-slate-600">{k}</dt>
      <dd className={clsx('num text-right', v ? 'font-semibold' : 'text-slate-400')}>{v || 'Not filled yet'}</dd>
    </div>
  );
}
