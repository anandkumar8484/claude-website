import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, MapPin, Navigation, Zap } from 'lucide-react';
import { useUI, toast } from '../store/ui';
import { useAuth } from '../store/auth';
import { api, errMsg } from '../lib/api';
import { useNow, fmtKm } from '../lib/geo';
import { inr, timeFmt, dateLabel } from '../lib/format';
import { Button } from './ui';
import { CategoryIcon } from '../lib/categories';
import { workLine } from '../lib/work';
import type { Booking } from '../lib/types';

// The urgent-shift request: same pattern as a ride request popping up for a
// captain. A countdown, the pay with the urgent bonus, distance and ETA.
export function OfferModal() {
  const offer = useUI((s) => s.offer);
  const setOffer = useUI((s) => s.setOffer);
  const meta = useAuth((s) => s.meta);
  const now = useNow(200);
  const nav = useNavigate();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);

  const total = (meta?.rules.dispatch.offerSeconds || 25) * 1000;
  const left = offer ? Math.max(0, offer.expiresAt - now) : 0;

  useEffect(() => {
    if (offer && left <= 0) {
      setOffer(null);
      toast({ title: 'Urgent offer expired', body: 'Stay online to get the next one.', tone: 'neutral' });
    }
  }, [offer, left, setOffer]);

  if (!offer) return null;
  const frac = left / total;
  const R = 26;
  const C = 2 * Math.PI * R;

  const accept = async () => {
    setBusy('accept');
    try {
      const { booking } = await api.post<{ booking: Booking }>(`/dispatch/${offer.dispatchId}/accept`);
      setOffer(null);
      toast({ title: 'Shift is yours', body: 'Start your journey now. The employer can see you coming.', tone: 'green' });
      nav(`/w/shifts/${booking.id}`);
    } catch (e) {
      setOffer(null);
      toast({ title: 'Could not accept', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };
  const decline = async () => {
    setBusy('decline');
    await api.post(`/dispatch/${offer.dispatchId}/decline`).catch(() => {});
    setOffer(null);
    setBusy(null);
  };

  return (
    <div className="fixed inset-0 z-[1300] flex items-end justify-center bg-ink/60 p-3 sm:items-center" role="alertdialog" aria-label="Urgent shift offer">
      <div className="w-full max-w-md animate-pop overflow-hidden rounded-3xl bg-white shadow-lift">
        <div className="flex items-center justify-between bg-sindoor-500 px-5 py-4 text-white">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-semibold text-sindoor-50">
              <Zap className="h-4 w-4" aria-hidden />
              Urgent shift near you
            </div>
            <div className="mt-0.5 font-display text-[34px] font-extrabold leading-none">{inr(offer.job.pay + offer.bonus)}</div>
            <div className="mt-1 text-sm text-sindoor-50">includes {inr(offer.bonus)} urgent bonus</div>
          </div>
          <svg width="64" height="64" viewBox="0 0 64 64" aria-label={`${Math.ceil(left / 1000)} seconds left`}>
            <circle cx="32" cy="32" r={R} stroke="rgba(255,255,255,.25)" strokeWidth="5" fill="none" />
            <circle cx="32" cy="32" r={R} stroke="#fff" strokeWidth="5" fill="none" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} strokeLinecap="round" transform="rotate(-90 32 32)" />
            <text x="32" y="38" textAnchor="middle" className="fill-white font-display text-[18px] font-bold">
              {Math.ceil(left / 1000)}
            </text>
          </svg>
        </div>
        <div className="space-y-3 p-5">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-neel-50 text-neel-600">
              <CategoryIcon id={offer.job.category} className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold leading-snug">{offer.job.title}</h2>
              <p className="text-sm text-slate-600">{offer.job.employerName}</p>
            </div>
          </div>
          {workLine(offer.job) && (
            <p className="text-sm">
              <span className="font-semibold">Work:</span> {workLine(offer.job)}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-mist p-3">
              <div className="flex items-center gap-1 text-slate-500">
                <Navigation className="h-3.5 w-3.5" aria-hidden />
                Distance
              </div>
              <div className="mt-0.5 font-semibold">
                {fmtKm(offer.distanceKm)}
                {offer.etaMin ? `, about ${offer.etaMin} min` : ''}
              </div>
            </div>
            <div className="rounded-xl bg-mist p-3">
              <div className="flex items-center gap-1 text-slate-500">
                <Clock className="h-3.5 w-3.5" aria-hidden />
                Starts
              </div>
              <div className="mt-0.5 font-semibold">
                {dateLabel(offer.job.startAt)}, {timeFmt(offer.job.startAt)}
              </div>
            </div>
          </div>
          <p className="flex items-start gap-1.5 text-sm text-slate-600">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            {offer.job.address}
          </p>
          <p className="text-xs text-slate-500">First worker to accept gets the shift. Accepting means you leave now; cancelling later counts as a last-minute cancellation.</p>
          <div className="grid grid-cols-[1fr_2fr] gap-2 pt-1">
            <Button variant="outline" size="lg" onClick={decline} loading={busy === 'decline'}>
              Skip
            </Button>
            <Button variant="success" size="lg" onClick={accept} loading={busy === 'accept'}>
              Accept shift
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
