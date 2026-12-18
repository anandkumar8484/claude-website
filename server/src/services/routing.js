// Road routing for live tracking. Uses the public OSRM demo server; in
// production swap for self-hosted OSRM/Valhalla or Ola Maps / Google Routes.
import { lerp, roadKm, CITY_SPEED_KMH } from '../geo.js';

const cache = new Map();

function fallbackRoute(a, b) {
  // gentle curve so the line does not look like a ruler on the map
  const mid = lerp(a, b, 0.5);
  const bend = { lat: mid.lat + (b.lng - a.lng) * 0.12, lng: mid.lng - (b.lat - a.lat) * 0.12 };
  const points = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const p1 = lerp(a, bend, t);
    const p2 = lerp(bend, b, t);
    points.push(lerp(p1, p2, t));
  }
  const km = roadKm(a, b);
  return { points, distanceKm: +km.toFixed(2), durationMin: Math.max(1, Math.round((km / CITY_SPEED_KMH) * 60)), source: 'estimate' };
}

export async function fetchRoute(a, b) {
  const key = [a.lat, a.lng, b.lat, b.lng].map((n) => n.toFixed(4)).join(',');
  if (cache.has(key)) return cache.get(key);
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'ShiftSathi-prototype/1.0' } });
    clearTimeout(t);
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const data = await res.json();
    const r = data.routes?.[0];
    if (!r) throw new Error('no route');
    const points = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    const km = r.distance / 1000;
    // OSRM car timings are optimistic for Indian traffic: use two-wheeler city speed
    const route = { points, distanceKm: +km.toFixed(2), durationMin: Math.max(1, Math.round((km / CITY_SPEED_KMH) * 60)), source: 'osrm' };
    cache.set(key, route);
    return route;
  } catch {
    return fallbackRoute(a, b);
  }
}
