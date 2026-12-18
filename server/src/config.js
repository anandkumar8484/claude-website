// ---------------------------------------------------------------------------
// Business rules live here so the whole marketplace can be tuned without
// touching code paths: fees, penalties, tiers, dispatch radius, categories.
// The client reads the public part of this through GET /api/meta.
// ---------------------------------------------------------------------------

export const CATEGORIES = [
  { id: 'catering', name: 'Catering & Banquet', short: 'Catering', baseHourly: 75, dressCode: 'Black trousers, white shirt, black shoes' },
  { id: 'event', name: 'Event & Decor Crew', short: 'Events', baseHourly: 80, dressCode: 'Comfortable clothes, closed shoes' },
  { id: 'retail', name: 'Shop Assistant', short: 'Shops', baseHourly: 60, dressCode: 'Neat casuals' },
  { id: 'wholesale', name: 'Wholesale & Loading', short: 'Wholesale', baseHourly: 70, dressCode: 'Work clothes, closed shoes' },
  { id: 'salon', name: 'Barber & Salon Helper', short: 'Salon', baseHourly: 70, dressCode: 'Black t-shirt' },
  { id: 'mechanic', name: 'Mechanic Helper', short: 'Mechanic', baseHourly: 75, dressCode: 'Work clothes that can get greasy' },
  { id: 'restaurant', name: 'Restaurant & Kitchen', short: 'Kitchen', baseHourly: 70, dressCode: 'Clean clothes, hair tied, no jewellery' },
  { id: 'delivery', name: 'Delivery & Runner', short: 'Delivery', baseHourly: 80, dressCode: 'Any, bring your own cycle or bike' },
  { id: 'warehouse', name: 'Warehouse & Packing', short: 'Packing', baseHourly: 70, dressCode: 'Comfortable clothes' },
  { id: 'tutor', name: 'Tuition & Teaching', short: 'Tuition', baseHourly: 150, dressCode: 'Formal casuals' },
  { id: 'office', name: 'Data Entry & Office', short: 'Office', baseHourly: 90, dressCode: 'Formal casuals' },
  { id: 'promo', name: 'Promotions & Flyers', short: 'Promotions', baseHourly: 75, dressCode: 'Brand t-shirt will be given' },
  { id: 'cleaning', name: 'Housekeeping & Cleaning', short: 'Cleaning', baseHourly: 65, dressCode: 'Comfortable clothes' },
  { id: 'valet', name: 'Valet & Parking', short: 'Valet', baseHourly: 80, dressCode: 'Black trousers, white shirt. Valid driving licence' },
];

// tier 1 = metro (higher wages), tier 2 = large city
export const CITIES = [
  { name: 'Delhi', lat: 28.6139, lng: 77.209, tier: 1 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777, tier: 1 },
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946, tier: 1 },
  { name: 'Hyderabad', lat: 17.385, lng: 78.4867, tier: 1 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707, tier: 1 },
  { name: 'Kolkata', lat: 22.5726, lng: 88.3639, tier: 1 },
  { name: 'Pune', lat: 18.5204, lng: 73.8567, tier: 1 },
  { name: 'Ahmedabad', lat: 23.0225, lng: 72.5714, tier: 2 },
  { name: 'Jaipur', lat: 26.9124, lng: 75.7873, tier: 2 },
  { name: 'Lucknow', lat: 26.8467, lng: 80.9462, tier: 2 },
  { name: 'Patna', lat: 25.5941, lng: 85.1376, tier: 2 },
  { name: 'Indore', lat: 22.7196, lng: 75.8577, tier: 2 },
  { name: 'Chandigarh', lat: 30.7333, lng: 76.7794, tier: 2 },
  { name: 'Bhopal', lat: 23.2599, lng: 77.4126, tier: 2 },
  { name: 'Kochi', lat: 9.9312, lng: 76.2673, tier: 2 },
  { name: 'Varanasi', lat: 25.3176, lng: 82.9739, tier: 2 },
];

export const PLANS = {
  free: {
    id: 'free',
    name: 'Starter',
    price: 0,
    feePct: 0.12,
    monthlyPosts: 5,
    urgentFee: 79,
    guarantee: false,
    perks: ['5 job posts a month', '12% service fee on wages', 'Urgent replacement at ₹79'],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    price: 499,
    feePct: 0.08,
    monthlyPosts: 60,
    urgentFee: 29,
    guarantee: false,
    perks: ['60 job posts a month', '8% service fee on wages', 'Urgent replacement at ₹29', 'Save favourite workers'],
  },
  business: {
    id: 'business',
    name: 'Business',
    price: 1999,
    feePct: 0.05,
    monthlyPosts: 1000,
    urgentFee: 0,
    guarantee: true,
    perks: ['Unlimited job posts', '5% service fee on wages', 'Free urgent replacement', 'Shift guarantee: ₹250 credit if we cannot fill', 'Dedicated account manager'],
  },
};

export const TIERS = [
  { id: 'Platinum', minShifts: 50, minRating: 4.7, minReliability: 92, perks: ['First pick of every new shift', 'Instant book without approval', 'Free instant payouts', 'Top of urgent dispatch'] },
  { id: 'Gold', minShifts: 20, minRating: 4.5, minReliability: 85, perks: ['Early access to new shifts', 'Instant book without approval', 'Priority in urgent dispatch'] },
  { id: 'Silver', minShifts: 5, minRating: 4.2, minReliability: 70, perks: ['Shown higher to employers', 'Weekly bonus challenges'] },
  { id: 'Bronze', minShifts: 0, minRating: 0, minReliability: 0, perks: ['Access to all open shifts'] },
];

export const RULES = {
  workerCommissionPct: 0, // workers keep 100% of wages, the employer pays the service fee
  boostFee: 99, // featured listing, shown first and pushed to more workers
  instantPayoutFee: 5,
  earlyAccessMinutes: 2, // Gold/Platinum see new shifts first (short for the demo)
  geofenceMeters: 400, // must be this close to the venue to mark arrival
  lateAfterMinutes: 10,
  noShowGraceMinutes: 30,
  autoCompleteHours: 2, // if the employer forgets to close a shift, pay is released automatically
  minAge: 18,
  // Worker cancellation ladder (hours before shift start)
  cancellation: [
    { id: 'free', minHours: 24, fine: 0, reliability: 0, strike: false, label: 'Free cancellation (24h+ notice)' },
    { id: 'late', minHours: 6, fine: 0, reliability: -5, strike: false, label: 'Late cancellation (6 to 24h notice)' },
    { id: 'short', minHours: 2, fine: 40, reliability: -10, strike: false, label: 'Short-notice cancellation (2 to 6h notice)' },
    { id: 'last_minute', minHours: -Infinity, fine: 80, reliability: -15, strike: true, label: 'Last-minute cancellation (under 2h)' },
  ],
  noShow: { fine: 150, reliability: -25, strike: true },
  lateArrival: { reliability: -3 },
  onTimeReward: 2,
  fiveStarReward: 1,
  strikesToSuspend: 3,
  strikeWindowDays: 30,
  suspensionDays: 7,
  emergencyWaiverDays: 30, // one fine waiver per month for genuine emergencies
  employerCancel: { noticeHours: 6, compensation: 100 },
  sorryCredit: { standard: 100, guarantee: 250 },
  dispatch: {
    rings: [3, 6, 12, 25], // km - search radius expands like ride-hailing dispatch
    ringSeconds: 12,
    offerSeconds: 25,
    batch: 8,
    surge: [0.15, 0.25, 0.35, 0.5], // urgent bonus as a share of pay, grows each ring
  },
};

export function cityByName(name) {
  return CITIES.find((c) => c.name.toLowerCase() === String(name || '').toLowerCase());
}

export function nearestCity(point) {
  let best = CITIES[0];
  let bestD = Infinity;
  for (const c of CITIES) {
    const d = (c.lat - point.lat) ** 2 + (c.lng - point.lng) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

const round10 = (n) => Math.round(n / 10) * 10;

// Dynamic pay suggestion - the marketplace equivalent of surge pricing.
// Pay drives fill speed, so the employer sees what the local market needs.
export function suggestPay({ category, city, hours = 6, startAt }) {
  const cat = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];
  const c = cityByName(city);
  const d = startAt ? new Date(Number(startAt) || startAt) : new Date();
  const factors = [];
  let mult = 1;
  if (c?.tier === 1) {
    mult += 0.15;
    factors.push('Metro city rates (+15%)');
  }
  const day = d.getDay();
  if (day === 0 || day === 6) {
    mult += 0.1;
    factors.push('Weekend demand (+10%)');
  }
  const month = d.getMonth();
  const weddingSeason = [10, 11, 0, 1, 3, 4].includes(month);
  if (weddingSeason && ['catering', 'event', 'valet', 'cleaning'].includes(cat.id)) {
    mult += 0.15;
    factors.push('Wedding season (+15%)');
  }
  const hour = d.getHours();
  if (hour >= 21 || hour < 6) {
    mult += 0.1;
    factors.push('Late-night shift (+10%)');
  }
  const hourly = Math.round(cat.baseHourly * mult);
  const recommended = Math.max(200, round10(hourly * hours));
  return {
    hourly,
    recommended,
    min: round10(recommended * 0.85),
    max: round10(recommended * 1.3),
    factors,
  };
}

// How quickly a shift is likely to fill at a given pay, relative to the suggestion.
export function fillOutlook(pay, recommended) {
  const r = pay / recommended;
  if (r >= 1.2) return { label: 'Fills in under 30 minutes', level: 'fast' };
  if (r >= 1.0) return { label: 'Usually fills in 1 to 2 hours', level: 'good' };
  if (r >= 0.85) return { label: 'May take 4 to 6 hours to fill', level: 'slow' };
  return { label: 'Below local rates, few workers will apply', level: 'poor' };
}
