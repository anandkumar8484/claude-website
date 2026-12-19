import { useCallback, useEffect, useState } from 'react';
import type { LatLng, RouteInfo } from './types';
import { api } from './api';

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineKm(a?: LatLng | null, b?: LatLng | null) {
  if (!a || !b) return Infinity;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export const roadKm = (a?: LatLng | null, b?: LatLng | null) => haversineKm(a, b) * 1.35;
export const CITY_SPEED = 22;

export const fmtKm = (km?: number | null) => (km == null || !Number.isFinite(km) ? '' : km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`);

export function lerp(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

export function randomNear(c: LatLng, minKm: number, maxKm: number): LatLng {
  const d = minKm + Math.random() * (maxKm - minKm);
  const br = Math.random() * Math.PI * 2;
  return {
    lat: c.lat + ((d / R) * Math.cos(br) * 180) / Math.PI,
    lng: c.lng + ((d / R) * Math.sin(br) * 180) / Math.PI / Math.cos(rad(c.lat)),
  };
}

export function resample(points: LatLng[], n: number): LatLng[] {
  if (points.length < 2) return points;
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversineKm(points[i - 1], points[i]));
  const total = cum[cum.length - 1] || 1;
  const out: LatLng[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const target = (total * k) / (n - 1);
    while (j < cum.length - 1 && cum[j] < target) j++;
    const seg = cum[j] - cum[j - 1] || 1;
    const t = Math.min(1, Math.max(0, (target - cum[j - 1]) / seg));
    out.push(lerp(points[j - 1], points[j], t));
  }
  return out;
}

const routeCache = new Map<string, RouteInfo>();

// Real road route from the public OSRM server, with a straight-line fallback
export async function fetchRoute(a: LatLng, b: LatLng): Promise<RouteInfo> {
  const key = [a.lat, a.lng, b.lat, b.lng].map((n) => n.toFixed(4)).join(',');
  const hit = routeCache.get(key);
  if (hit) return hit;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`, { signal: ctrl.signal });
    clearTimeout(t);
    const data = await res.json();
    const r = data.routes?.[0];
    if (!r) throw new Error('no route');
    const km = r.distance / 1000;
    const route = {
      points: r.geometry.coordinates.map(([lng, lat]: [number, number]) => ({ lat, lng })),
      distanceKm: +km.toFixed(2),
      durationMin: Math.max(1, Math.round((km / CITY_SPEED) * 60)),
      source: 'osrm',
    };
    routeCache.set(key, route);
    return route;
  } catch {
    const km = roadKm(a, b);
    const pts: LatLng[] = [];
    for (let i = 0; i <= 20; i++) pts.push(lerp(a, b, i / 20));
    return { points: pts, distanceKm: +km.toFixed(2), durationMin: Math.max(1, Math.round((km / CITY_SPEED) * 60)), source: 'estimate' };
  }
}

export interface TravelOption {
  id: string;
  label: string;
  minutes: number;
  fare: string;
  fareMax: number;
  note: string;
}

// "How do I get there fastest / cheapest?" - the options a student actually has
export function travelOptions(km: number): TravelOption[] {
  const road = km * 1.35;
  const opts: TravelOption[] = [];
  if (road <= 3) opts.push({ id: 'walk', label: 'Walk', minutes: Math.round((road / 4.5) * 60), fare: 'Free', fareMax: 0, note: 'Short walk' });
  opts.push({
    id: 'own',
    label: 'Own bike or scooter',
    minutes: Math.max(2, Math.round((road / 24) * 60)),
    fare: `about ₹${Math.max(5, Math.round(road * 2.5))} fuel`,
    fareMax: Math.round(road * 2.5),
    note: 'Fastest if you ride',
  });
  const bt = Math.round(20 + road * 7);
  opts.push({ id: 'biketaxi', label: 'Bike taxi', minutes: Math.round((road / 22) * 60) + 4, fare: `₹${bt - 5} to ₹${bt + 15}`, fareMax: bt + 15, note: 'Beats traffic' });
  const au = Math.round(30 + road * 14);
  opts.push({ id: 'auto', label: 'Auto rickshaw', minutes: Math.round((road / 18) * 60) + 6, fare: `₹${au - 10} to ₹${au + 25}`, fareMax: au + 25, note: 'Good for groups of 3' });
  opts.push({
    id: 'transit',
    label: 'Bus or metro',
    minutes: Math.round((road / 16) * 60) + 12,
    fare: road < 5 ? '₹10 to ₹20' : road < 15 ? '₹20 to ₹40' : '₹30 to ₹60',
    fareMax: road < 5 ? 20 : road < 15 ? 40 : 60,
    note: 'Cheapest over long distances',
  });
  return opts;
}

// pick the cheapest option that still gets you there 15 minutes early
export function recommendTravel(opts: TravelOption[], minutesUntilStart: number) {
  const ok = opts.filter((o) => o.id !== 'own' && o.minutes + 15 <= minutesUntilStart).sort((a, b) => a.fareMax - b.fareMax);
  return ok[0] || [...opts].filter((o) => o.id !== 'own').sort((a, b) => a.minutes - b.minutes)[0];
}

// How each choice reads in a sentence, and which Google Maps mode fits it
export const TRAVEL_PHRASE: Record<string, string> = {
  walk: 'walk',
  own: 'ride your own bike or scooter',
  biketaxi: 'book a bike taxi',
  auto: 'take an auto rickshaw',
  transit: 'take a bus or metro',
};
export const TRAVEL_BY: Record<string, string> = {
  walk: 'on foot',
  own: 'by own bike',
  biketaxi: 'by bike taxi',
  auto: 'by auto',
  transit: 'by bus or metro',
};
// average door-to-door speed in km/h, used for the live arrival time
export const TRAVEL_SPEED: Record<string, number> = { walk: 4.5, own: 24, biketaxi: 22, auto: 18, transit: 16 };
export const TRAVEL_MAPS_MODE: Record<string, 'driving' | 'transit' | 'walking' | 'two-wheeler'> = {
  walk: 'walking',
  own: 'two-wheeler',
  biketaxi: 'two-wheeler',
  auto: 'driving',
  transit: 'transit',
};

// The worker's own pick for a shift, kept on this device so it carries from
// the shift page to the live shift screen.
const travelKey = (jobId: string) => `ss.travel.${jobId}`;
export type TravelBooking = { id: string; status: string; travelMode?: string | null } | null | undefined;
export function useTravelChoice(jobId?: string, booking?: TravelBooking) {
  const read = () => {
    if (!jobId) return null;
    try {
      return localStorage.getItem(travelKey(jobId));
    } catch {
      return null;
    }
  };
  const [choice, setChoice] = useState<string | null>(read);
  useEffect(() => {
    setChoice(read());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);
  const update = useCallback(
    (id: string) => {
      setChoice(id);
      if (!jobId) return;
      try {
        localStorage.setItem(travelKey(jobId), id);
      } catch {
        /* private mode: keep it for this visit only */
      }
    },
    [jobId],
  );
  // Once the shift is confirmed, the pick is saved on the booking too, so the
  // business sees how the worker plans to come before they leave.
  const bookingId = booking?.id;
  const confirmed = booking?.status === 'confirmed';
  const saved = booking?.travelMode || null;
  useEffect(() => {
    if (!bookingId || !confirmed || !choice || choice === saved) return;
    api.post(`/bookings/${bookingId}/travel`, { travelMode: choice }).catch(() => {});
  }, [bookingId, confirmed, choice, saved]);
  return [choice ?? saved, update] as const;
}

export function gmapsDir(from: LatLng | null | undefined, to: LatLng, mode: 'driving' | 'transit' | 'walking' | 'two-wheeler' = 'driving') {
  const o = from ? `&origin=${from.lat},${from.lng}` : '';
  return `https://www.google.com/maps/dir/?api=1${o}&destination=${to.lat},${to.lng}&travelmode=${mode}`;
}

export function useGeolocation() {
  const [pos, setPos] = useState<LatLng | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const request = useCallback(
    () =>
      new Promise<LatLng | null>((resolve) => {
        if (!('geolocation' in navigator)) {
          setError('Location is not available on this device.');
          return resolve(null);
        }
        setLoading(true);
        navigator.geolocation.getCurrentPosition(
          (p) => {
            const v = { lat: p.coords.latitude, lng: p.coords.longitude };
            setPos(v);
            setError(null);
            setLoading(false);
            resolve(v);
          },
          (e) => {
            setError(e.code === 1 ? 'Location permission was blocked. Allow it in the browser to see shifts near you.' : 'Could not get your location.');
            setLoading(false);
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
        );
      }),
    [],
  );
  return { pos, error, loading, request };
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
