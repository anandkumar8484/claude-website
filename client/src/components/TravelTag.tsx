import { Bike, Bus, Car, Footprints, Navigation } from 'lucide-react';
import { TRAVEL_BY } from '../lib/geo';

// One icon per way of travelling, shared by the worker's picker and the business's views
export const TRAVEL_ICONS: Record<string, typeof Bike> = { walk: Footprints, own: Navigation, biketaxi: Bike, auto: Car, transit: Bus };

// "Coming by bike taxi": tells the business how a worker is getting to the shift.
export function TravelTag({ mode, stage }: { mode?: string | null; stage: 'planned' | 'travelling' | 'arrived' }) {
  if (!mode || !TRAVEL_BY[mode]) return null;
  const Icon = TRAVEL_ICONS[mode] || Navigation;
  const verb = stage === 'planned' ? 'Plans to come' : stage === 'arrived' ? 'Came' : 'Coming';
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-neel-50 px-2.5 py-1 text-xs font-semibold text-neel-700">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {verb} {TRAVEL_BY[mode]}
    </span>
  );
}

export const travelStage = (status: string): 'planned' | 'travelling' | 'arrived' | null =>
  status === 'confirmed' ? 'planned' : status === 'on_the_way' ? 'travelling' : status === 'arrived' ? 'arrived' : null;
