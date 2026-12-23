import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { ChevronLeft, LocateFixed, ShieldCheck } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useAuth, homeFor, nextPath } from '../store/auth';
import { toast } from '../store/ui';
import { useGeolocation } from '../lib/geo';
import { inr, validMobile } from '../lib/format';
import { taskLine } from '../lib/work';
import { Button, Logo, Toggle } from '../components/ui';
import { GenderPick } from '../components/GenderPick';
import { BaseMap, ClickToPick, FitBounds, VenuePin } from '../components/MapView';
import { CATEGORY_ICON } from '../lib/categories';
import type { Gender, LatLng, Me } from '../lib/types';

const LANGS = ['Hindi', 'English', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Gujarati', 'Punjabi', 'Urdu', 'Odia'];
const BUSINESS_TYPES = ['Banquet hall', 'Caterer', 'Event company', 'Retail shop', 'Wholesale shop', 'Salon', 'Garage', 'Restaurant', 'Warehouse', 'Coaching centre', 'Other'];

const UPI = /^[\w.-]+@[\w]+$/;

export default function Onboarding() {
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const nav = useNavigate();
  const [params] = useSearchParams();
  const geo = useGeolocation();
  const isWorker = user.role === 'worker';
  const steps = isWorker ? ['About you', 'Where you work and get paid'] : ['Your business', 'Where workers should come'];
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [f, setF] = useState({
    name: '',
    age: '',
    gender: null as Gender | null,
    student: true,
    college: '',
    skills: [] as string[],
    languages: ['Hindi'] as string[],
    city: '',
    home: null as LatLng | null,
    radiusKm: 10,
    idType: 'Aadhaar (DigiLocker)',
    upi: '',
    emergencyContact: '',
    businessName: '',
    businessType: 'Banquet hall',
    categories: [] as string[],
    address: '',
    gstin: '',
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const toggleIn = (k: 'skills' | 'languages' | 'categories', v: string) => set(k, f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v]);

  const useMyLocation = async () => {
    const p = await geo.request();
    if (p) {
      set('home', p);
      toast({ title: 'Location set', body: 'Tap the map if the pin is not quite right.', tone: 'green' });
    }
  };

  const valid = () => {
    if (isWorker) {
      if (step === 0) return f.name.trim().length > 1 && Number(f.age) >= meta.rules.minAge && !!f.gender && f.skills.length > 0;
      if (step === 1) return (!!f.home || !!f.city) && (!f.upi || UPI.test(f.upi));
    } else {
      if (step === 0) return f.name.trim().length > 1 && f.businessName.trim().length > 1 && f.categories.length > 0;
      if (step === 1) return (!!f.home || !!f.city) && f.address.trim().length > 3;
    }
    return true;
  };

  const hint = () => {
    if (isWorker && step === 0 && f.age && Number(f.age) < meta.rules.minAge) return `You must be ${meta.rules.minAge} or older to take shifts.`;
    // only when it is the one thing left, so nobody wonders why the button is off
    if (isWorker && step === 0 && !f.gender && f.name.trim().length > 1 && Number(f.age) >= meta.rules.minAge && f.skills.length > 0) return 'Choose Man, Woman or Other to continue.';
    if (isWorker && step === 1 && f.upi && !UPI.test(f.upi)) return 'A UPI ID looks like name@bank.';
    return null;
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = isWorker
        ? { name: f.name, age: Number(f.age), gender: f.gender, student: f.student, college: f.college, skills: f.skills, languages: f.languages, city: f.city, home: f.home, radiusKm: f.radiusKm, idType: f.idType, upi: f.upi, emergencyContact: f.emergencyContact }
        : { name: f.name, businessName: f.businessName, businessType: f.businessType, categories: f.categories, city: f.city, home: f.home, address: f.address, gstin: f.gstin };
      const { user: u } = await api.put<{ user: Me }>('/me/onboarding', body);
      setUser(u);
      nav(nextPath(params) || (isWorker ? homeFor('worker') : '/e/post'), { replace: true });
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
      <div className="mx-auto max-w-3xl px-4 md:px-5 py-8">
        <ol className="mb-8 flex gap-2" aria-label="Progress">
          {steps.map((s, i) => (
            <li key={s} className="flex-1">
              <div className={clsx('h-1.5 rounded-full', i <= step ? 'bg-neel-600' : 'bg-line')} />
              <div className={clsx('mt-2 hidden text-xs font-semibold sm:block', i === step ? 'text-ink' : 'text-slate-500')}>{s}</div>
            </li>
          ))}
        </ol>

        <div className="sheet rounded-3xl bg-white p-6 md:p-8">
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
              <div className="sm:col-span-2">
                <span className="label">You are</span>
                <GenderPick label="You are" value={f.gender} onChange={(g) => set('gender', g)} />
                <p className="mt-1.5 text-xs text-slate-500">The business sees this when you book or apply.</p>
              </div>
              {f.student && (
                <label className="sm:col-span-2">
                  <span className="label">College or institute (optional)</span>
                  <input className="field" value={f.college} onChange={(e) => set('college', e.target.value)} placeholder="Delhi University, B.Com 2nd year" />
                </label>
              )}
              <div className="sm:col-span-2">
                <span className="label">What work do you want?</span>
                <div className="flex flex-wrap gap-2">
                  {meta.categories.map((c) => {
                    const Icon = CATEGORY_ICON[c.id];
                    const on = f.skills.includes(c.id);
                    return (
                      <button key={c.id} type="button" onClick={() => toggleIn('skills', c.id)} className={clsx('chip', on && 'chip-on')} aria-pressed={on}>
                        {Icon && <Icon className="h-4 w-4" aria-hidden />}
                        {c.short}
                      </button>
                    );
                  })}
                </div>
                {f.skills.length > 0 && (
                  <ul className="mt-3 space-y-1.5 rounded-xl bg-mist p-3 text-sm text-slate-600" aria-label="What this work is">
                    {meta.categories
                      .filter((c) => f.skills.includes(c.id))
                      .map((c) => (
                        <li key={c.id}>
                          <span className="font-semibold text-ink">{c.short}:</span> {taskLine(c.tasks).toLowerCase().replace('excel', 'Excel')}.
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {step === 1 && (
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
                <div className="h-56 overflow-hidden rounded-2xl border border-line">
                  <BaseMap center={mapCenter} zoom={f.home ? 14 : cityObj ? 12 : 5}>
                    <ClickToPick onPick={(p) => set('home', p)} />
                    {f.home && <VenuePin position={f.home} />}
                    <FitBounds points={[f.home || (cityObj ? mapCenter : null)]} maxZoom={14} />
                  </BaseMap>
                </div>
              </div>
              {isWorker ? (
                <>
                  <label className="block">
                    <span className="label">UPI ID, to take out your pay (optional)</span>
                    <input className="field" value={f.upi} onChange={(e) => set('upi', e.target.value.trim())} placeholder="yourname@okaxis" />
                    <span className="mt-1 block text-sm text-slate-600">Your pay lands in your ShiftSathi wallet. You send it to this UPI ID when you like. You can add it later.</span>
                  </label>
                  <div>
                    <span className="label">ID to check</span>
                    <div className="flex flex-wrap gap-2">
                      {['Aadhaar (DigiLocker)', 'College ID card', 'PAN card'].map((t) => (
                        <button key={t} type="button" className={clsx('chip', f.idType === t && 'chip-on')} onClick={() => set('idType', t)} aria-pressed={f.idType === t}>
                          {t}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 flex items-start gap-1.5 text-sm text-slate-600">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-neel-600" aria-hidden />
                      Businesses see a “Verified” badge, never your ID number. In this demo the check passes by itself.
                    </p>
                  </div>
                  <details>
                    <summary className="cursor-pointer text-sm font-semibold text-neel-600">Travel distance, languages, emergency contact (optional)</summary>
                    <div className="mt-4 space-y-5">
                      <label className="block">
                        <span className="label flex justify-between">
                          How far will you travel for a shift?
                          <span className="num text-ink">{f.radiusKm} km</span>
                        </span>
                        <input type="range" min={2} max={30} value={f.radiusKm} onChange={(e) => set('radiusKm', Number(e.target.value))} className="w-full accent-neel-600" />
                      </label>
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
                      <label className="block">
                        <span className="label">Emergency contact number</span>
                        <input className="field" inputMode="numeric" value={f.emergencyContact} onChange={(e) => set('emergencyContact', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="Used only if you press SOS during a shift" />
                        {f.emergencyContact && !validMobile(f.emergencyContact) && <span className="mt-1 block text-sm text-sindoor-600">Enter the full 10-digit mobile number, or SOS cannot text it.</span>}
                      </label>
                    </div>
                  </details>
                  <div className="rounded-2xl bg-haldi-50 p-4 text-sm">
                    <div className="font-bold">Three rules to know</div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5">
                      <li>Cannot make it? Cancel 24 hours before and it is free.</li>
                      <li>
                        Not coming and not telling anyone costs {inr(meta.rules.noShow.fine)}, {Math.abs(meta.rules.noShow.reliability)} reliability points and a strike.
                      </li>
                      <li>Running late? Message the business in the app and keep your location on.</li>
                    </ul>
                  </div>
                </>
              ) : (
                <label className="block">
                  <span className="label">GSTIN (optional, for the verified badge)</span>
                  <input className="field uppercase" value={f.gstin} onChange={(e) => set('gstin', e.target.value)} maxLength={15} placeholder="07ABCDE1234F1Z5" />
                </label>
              )}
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
              <div className="sm:col-span-2">
                <span className="label">What staff do you hire?</span>
                <div className="flex flex-wrap gap-2">
                  {meta.categories.map((c) => {
                    const Icon = CATEGORY_ICON[c.id];
                    const on = f.categories.includes(c.id);
                    return (
                      <button key={c.id} type="button" onClick={() => toggleIn('categories', c.id)} className={clsx('chip', on && 'chip-on')} aria-pressed={on}>
                        {Icon && <Icon className="h-4 w-4" aria-hidden />}
                        {c.short}
                      </button>
                    );
                  })}
                </div>
              </div>
              <p className="rounded-xl bg-mehendi-50 px-4 py-3 text-sm text-mehendi-600 sm:col-span-2">You get a ₹1,000 welcome credit towards wages for your first shifts.</p>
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
              {step === steps.length - 1 ? (isWorker ? 'Check my ID and start' : 'Post my first shift') : 'Continue'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
