import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Bell, BadgeCheck, CheckCircle2, GraduationCap, LogOut, ShieldAlert, ChevronDown } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/ui';
import { inr, relTime, validMobile } from '../../lib/format';
import { Avatar, Button, ReliabilityMeter, Stars, TierBadge, Toggle } from '../../components/ui';
import { GenderPick } from '../../components/GenderPick';
import { CATEGORY_ICON } from '../../lib/categories';
import type { Me } from '../../lib/types';

const PENALTY_LABEL: Record<string, string> = {
  free: 'Cancelled early',
  late: 'Cancelled 6 to 24 hours before',
  short: 'Cancelled 2 to 6 hours before',
  last_minute: 'Cancelled less than 2 hours before',
  no_show: 'Did not show up',
  late_arrival: 'Arrived late',
};

export default function WorkerProfile() {
  const user = useAuth((s) => s.user)!;
  const meta = useAuth((s) => s.meta)!;
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const nav = useNavigate();
  const [skills, setSkills] = useState<string[]>(user.profile?.skills || []);
  const [upi, setUpi] = useState(user.profile?.upi || '');
  const [emergency, setEmergency] = useState(user.profile?.emergencyContact || '');
  const [gender, setGender] = useState(user.profile?.gender || null);
  const [radius, setRadius] = useState(user.profile?.radiusKm || 10);
  const [alerts, setAlerts] = useState(user.alerts || { enabled: true, categories: user.profile?.skills || [], radiusKm: 15, minPay: 0 });
  const [busy, setBusy] = useState(false);
  // on a phone the long lists stay short until asked for
  const [allLevels, setAllLevels] = useState(false);
  const [allSkills, setAllSkills] = useState(false);
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');

  const save = async () => {
    if (upi && !/^[\w.-]+@[\w]+$/.test(upi)) {
      toast({ title: 'Check your UPI ID', body: 'It looks like name@bank, for example rahul.v@okaxis.', tone: 'red' });
      return;
    }
    if (!gender) {
      toast({ title: 'Choose Man, Woman or Other', body: 'It is under Your details.', tone: 'red' });
      return;
    }
    setBusy(true);
    try {
      const { user: u } = await api.patch<{ user: Me }>('/me', { profile: { skills, upi, radiusKm: radius, emergencyContact: emergency, gender }, alerts });
      setUser(u);
      toast({ title: 'Profile saved', tone: 'green' });
    } catch (e) {
      toast({ title: 'Could not save', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  const askPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const p = await Notification.requestPermission();
    setPerm(p);
    if (p === 'granted') new Notification('ShiftSathi alerts are on', { body: 'You will hear about new shifts near you, even when this tab is in the background.' });
  };

  const t = user.trust;
  const progress = t?.progress;
  const tiers = [...meta.tiers].reverse();

  return (
    <div className="-mt-2 space-y-4 md:mt-0 sm:space-y-6">
      <section className="flex items-start gap-4 sheet rounded-3xl border border-line bg-white p-5 sm:items-center sm:gap-5 sm:p-6">
        <Avatar name={user.name} size={64} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="text-xl font-extrabold leading-tight sm:text-2xl">{user.name}</h1>
            {user.verified && <BadgeCheck className="h-5 w-5 text-neel-500" aria-label="ID verified" />}
            <TierBadge tier={user.tier} />
          </div>
          <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-sm">
            <Stars value={user.rating.avg || 0} />
            <span className="font-semibold">{user.rating.count ? user.rating.avg.toFixed(1) : 'No ratings yet'}</span>
            {user.rating.count > 0 && <span className="text-slate-500">({user.rating.count})</span>}
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            {user.city}, <span className="whitespace-nowrap">{user.phone}</span>
          </p>
          {user.student && user.college && (
            <p className="mt-0.5 flex items-start gap-1.5 text-sm text-slate-600">
              <GraduationCap className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {user.college}
            </p>
          )}
        </div>
        {/* phones have Sign out in the bar at the top */}
        <Button
          variant="outline"
          className="max-sm:hidden"
          onClick={async () => {
            await logout();
            nav('/');
          }}
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>
      </section>

      <div className="tiles grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        <Stat label="Shifts done" value={String(user.completed ?? 0)} />
        <Stat label="On time" value={user.onTimeRate != null ? `${user.onTimeRate}%` : 'New'} />
        <Stat label="Earned" value={inr(t?.earned)} />
        <Stat label="Strikes" value={`${t?.strikes ?? 0} of ${t?.strikeLimit ?? 3}`} warn={!!t?.strikes} />
      </div>

      <section className="sheet rounded-3xl border border-line bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 className="text-lg font-bold">Your trust score</h2>
          <span className="text-sm text-slate-600">Better scores get more work and first pick of shifts</span>
        </div>
        <div className="mt-4 max-w-xl">
          <ReliabilityMeter value={user.reliability ?? 80} />
        </div>
        {progress?.next && (
          <p className="mt-4 text-sm">
            <span className="font-semibold">To reach {progress.next}:</span> {progress.needs.join(', ')}.
          </p>
        )}
        <button onClick={() => setAllLevels(!allLevels)} aria-expanded={allLevels} className="mt-2 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-neel-600 sm:hidden">
          {allLevels ? 'Hide the levels' : 'See what each level gives you'}
          <ChevronDown className={clsx('h-4 w-4 transition', allLevels && 'rotate-180')} aria-hidden />
        </button>
        <ol className={clsx('mt-2 gap-3 sm:mt-5 sm:grid sm:grid-cols-4', allLevels ? 'grid' : 'hidden')}>
          {tiers.map((tr) => {
            const reached = tiers.findIndex((x) => x.id === user.tier) >= tiers.findIndex((x) => x.id === tr.id);
            return (
              <li key={tr.id} className={clsx('rounded-2xl border p-4', tr.id === user.tier ? 'border-haldi-400 bg-haldi-50' : 'border-line')}>
                <div className="flex items-center justify-between">
                  <TierBadge tier={tr.id} />
                  {reached && <CheckCircle2 className="h-4 w-4 text-mehendi-500" aria-label="Reached" />}
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  {tr.minShifts ? `${tr.minShifts}+ shifts, ${tr.minRating}★, ${tr.minReliability}+ reliability` : 'Where everyone starts'}
                </p>
                <ul className="mt-2 space-y-1 text-xs">
                  {tr.perks.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="sheet rounded-3xl border border-line bg-white p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ShieldAlert className="h-5 w-5 text-sindoor-500" />
          Penalties
        </h2>
        {t?.penalties.length ? (
          <ul className="mt-3 divide-y divide-line">
            {t.penalties.map((p, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span>
                  {PENALTY_LABEL[p.kind] || p.kind}
                  <span className="text-slate-500">, {relTime(p.at)}</span>
                </span>
                <span className="num font-semibold text-sindoor-600">
                  {p.fine ? `${inr(p.fine)}, ` : ''}
                  {p.reliability} reliability{p.strike ? ', strike' : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-600">A clean record. Keep showing up on time and you will climb tiers quickly.</p>
        )}
        <p className={clsx('mt-3 text-xs text-slate-500', !t?.penalties.length && 'max-sm:hidden')}>
          Strikes expire after {meta.rules.strikeWindowDays} days. {meta.rules.strikesToSuspend} strikes pause your account for {meta.rules.suspensionDays} days.
        </p>
      </section>

      <section className="space-y-5 sheet rounded-3xl border border-line bg-white p-5 sm:p-6">
        <h2 className="text-lg font-bold">Your details</h2>
        <div>
          <div className="label">You are</div>
          <GenderPick label="You are" value={gender} onChange={setGender} />
          <p className="mt-1.5 text-xs text-slate-500">The business sees this when you book or apply.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="upi">
              UPI ID
            </label>
            <input id="upi" className="field" value={upi} onChange={(e) => setUpi(e.target.value.trim())} placeholder="name@bank" />
          </div>
          <div>
            <label className="label" htmlFor="emergency">
              Emergency contact
            </label>
            <input id="emergency" className="field" inputMode="numeric" value={emergency} onChange={(e) => setEmergency(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="Used only if you press SOS" />
            {emergency && !validMobile(emergency) && <p className="mt-1 text-sm text-sindoor-600">Enter the full 10-digit mobile number, or SOS cannot text it.</p>}
          </div>
        </div>
      </section>

      <section className="space-y-5 sheet rounded-3xl border border-line bg-white p-5 sm:p-6">
        <h2 className="text-lg font-bold">Work you want</h2>
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <div className="label !mb-0">Kinds of work</div>
            <button onClick={() => setAllSkills(!allSkills)} aria-expanded={allSkills} className="min-h-9 px-1 text-sm font-semibold text-neel-600 sm:hidden">
              {allSkills ? 'Done' : skills.length ? 'Change' : 'Choose'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {meta.categories.map((c) => {
              const Icon = CATEGORY_ICON[c.id];
              const on = skills.includes(c.id);
              return (
                <button key={c.id} onClick={() => setSkills(on ? skills.filter((s) => s !== c.id) : [...skills, c.id])} className={clsx('chip', on && 'chip-on', !on && !allSkills && 'max-sm:!hidden')} aria-pressed={on}>
                  {Icon && <Icon className="h-4 w-4" aria-hidden />}
                  {c.short}
                </button>
              );
            })}
          </div>
        </div>
        <div className="sm:max-w-md">
          <label className="label" htmlFor="radius">
            How far you will travel: {radius} km
          </label>
          <input id="radius" type="range" min={2} max={50} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="w-full accent-neel-600" />
        </div>
      </section>

      <section className="space-y-4 sheet rounded-3xl border border-line bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Bell className="h-5 w-5 text-neel-500" />
              New shift alerts
            </h2>
            <p className="text-sm text-slate-600">Get a notification the moment a matching shift is posted near you.</p>
          </div>
          <Toggle checked={alerts.enabled} onChange={(v) => setAlerts({ ...alerts, enabled: v })} label="New shift alerts" />
        </div>
        {alerts.enabled && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ar">
                Alert me within {alerts.radiusKm} km
              </label>
              <input id="ar" type="range" min={1} max={50} value={alerts.radiusKm} onChange={(e) => setAlerts({ ...alerts, radiusKm: Number(e.target.value) })} className="w-full accent-neel-600" />
            </div>
            <div>
              <label className="label" htmlFor="mp">
                Only if the shift pays at least
              </label>
              <select id="mp" className="field" value={alerts.minPay} onChange={(e) => setAlerts({ ...alerts, minPay: Number(e.target.value) })}>
                {[0, 300, 400, 500, 700, 1000].map((v) => (
                  <option key={v} value={v}>
                    {v ? inr(v) : 'Any pay'}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-mist p-4 text-sm sm:flex-row sm:items-center">
          <span className="sm:flex-1">
            {perm === 'granted' ? 'Browser notifications are on for this device.' : perm === 'denied' ? 'Browser notifications are blocked. Allow them in your browser settings for this site.' : 'Turn on browser notifications so alerts reach you even when this tab is in the background.'}
          </span>
          {perm === 'default' && (
            <Button size="sm" variant="outline" onClick={askPermission}>
              Turn on notifications
            </Button>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" className="max-sm:w-full" onClick={save} loading={busy}>
          Save my profile
        </Button>
        <Link to="/notifications" className="font-semibold text-neel-600 hover:underline">
          See all alerts
        </Link>
      </div>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-3.5 sm:p-4">
      <div className="text-sm text-slate-500">{label}</div>
      <div className={clsx('num mt-1 font-display text-2xl font-bold', warn && 'text-sindoor-500')}>{value}</div>
    </div>
  );
}
