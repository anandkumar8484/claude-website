import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, ExternalLink, Navigation, Zap } from 'lucide-react';
import { travelOptions, recommendTravel, gmapsDir, useTravelChoice, TRAVEL_PHRASE, TRAVEL_MAPS_MODE, type TravelBooking } from '../lib/geo';
import { timeFmt } from '../lib/format';
import { TRAVEL_ICONS } from './TravelTag';
import type { LatLng } from '../lib/types';

interface Props {
  distanceKm: number;
  startAt: number;
  from?: LatLng | null;
  to: LatLng;
  compact?: boolean;
  /** Remembers the pick for this shift on this device */
  jobId?: string;
  /** Controlled use, when the page also needs the pick (live shift screen) */
  value?: string | null;
  onChange?: (id: string) => void;
  /** The worker's booking for this shift; once confirmed, the pick is shared with the business */
  booking?: TravelBooking;
}

// "How will you get there?" Every option can be picked. The suggested one is
// the cheapest that still gets the worker there 15 minutes early.
export function TravelPlanner({ distanceKm, startAt, from, to, compact, jobId, value, onChange, booking }: Props) {
  const [stored, setStored] = useTravelChoice(value === undefined ? jobId : undefined, value === undefined ? booking : undefined);
  const minsLeft = Math.round((startAt - Date.now()) / 60000);
  const opts = travelOptions(distanceKm);
  const suggested = recommendTravel(opts, minsLeft);
  const picked = value !== undefined ? value : stored;
  const chosen = opts.find((o) => o.id === picked) || suggested;
  const choose = (id: string) => (onChange ? onChange(id) : setStored(id));
  const leaveBy = chosen ? startAt - (chosen.minutes + 15) * 60000 : null;
  const tooSlow = chosen && minsLeft > 0 && chosen.minutes > minsLeft;
  const faster = tooSlow ? [...opts].sort((a, b) => a.minutes - b.minutes)[0] : null;
  const showPlan = chosen && leaveBy && minsLeft > 0 && minsLeft < 24 * 60;

  return (
    <div>
      {showPlan &&
        (tooSlow ? (
          <div className="mb-3 flex items-start gap-3 rounded-xl bg-sindoor-50 p-3 text-sindoor-600" role="status">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="text-sm">
              <span className="font-bold">
                {chosen.label} takes about {chosen.minutes} min, but the shift starts in {minsLeft} min.
              </span>{' '}
              {faster && faster.id !== chosen.id ? `${faster.label} is quicker at ${faster.minutes} min.` : 'Leave now and tell the business you may be late.'}
            </p>
          </div>
        ) : (
          <div className="mb-3 flex items-start gap-3 rounded-xl bg-haldi-50 p-3" role="status">
            <Zap className="mt-0.5 h-4 w-4 shrink-0 text-haldi-600" />
            <p className="text-sm">
              <span className="font-bold">Leave by {timeFmt(leaveBy!)}</span> and {TRAVEL_PHRASE[chosen.id] || chosen.label.toLowerCase()} ({chosen.minutes} min, {chosen.fare}) to reach 15 minutes early.
            </p>
          </div>
        ))}

      <p id="travel-pick" className="mb-2 text-sm font-semibold text-slate-600">
        How will you get there? Tap one to choose.
      </p>
      <div role="radiogroup" aria-labelledby="travel-pick" className={clsx('grid gap-2', !compact && 'xl:grid-cols-2')}>
        {opts.map((o) => {
          const Icon = TRAVEL_ICONS[o.id] || Navigation;
          const on = chosen?.id === o.id;
          const isSuggested = suggested?.id === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => choose(o.id)}
              className={clsx(
                'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neel-300',
                on ? 'border-neel-500 bg-neel-50 ring-1 ring-neel-500' : 'border-line bg-white hover:border-neel-200 hover:bg-mist',
              )}
            >
              <Icon className={clsx('h-5 w-5 shrink-0', on ? 'text-neel-600' : 'text-slate-400')} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {o.label}
                  {isSuggested && <span className="ml-1.5 text-xs font-bold text-haldi-600">Best value</span>}
                </span>
                <span className="block text-xs text-slate-500">{o.note}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap text-right">
                <span className="num block text-sm font-bold">{o.minutes} min</span>
                <span className="block text-xs text-slate-500">{o.fare}</span>
              </span>
              <CheckCircle2 className={clsx('h-5 w-5 shrink-0', on ? 'text-neel-600' : 'text-transparent')} aria-hidden />
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
        <a href={gmapsDir(from, to, TRAVEL_MAPS_MODE[chosen?.id || 'auto'] || 'driving')} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-neel-600 hover:underline">
          Directions in Google Maps
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
        {chosen?.id !== 'transit' && (
          <a href={gmapsDir(from, to, 'transit')} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-neel-600 hover:underline">
            Bus and metro route
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </div>
  );
}
