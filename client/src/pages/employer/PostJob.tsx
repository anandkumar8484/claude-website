import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Lightbulb, MapPin, Rocket, Siren, Zap } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { inr, pct } from '../../lib/format';
import { Button, Toggle } from '../../components/ui';
import { BaseMap, VenuePin, ClickToPick, FitBounds } from '../../components/MapView';
import { CATEGORY_ICON } from '../../lib/categories';
import type { Job, LatLng } from '../../lib/types';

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

function localDate(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Suggest {
  hourly: number;
  recommended: number;
  min: number;
  max: number;
  factors: string[];
  outlook: { label: string; level: 'fast' | 'good' | 'slow' | 'poor' } | null;
}

export default function PostJob() {
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const refresh = useAuth((s) => s.refresh);
  const nav = useNavigate();
  const plan = user.planInfo!;
  const [category, setCategory] = useState(user.business?.categories?.[0] || 'catering');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(localDate(Date.now() + 86400000));
  const [start, setStart] = useState('18:00');
  const [end, setEnd] = useState('23:30');
  const [slots, setSlots] = useState(4);
  const [standby, setStandby] = useState(1);
  const [pay, setPay] = useState<number | ''>('');
  const [loc, setLoc] = useState<LatLng>(user.home || { lat: 28.61, lng: 77.2 });
  const [address, setAddress] = useState(user.business?.address || '');
  const [reqs, setReqs] = useState<string[]>(['18+ years']);
  const [perks, setPerks] = useState<string[]>([]);
  const [dressCode, setDressCode] = useState('');
  const [instantBook, setInstantBook] = useState(true);
  const [boosted, setBoosted] = useState(false);
  const [urgent, setUrgent] = useState(false);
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

  useEffect(() => {
    if (!hours) return;
    const p = new URLSearchParams({ category, city: user.city, hours: String(hours), startAt: String(startAt), pay: String(pay || 0) });
    const t = setTimeout(() => api.get<Suggest>(`/meta/suggest-pay?${p}`).then(setSugg).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [category, hours, startAt, pay, user.city]);

  useEffect(() => {
    setDressCode(cat.dressCode);
  }, [cat.dressCode]);

  const payN = Number(pay) || sugg?.recommended || 0;
  const wages = payN * slots;
  const fee = Math.round(wages * plan.feePct);
  const extras = (boosted ? meta.rules.boostFee : 0) + (urgent ? plan.urgentFee : 0);
  const total = wages + fee + extras;
  const minutesAway = Math.round((startAt - Date.now()) / 60000);

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ job: Job; alerted: number; dispatchId: string | null }>('/jobs', {
        category,
        title: title || TITLE_IDEAS[category]?.[0],
        description: description || `${title || TITLE_IDEAS[category]?.[0]}. Details will be shared on arrival.`,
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
      });
      refresh();
      toast({
        title: urgent ? 'Shift posted, urgent search started' : 'Shift posted',
        body: urgent ? 'Online workers nearby are getting a countdown offer now.' : `${r.alerted} nearby workers with matching skills were alerted.`,
        tone: 'green',
      });
      nav(`/e/jobs/${r.job.id}`);
    } catch (e) {
      toast({ title: 'Could not post the shift', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="pb-8">
      <h1 className="text-3xl font-extrabold">Post a shift</h1>
      <p className="mt-1 text-slate-600">Most shifts at the suggested pay are filled within two hours.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <section className="rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">What kind of work?</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {meta.categories.map((c) => {
                const Icon = CATEGORY_ICON[c.id];
                return (
                  <button key={c.id} onClick={() => setCategory(c.id)} className={clsx('chip', category === c.id && 'chip-on')} aria-pressed={category === c.id}>
                    {Icon && <Icon className="h-4 w-4" aria-hidden />}
                    {c.short}
                  </button>
                );
              })}
            </div>
            <label className="label mt-5" htmlFor="title">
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
            <label className="label mt-5" htmlFor="desc">
              What will they do?
            </label>
            <textarea id="desc" className="field min-h-[96px]" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Number of guests, tasks, who to report to. Clear details get better workers." maxLength={1200} />
          </section>

          <section className="rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">When, and how many people?</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="date">
                  Date
                </label>
                <input id="date" type="date" className="field" value={date} min={localDate(Date.now())} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="start">
                  Starts
                </label>
                <input id="start" type="time" className="field" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="end">
                  Ends
                </label>
                <input id="end" type="time" className="field" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              {hours.toFixed(1).replace('.0', '')} hour shift{minutesAway < 180 && minutesAway > 0 ? `, starting in ${minutesAway} minutes. Turn on urgent search below to fill it fast.` : ''}
              {minutesAway <= 0 ? '. That time has already passed.' : ''}
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Counter label="Workers needed" value={slots} set={setSlots} min={1} max={50} />
              <Counter label="Standby workers" hint="They step in if someone drops out" value={standby} set={setStandby} min={0} max={10} />
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">Pay per worker</h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-slate-400">₹</span>
                <input
                  className="field num w-44 pl-9 text-2xl font-bold"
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
                    <button key={v} onClick={() => setPay(v)} className={clsx('chip', payN === v && 'chip-on')}>
                      {inr(v)}
                      <span className="text-xs opacity-70">{['Low', 'Suggested', 'Fills fastest'][i]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {sugg && (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-haldi-50 p-4 text-sm">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-haldi-600" />
                <div>
                  <p>
                    Workers in {user.city} earn about <span className="font-bold">{inr(sugg.hourly)} an hour</span> for {cat.name.toLowerCase()}, so {inr(sugg.recommended)} for {hours.toFixed(1).replace('.0', '')} hours.
                    {sugg.factors.length ? ` Includes ${sugg.factors.join(', ').toLowerCase()}.` : ''}
                  </p>
                  {sugg.outlook && (
                    <p className={clsx('mt-1 font-semibold', sugg.outlook.level === 'poor' ? 'text-sindoor-600' : sugg.outlook.level === 'slow' ? 'text-haldi-600' : 'text-mehendi-600')}>
                      At {inr(payN)}: {sugg.outlook.label.toLowerCase()}.
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">Where?</h2>
            <p className="text-sm text-slate-600">Tap the map to put the pin on the exact entrance. Workers use it for directions and check-in.</p>
            <div className="mt-3 h-64 overflow-hidden rounded-2xl border border-line">
              <BaseMap center={loc} zoom={15}>
                <VenuePin position={loc} />
                <ClickToPick onPick={setLoc} />
                <FitBounds points={[loc]} deps="once" maxZoom={15} />
              </BaseMap>
            </div>
            <label className="label mt-4" htmlFor="addr">
              Address and landmark
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input id="addr" className="field pl-9" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Building, street, landmark" />
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">Requirements and perks</h2>
            <div className="label mt-3">Requirements</div>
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
          </section>

          <section className="space-y-4 rounded-3xl border border-line bg-white p-5 md:p-6">
            <h2 className="text-lg font-bold">Hiring options</h2>
            <Option icon={<Zap className="h-5 w-5 text-mehendi-500" />} title="Let top workers book instantly" body="Gold and Platinum workers (85+ reliability, 4.5★+) are confirmed without waiting for you." checked={instantBook} onChange={setInstantBook} />
            <Option
              icon={<Rocket className="h-5 w-5 text-neel-500" />}
              title={`Feature this shift for ${inr(meta.rules.boostFee)}`}
              body="Shows at the top of the feed with a highlight for 24 hours."
              checked={boosted}
              onChange={setBoosted}
            />
            <Option
              icon={<Siren className="h-5 w-5 text-sindoor-500" />}
              title={`Urgent search${plan.urgentFee ? ` for ${inr(plan.urgentFee)}` : ', free on your plan'}`}
              body={`Skips the feed. Online workers nearby get a ${meta.rules.dispatch.offerSeconds}-second offer, widening from ${meta.rules.dispatch.rings[0]} km to ${meta.rules.dispatch.rings[meta.rules.dispatch.rings.length - 1]} km with a bonus that rises each round. Best for shifts starting within a few hours.`}
              checked={urgent}
              onChange={setUrgent}
            />
          </section>
        </div>

        <aside>
          <div className="sticky top-6 space-y-4 rounded-3xl border border-line bg-white p-5">
            <h2 className="text-lg font-bold">Cost summary</h2>
            <dl className="space-y-2 text-sm">
              <Row k={`Wages, ${slots} × ${inr(payN)}`} v={inr(wages)} />
              <Row k={`Service fee, ${pct(plan.feePct)} (${plan.name})`} v={inr(fee)} />
              {boosted && <Row k="Featured boost" v={inr(meta.rules.boostFee)} />}
              {urgent && <Row k="Urgent search" v={plan.urgentFee ? inr(plan.urgentFee) : 'Free'} />}
              <div className="flex justify-between border-t border-line pt-2 text-base font-bold">
                <dt>Total if all spots fill</dt>
                <dd className="num">{inr(total)}</dd>
              </div>
            </dl>
            <p className="text-xs text-slate-500">
              Nothing is charged now. Each worker's wage is held in escrow when you confirm them, and paid out only after you close the shift. Your wallet has {inr(user.wallet.balance)}.
            </p>
            {wages > user.wallet.balance && <p className="rounded-xl bg-haldi-50 p-3 text-xs text-haldi-600">Top up your wallet before confirming everyone, or the last confirmations will be blocked.</p>}
            <Button size="lg" className="w-full" onClick={submit} loading={busy} disabled={hours <= 0 || minutesAway <= -5}>
              {urgent ? 'Post and start urgent search' : 'Post shift'}
            </Button>
            <p className="text-center text-xs text-slate-500">
              {plan.name} plan: {plan.monthlyPosts > 999 ? 'unlimited posts' : `${plan.monthlyPosts} posts a month`}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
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
      <dt className="text-slate-600">{k}</dt>
      <dd className="num font-semibold">{v}</dd>
    </div>
  );
}
