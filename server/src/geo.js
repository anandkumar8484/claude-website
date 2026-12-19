// Geo helpers. In production this moves to PostGIS (ST_DWithin) for jobs and
// Redis GEOSEARCH for live worker positions; the math is the same.

const R = 6371; // km
const rad = (d) => (d * Math.PI) / 180;

export function haversineKm(a, b) {
  if (!a || !b) return Infinity;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Roads are not straight lines: Indian city roads average ~1.35x the crow-flies distance.
export const roadKm = (a, b) => haversineKm(a, b) * 1.35;

// Average door-to-door city speed for a two-wheeler / auto in traffic.
export const CITY_SPEED_KMH = 22;

export function etaMinutes(a, b, speed = CITY_SPEED_KMH) {
  const km = roadKm(a, b);
  if (!Number.isFinite(km)) return null;
  return Math.max(1, Math.round((km / speed) * 60));
}

export function randomNear(center, minKm, maxKm) {
  const dist = minKm + Math.random() * (maxKm - minKm);
  const bearing = Math.random() * 2 * Math.PI;
  const dLat = (dist / R) * Math.cos(bearing);
  const dLng = (dist / R) * Math.sin(bearing) / Math.cos(rad(center.lat));
  return {
    lat: +(center.lat + (dLat * 180) / Math.PI).toFixed(6),
    lng: +(center.lng + (dLng * 180) / Math.PI).toFixed(6),
  };
}

export function lerp(a, b, t) {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

export function bearingDeg(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Evenly re-sample a polyline into n points by distance (used to animate journeys).
export function resample(points, n) {
  if (points.length < 2) return points;
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversineKm(points[i - 1], points[i]));
  const total = cum[cum.length - 1];
  if (total === 0) return [points[0], points[points.length - 1]];
  const out = [];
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

export function pathKm(points) {
  let km = 0;
  for (let i = 1; i < points.length; i++) km += haversineKm(points[i - 1], points[i]);
  return km;
}

// door-to-door km/h plus waiting time, matching the options the worker sees (client/src/lib/geo.ts)
const TRAVEL_SPEED = { walk: 4.5, own: 24, biketaxi: 22, auto: 18, transit: 16 };
const TRAVEL_WAIT = { walk: 0, own: 0, biketaxi: 4, auto: 6, transit: 12 };
export const travelMinutes = (mode, roadKmValue) => Math.max(2, Math.round((roadKmValue / (TRAVEL_SPEED[mode] || 18)) * 60) + (TRAVEL_WAIT[mode] || 0));

// How a simulated worker gets there: short trips are often walked, longer ones ridden.
export function pickTravelMode(km) {
  const options = km <= 2 ? [['walk', 4], ['own', 3], ['biketaxi', 3]] : [['own', 35], ['biketaxi', 30], ['auto', 15], ['transit', 20]];
  let x = Math.random() * options.reduce((s, [, w]) => s + w, 0);
  for (const [mode, w] of options) if ((x -= w) < 0) return mode;
  return options[0][0];
}
