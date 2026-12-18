import clsx from 'clsx';
import { Bike, Bus, Car, ExternalLink, Footprints, Navigation, Zap } from 'lucide-react';
import { travelOptions, recommendTravel, gmapsDir } from '../lib/geo';
import { timeFmt } from '../lib/format';
import type { LatLng } from '../lib/types';

const ICONS: Record<string, typeof Bike> = { walk: Footprints, own: Navigation, biketaxi: Bike, auto: Car, transit: Bus };

// "What is the easiest, most reliable way to get there in time?"
export function TravelPlanner({ distanceKm, startAt, from, to, compact }: { distanceKm: number; startAt: number; from?: LatLng | null; to: LatLng; compact?: boolean }) {
  const minsLeft = Math.round((startAt - Date.now()) / 60000);
  const opts = travelOptions(distanceKm);
  const best = recommendTravel(opts, minsLeft);
  const leaveBy = best ? startAt - (best.minutes + 15) * 60000 : null;
  return (
    <div>
      {best && leaveBy && minsLeft > 0 && minsLeft < 24 * 60 && (
        <div className="mb-3 flex items-start gap-3 rounded-xl bg-haldi-50 p-3">
          <Zap className="mt-0.5 h-4 w-4 shrink-0 text-haldi-600" />
          <p className="text-sm">
            <span className="font-bold">Leave by {timeFmt(leaveBy)}</span> and take a {best.label.toLowerCase()} ({best.minutes} min, {best.fare}) to reach 15 minutes early.
          </p>
        </div>
      )}
      <ul className={clsx('grid gap-2', !compact && 'sm:grid-cols-2')}>
        {opts.map((o) => {
          const Icon = ICONS[o.id] || Navigation;
          const isBest = best?.id === o.id;
          return (
            <li key={o.id} className={clsx('flex items-center gap-3 rounded-xl border px-3 py-2.5', isBest ? 'border-haldi-400 bg-white' : 'border-line bg-white')}>
              <Icon className={clsx('h-5 w-5 shrink-0', isBest ? 'text-haldi-600' : 'text-slate-400')} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">
                  {o.label}
                  {isBest && <span className="ml-1.5 text-xs font-bold text-haldi-600">Best value</span>}
                </div>
                <div className="text-xs text-slate-500">{o.note}</div>
              </div>
              <div className="text-right">
                <div className="num text-sm font-bold">{o.minutes} min</div>
                <div className="text-xs text-slate-500">{o.fare}</div>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
        <a href={gmapsDir(from, to, 'driving')} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-neel-600 hover:underline">
          Directions in Google Maps
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <a href={gmapsDir(from, to, 'transit')} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-neel-600 hover:underline">
          Bus and metro route
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}
