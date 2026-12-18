import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Check, ChevronLeft, LocateFixed, ShieldCheck } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useAuth, homeFor } from '../store/auth';
import { toast } from '../store/ui';
import { useGeolocation } from '../lib/geo';
import { inr } from '../lib/format';
import { Button, Logo, Toggle } from '../components/ui';
import { BaseMap, ClickToPick, FitBounds, VenuePin } from '../components/MapView';
import { CATEGORY_ICON } from '../lib/categories';
import type { LatLng, Me } from '../lib/types';

const LANGS = ['Hindi', 'English', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Gujarati', 'Punjabi', 'Urdu', 'Odia'];
const BUSINESS_TYPES = ['Banquet hall', 'Caterer', 'Event company', 'Retail shop', 'Wholesale shop', 'Salon', 'Garage', 'Restaurant', 'Warehouse', 'Coaching centre', 'Other'];

export default function Onboarding() {
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const nav = useNavigate();
  const geo = useGeolocation();
  const isWorker = user.role === 'worker';
  const steps = isWorker ? ['About you', 'Work you like', 'Where you work', 'Verify and payouts', 'Quick training'] : ['Your business', 'Location', 'Who you hire'];
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [f, setF] = useState({
    name: '',
    age: '',
    student: true,
    college: '',
    skills: [] as string[],
    languages: ['Hindi'] as string[],
    city: '',
    home: null as LatLng | null,
    radiusKm: 10,
    idType: 'Aadhaar (DigiLocker)',
    idStarted: false,
    upi: '',
    emergencyContact: '',
    businessName: '',
    businessType: 'Banquet hall',
    categories: [] as string[],
    address: '',
    gstin: '',
    quiz: [-1, -1, -1],
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const toggleIn = (k: 'skills' | 'languages' | 'categories', v: string) => set(k, f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v]);

  const quiz = useMemo(
    () => [
      { q: 'You are running late for a confirmed shift. What do you do?', a: ['Just skip it, nobody will notice', 'Message the employer in the app and keep live location on', 'Switch off your phone'], correct: 1 },
      { q: 'When do you get paid for a shift?', a: ['At the end of the month', 'In cash from the contractor', 'As soon as the employer closes the shift, into your ShiftSathi wallet'], correct: 2 },
      { q: 'What happens if you do not show up and do not tell anyone?', a: ['Nothing', `A ${inr(meta.rules.noShow.fine)} fine, ${meta.rules.noShow.reliability} reliability and a strike`, 'You get paid anyway'], correct: 1 },
    ],
    [meta],
  );

  const useMyLocation = async () => {
    const p = await geo.request();
    if (p) {
      set('home', p);
      toast({ title: 'Location set', body: 'Drag the map or tap to fine-tune the pin.', tone: 'green' });
    }
  };

  const valid = () => {
    if (isWorker) {
      if (step === 0) return f.name.trim().length > 1 && Number(f.age) >= meta.rules.minAge && (!f.student || f.college.trim());
      if (step === 1) return f.skills.length > 0;
      if (step === 2) return !!f.home || !!f.city;
      if (step === 3) return f.idStarted && /^[\w.-]+@[\w]+$/.test(f.upi);
      if (step === 4) return f.quiz.every((a, i) => a === quiz[i].correct);
    } else {
      if (step === 0) return f.name.trim().length > 1 && f.businessName.trim().length > 1;
      if (step === 1) return (!!f.home || !!f.city) && f.address.trim().length > 3;
      if (step === 2) return f.categories.length > 0;
    }
    return true;
  };

  const hint = () => {
    if (isWorker && step === 0 && f.age && Number(f.age) < meta.rules.minAge) return `You must be ${meta.rules.minAge} or older to take shifts.`;
    if (isWorker && step === 3 && f.upi && !/^[\w.-]+@[\w]+$/.test(f.upi)) return 'A UPI ID looks like name@bank.';
    if (isWorker && step === 4 && f.quiz.every((a) => a >= 0) && !f.quiz.every((a, i) => a === quiz[i].correct)) return 'One answer is not right yet. Read the options again.';
    return null;
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = isWorker
        ? { name: f.name, age: Number(f.age), student: f.student, college: f.college, skills: f.skills, languages: f.languages, city: f.city, home: f.home, radiusKm: f.radiusKm, idType: f.idType, upi: f.upi, emergencyContact: f.emergencyContact }
        : { name: f.name, businessName: f.businessName, businessType: f.businessType, categories: f.categories, city: f.city, home: f.home, address: f.address, gstin: f.gstin };
      const { user: u } = await api.put<{ user: Me }>('/me/onboarding', body);
      setUser(u);
      nav(isWorker ? homeFor('worker') : '/e/post');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const nextStep = () => (step < steps.length - 1 ? setStep(step + 1) : submit());
  const cityObj = meta.cities.find((c) => c.name === f.city);
  const mapCenter = f.home || (cityObj ? { lat: cityObj.lat, lng: cityObj.lng } : { lat: 22.9, lng: 78.9 });

  return (
    <div className="min-h-screen bg-mist">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Logo />
          <button
            onClick={async () => {
              await logout();
              nav('/');
            }}
            className="text-sm font-semibold text-slate-600 hover:text-ink"
          >
            Sign out
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-5 py-8">
        <ol className="mb-8 flex gap-2" aria-label="Progress">
          {steps.map((s, i) => (
            <li key={s} className="flex-1">
              <div className={clsx('h-1.5 rounded-full', i <= step ? 'bg-neel-600' : 'bg-line')} />
              <div className={clsx('mt-2 hidden text-xs font-semibold sm:block', i === step ? 'text-ink' : 'text-slate-500')}>{s}</div>
            </li>
          ))}
        </ol>

        <div className="rounded-3xl bg-white p-6 md:p-8">
          <h1 className="text-2xl font-extrabold md:text-3xl">{steps[step]}</h1>

          {isWorker && step === 0 && (
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">Full name, as on your ID</span>
                <input className="field" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Rahul Verma" autoFocus />
              </label>
              <label>
                <span className="label">Age</span>
                <input className="field" inputMode="numeric" value={f.age} onChange={(e) => set('age', e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="19" />
              </label>
              <div>
                <span className="label">Are you a student?</span>
                <div className="flex h-[46px] items-center gap-3">
                  <Toggle checked={f.student} onChange={(v) => set('student', v)} label="I am a student" />
                  <span className="text-sm text-slate-600">{f.student ? 'Yes, I study' : 'No'}</span>
                </div>
              </div>
              {f.student && (
                <label className="sm:col-span-2">
                  <span className="label">College or institute</span>
                  <input className="field" value={f.college} onChange={(e) => set('college', e.target.value)} placeholder="Delhi University, B.Com 2nd year" />
                </label>
              )}
            </div>
          )}

          {isWorker && step === 1 && (
            <div className="mt-6 space-y-6">
              <div>
                <span className="label">Pick the kinds of work you want alerts for</span>
                <div className="flex flex-wrap gap-2">
                  {meta.categories.map((c) => {
                    const Icon = CATEGORY_ICON[c.id];
                    const on = f.skills.includes(c.id);
                    return (
                      <button key={c.id} type="button" onClick={() => toggleIn('skills', c.id)} className={clsx('chip', on && 'chip-on')} aria-pressed={on}>
                        {Icon && <Icon className="h-4 w-4" aria-hidden />}
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <span className="label">Languages you speak</span>
                <div className="flex flex-wrap gap-2">
                  {LANGS.map((l) => (
                    <button key={l} type="button" onClick={() => toggleIn('languages', l)} className={clsx('chip', f.languages.includes(l) && 'chip-on')} aria-pressed={f.languages.includes(l)}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {(isWorker ? step === 2 : step === 1) && (
            <div className="mt-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                <label>
                  <span className="label">City</span>
                  <select
                    className="field"
                    value={f.city}
                    onChange={(e) => {
                      set('city', e.target.value);
                      const c = meta.cities.find((x) => x.name === e.target.value);
                      if (c && !f.home) set('home', { lat: c.lat, lng: c.lng });
                    }}
                  >
                    <option value="">Choose your city</option>
                    {meta.cities.map((c) => (
                      <option key={c.name}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <Button variant="outline" onClick={useMyLocation} loading={geo.loading} className="w-full">
                    <LocateFixed className="h-4 w-4" />
                    Use my location
                  </Button>
                </div>
              </div>
              {geo.error && <p className="text-sm text-sindoor-600">{geo.error}</p>}
              {!isWorker && (
                <label className="block">
                  <span className="label">Address workers should come to</span>
                  <input className="field" value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="Plot 12, Main Road, Rajouri Garden" />
                </label>
              )}
              <div>
                <span className="label">{isWorker ? 'Your home or hostel (only used to find shifts near you)' : 'Tap the map to place your entrance pin'}</span>
                <div className="h-72 overflow-hidden rounded-2xl border border-line">
                  <BaseMap center={mapCenter} zoom={f.home ? 14 : cityObj ? 12 : 5}>
                    <ClickToPick onPick={(p) => set('home', p)} />
                    {f.home && <VenuePin position={f.home} />}
                    <FitBounds points={[f.home || (cityObj ? mapCenter : null)]} maxZoom={14} />
                  </BaseMap>
                </div>
              </div>
              {isWorker && (
                <label className="block">
                  <span className="label flex justify-between">
                    How far will you travel for a shift?
                    <span className="num text-ink">{f.radiusKm} km</span>
                  </span>
                  <input type="range" min={2} max={30} value={f.radiusKm} onChange={(e) => set('radiusKm', Number(e.target.value))} className="w-full accent-neel-600" />
                </label>
              )}
            </div>
          )}

          {isWorker && step === 3 && (
            <div className="mt-6 space-y-5">
              <div className="rounded-2xl bg-mist p-5">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-neel-600" />
                  <div className="flex-1">
                    <div className="font-bold">Verify your identity</div>
                    <p className="mt-1 text-sm text-slate-600">Businesses only see a “Verified” badge, never your ID number. In production this runs through DigiLocker.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {['Aadhaar (DigiLocker)', 'College ID card', 'PAN card'].map((t) => (
                        <button key={t} type="button" className={clsx('chip', f.idType === t && 'chip-on')} onClick={() => set('idType', t)}>
                          {t}
                        </button>
                      ))}
                    </div>
                    <Button variant={f.idStarted ? 'success' : 'primary'} className="mt-4" onClick={() => set('idStarted', true)} disabled={f.idStarted}>
                      {f.idStarted ? (
                        <>
                          <Check className="h-4 w-4" />
                          Verification started
                        </>
                      ) : (
                        `Verify with ${f.idType.split(' ')[0]}`
                      )}
                    </Button>
                  </div>
                </div>
              </div>
              <label className="block">
                <span className="label">UPI ID for payouts</span>
                <input className="field" value={f.upi} onChange={(e) => set('upi', e.target.value.trim())} placeholder="yourname@okaxis" />
              </label>
              <label className="block">
                <span className="label">Emergency contact number (optional)</span>
                <input className="field" inputMode="numeric" value={f.emergencyContact} onChange={(e) => set('emergencyContact', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="Shared only if you press SOS during a shift" />
              </label>
            </div>
          )}

          {isWorker && step === 4 && (
            <div className="mt-6 space-y-6">
              <p className="text-slate-600">Three questions so everyone starts with the same rules. Like the training delivery partners do before their first order.</p>
              {quiz.map((q, qi) => (
                <fieldset key={qi}>
                  <legend className="font-bold">{q.q}</legend>
                  <div className="mt-2 grid gap-2">
                    {q.a.map((a, ai) => {
                      const picked = f.quiz[qi] === ai;
                      const right = picked && ai === q.correct;
                      const wrong = picked && ai !== q.correct;
                      return (
                        <button
                          key={ai}
                          type="button"
                          onClick={() => set('quiz', f.quiz.map((x, i) => (i === qi ? ai : x)))}
                          className={clsx('rounded-xl border px-4 py-3 text-left text-[15px] transition', right ? 'border-mehendi-500 bg-mehendi-50' : wrong ? 'border-sindoor-400 bg-sindoor-50' : 'border-line hover:border-neel-300')}
                        >
                          {a}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          )}

          {!isWorker && step === 0 && (
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">Business name</span>
                <input className="field" value={f.businessName} onChange={(e) => set('businessName', e.target.value)} placeholder="Royal Palace Banquet" autoFocus />
              </label>
              <label>
                <span className="label">Type of business</span>
                <select className="field" value={f.businessType} onChange={(e) => set('businessType', e.target.value)}>
                  {BUSINESS_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">Your name</span>
                <input className="field" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Rajesh Malhotra" />
              </label>
            </div>
          )}

          {!isWorker && step === 2 && (
            <div className="mt-6 space-y-5">
              <div>
                <span className="label">What kind of staff do you hire?</span>
                <div className="flex flex-wrap gap-2">
                  {meta.categories.map((c) => {
                    const Icon = CATEGORY_ICON[c.id];
                    const on = f.categories.includes(c.id);
                    return (
                      <button key={c.id} type="button" onClick={() => toggleIn('categories', c.id)} className={clsx('chip', on && 'chip-on')} aria-pressed={on}>
                        {Icon && <Icon className="h-4 w-4" aria-hidden />}
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="block">
                <span className="label">GSTIN (optional, gets you the verified badge faster)</span>
                <input className="field uppercase" value={f.gstin} onChange={(e) => set('gstin', e.target.value)} maxLength={15} placeholder="07ABCDE1234F1Z5" />
              </label>
              <p className="rounded-xl bg-mehendi-50 px-4 py-3 text-sm text-mehendi-600">You get a ₹1,000 welcome credit towards wages for your first shifts.</p>
            </div>
          )}

          {(error || hint()) && <p className="mt-5 text-sm font-medium text-sindoor-600">{error || hint()}</p>}

          <div className="mt-8 flex items-center justify-between gap-3">
            {step > 0 ? (
              <Button variant="ghost" onClick={() => setStep(step - 1)}>
                <ChevronLeft className="h-4 w-4" />
                Back
              </Button>
            ) : (
              <span />
            )}
            <Button size="lg" onClick={nextStep} disabled={!valid()} loading={busy}>
              {step === steps.length - 1 ? (isWorker ? 'Start finding shifts' : 'Create business account') : 'Continue'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
