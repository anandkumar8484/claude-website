// ---------------------------------------------------------------------------
// Business rules live here so the whole marketplace can be tuned without
// touching code paths: fees, penalties, tiers, dispatch radius, categories.
// The client reads the public part of this through GET /api/meta.
// ---------------------------------------------------------------------------

// `tasks`: what the work usually is, in the worker's words. The business taps the ones that apply.
export const CATEGORIES = [
  { id: 'catering', name: 'Catering & Banquet', tasks: ['Serve food and water', 'Refill the buffet', 'Clear plates and tables', 'Set up tables and chairs', 'Welcome guests', 'Help in the kitchen', 'Wash utensils'], short: 'Catering', baseHourly: 75, dressCode: 'Black trousers, white shirt, black shoes' },
  { id: 'event', name: 'Event & Decor Crew', tasks: ['Put up flowers and lights', 'Set up the stage', 'Carry and lift material', 'Arrange chairs and tables', 'Guide guests', 'Sit at the registration desk', 'Pack up at the end'], short: 'Events', baseHourly: 80, dressCode: 'Comfortable clothes, closed shoes' },
  { id: 'retail', name: 'Shop Assistant', tasks: ['Help customers', 'Fold and arrange stock', 'Pack items at billing', 'Look after the trial room', 'Bring stock from the store room', 'Keep the shop clean'], short: 'Shops', baseHourly: 60, dressCode: 'Neat casuals' },
  { id: 'wholesale', name: 'Wholesale & Loading', tasks: ['Load and unload goods', 'Stack sacks and boxes', 'Pick items for orders', 'Pack orders', 'Count and write down stock'], short: 'Wholesale', baseHourly: 70, dressCode: 'Work clothes, closed shoes' },
  { id: 'salon', name: 'Barber & Salon Helper', tasks: ['Wash hair', 'Sweep and clean', 'Look after the waiting list', 'Hand tools to the barber', 'Wash and fold towels', 'Answer the phone'], short: 'Salon', baseHourly: 70, dressCode: 'Black t-shirt' },
  { id: 'mechanic', name: 'Mechanic Helper', tasks: ['Help with oil changes', 'Wash bikes and cars', 'Hand tools to the mechanic', 'Remove and fit tyres', 'Clean the workshop'], short: 'Mechanic', baseHourly: 75, dressCode: 'Work clothes that can get greasy' },
  { id: 'restaurant', name: 'Restaurant & Kitchen', tasks: ['Chop vegetables', 'Wash utensils', 'Take orders', 'Serve food', 'Clear and wipe tables', 'Pack parcel orders'], short: 'Kitchen', baseHourly: 70, dressCode: 'Clean clothes, hair tied, no jewellery' },
  { id: 'delivery', name: 'Delivery & Runner', tasks: ['Pick up parcels', 'Deliver to homes and shops nearby', 'Collect cash or a signature', 'Sort parcels by area'], short: 'Delivery', baseHourly: 80, dressCode: 'Any, bring your own cycle or bike' },
  { id: 'warehouse', name: 'Warehouse & Packing', tasks: ['Pack items in boxes', 'Stick labels', 'Sort parcels', 'Count stock', 'Load and unload boxes'], short: 'Packing', baseHourly: 70, dressCode: 'Comfortable clothes' },
  { id: 'tutor', name: 'Tuition & Teaching', tasks: ['Teach a lesson', 'Help with homework', 'Practise speaking', 'Check notebooks', 'Take a short test'], short: 'Tuition', baseHourly: 150, dressCode: 'Formal casuals' },
  { id: 'office', name: 'Data Entry & Office', tasks: ['Type forms into Excel', 'Check entries for mistakes', 'File papers', 'Make phone calls', 'Receive visitors'], short: 'Office', baseHourly: 90, dressCode: 'Formal casuals' },
  { id: 'promo', name: 'Promotions & Flyers', tasks: ['Hand out flyers', 'Talk to shoppers', 'Offer samples', 'Set up the stall', 'Note down phone numbers'], short: 'Promotions', baseHourly: 75, dressCode: 'Brand t-shirt will be given' },
  { id: 'cleaning', name: 'Housekeeping & Cleaning', tasks: ['Sweep and mop floors', 'Stack chairs and tables', 'Collect rubbish', 'Clean washrooms', 'Wash plates and glasses'], short: 'Cleaning', baseHourly: 65, dressCode: 'Comfortable clothes' },
  { id: 'valet', name: 'Valet & Parking', tasks: ['Park guests’ cars', 'Bring cars back', 'Give and collect tokens', 'Guide cars at the gate'], short: 'Valet', baseHourly: 80, dressCode: 'Black trousers, white shirt. Valid driving licence' },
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
    perks: ['12% service fee, only on shifts that get done', '5 shift posts a month', 'Urgent search for ₹79', '₹100 credit if a no-show cannot be replaced', 'No monthly charge'],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    price: 499,
    feePct: 0.08,
    monthlyPosts: 60,
    urgentFee: 29,
    guarantee: false,
    perks: ['8% service fee on wages', '60 shift posts a month', 'Urgent search for ₹29', '₹100 credit if a no-show cannot be replaced', 'Save favourite workers', 'Cheaper than Starter above about ₹12,500 of wages a month'],
  },
  business: {
    id: 'business',
    name: 'Business',
    price: 1999,
    feePct: 0.05,
    monthlyPosts: 1000,
    urgentFee: 0,
    guarantee: true,
    perks: ['5% service fee on wages', 'Unlimited shift posts', 'Urgent search at no extra cost', 'Shift guarantee: ₹250 credit if a no-show cannot be replaced', 'Dedicated account manager', 'Cheaper than Pro above about ₹50,000 of wages a month'],
  },
};

export const TIERS = [
  { id: 'Platinum', minShifts: 50, minRating: 4.7, minReliability: 92, perks: ['First pick of every new shift', 'No fee on instant withdrawals', 'Top of urgent dispatch'] },
  { id: 'Gold', minShifts: 20, minRating: 4.5, minReliability: 85, perks: ['Early access to new shifts', 'Priority in urgent dispatch'] },
  { id: 'Silver', minShifts: 5, minRating: 4.2, minReliability: 70, perks: ['Shown higher to employers', 'Weekly bonus challenges'] },
  { id: 'Bronze', minShifts: 0, minRating: 0, minReliability: 0, perks: ['Access to all open shifts', 'One-tap booking with a checked ID'] },
];

// Worker rewards, like Swiggy and Rapido weekly incentives: extra money for
// working regularly. Paid by the platform into the wallet the moment a goal is met.
export const REWARDS = [
  { id: 'week3', period: 'week', count: 'shifts', target: 3, amount: 100, title: '3-shift week', rule: 'Finish 3 shifts between Monday and Sunday.' },
  { id: 'weekend2', period: 'week', count: 'weekend', target: 2, amount: 75, title: 'Weekend helper', rule: 'Finish 2 Saturday or Sunday shifts this week.' },
  { id: 'month12', period: 'month', count: 'shifts', target: 12, amount: 400, title: 'Monthly regular', rule: 'Finish 12 shifts this month.' },
  { id: 'perfect8', period: 'month', count: 'perfect', target: 8, amount: 250, title: 'Perfect month', rule: 'Finish 8 shifts this month, all on time, with no cancellations or no-shows.' },
  { id: 'year120', period: 'year', count: 'shifts', target: 120, amount: 2000, title: 'Year-round worker', rule: 'Finish 120 shifts this year.' },
];
// One-time bonuses for total shifts finished on ShiftSathi
export const MILESTONES = [
  { target: 10, amount: 100 },
  { target: 25, amount: 250 },
  { target: 50, amount: 500 },
  { target: 100, amount: 1000 },
  { target: 250, amount: 2500 },
];

export const RULES = {
  workerCommissionPct: 0, // workers keep 100% of wages, the employer pays the service fee
  // Adding money. UPI allows up to ₹1 lakh in one payment.
  topUp: { min: 100, max: 200000, upiMax: 100000 },
  boostFee: 99, // featured listing, shown first and pushed to more workers
  instantPayoutFee: 5, // to get wallet money in UPI at once; next day is free
  // One-tap booking: ID checked and at least this reliable. New workers start at 90.
  instantBook: { minReliability: 70 },
  // Coming as a group: only on shifts with this many spots, up to this many friends, and their spots are kept this long
  friends: { minSlots: 3, max: 3, holdMinutes: 30, noHoldMinutes: 60 },
  undoMinutes: 10, // a one-tap booking can be undone free for this long, in case of a wrong tap
  checkInOpensHours: 3, // how early the venue code can be used
  codeTries: 5, // wrong check-in codes before a short wait
  earlyAccessMinutes: 2, // Gold/Platinum see new shifts first (short for the demo)
  geofenceMeters: 400, // must be this close to the venue to mark arrival
  lateAfterMinutes: 10,
  noShowGraceMinutes: 30,
  autoCompleteHours: 1, // if the employer forgets to close a shift, pay is released automatically the same night
  arrivedOnlyHours: 24, // reached the venue but never checked in: time for the business to object before pay goes out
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
  // A business that cancels late pays the worker: a fixed sum, or a share of the wage once they have set off
  employerCancel: { noticeHours: 6, compensation: 100, onTheWay: 0.25, arrived: 0.5 },
  sorryCredit: { standard: 100, guarantee: 250 },
  dispatch: {
    rings: [3, 5, 7, 10], // km - search radius expands like ride-hailing dispatch, kept close so the worker can still reach in time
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
