// Simulated marketplace participants so a single person can experience both
// sides of the platform: bot workers accept urgent offers, travel along real
// roads and check in; bot employers review applicants, reply in chat, share
// the check-in code and close shifts. Shift timings are compressed for the demo.
import { db, getUser, getJob, save } from '../db.js';
import { nearestCity } from '../config.js';
import { emitTo } from '../core.js';
import { randomNear, haversineKm, resample, pickTravelMode, travelMinutes } from '../geo.js';
import { fetchRoute } from './routing.js';
import { acceptOffer, declineOffer } from './dispatch.js';
import { startJourney, markArrived, checkIn, completeBooking, rateBooking, applyToJob, updateWorkerLocation, confirmBooking, fmtTime } from './shifts.js';
import { postMessage } from './chat.js';
import { statsOf, isPriorityTier } from './reliability.js';
import { LIVE_STATES, overlapping } from './views.js';
import { fits, partnerOf, roomFor } from './spots.js';

const journeys = new Map();
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const later = (ms, fn) =>
  setTimeout(() => {
    try {
      fn();
    } catch (e) {
      if (process.env.DEBUG) console.warn('[bot]', e.message);
    }
  }, ms);

function busyNow(u) {
  return db.bookings.some((b) => b.workerId === u.id && LIVE_STATES.includes(b.status) && b.status !== 'confirmed');
}

// Make sure there are some online bot workers around a point (the demo city's supply pool)
export function ensureBotsNear(center, count, { minKm = 1, maxKm = 6, online = true, exclude = [], freeFor = null } = {}) {
  const city = nearestCity(center).name;
  const pool = db.users
    .filter((u) => u.isBot && u.role === 'worker' && u.onboarded && !busyNow(u) && !exclude.includes(u.id) && !(freeFor && (overlapping(u, freeFor) || !fits(u, freeFor))))
    .map((u) => ({ u, d: haversineKm(u.location || u.home, center) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, count);
  for (const { u, d } of pool) {
    if (d > maxKm || d < minKm * 0.5) {
      const p = randomNear(center, minKm, maxKm);
      u.location = { ...p, at: Date.now() };
      u.home = p;
      u.city = city;
    }
    if (online) u.online = true;
  }
  save();
  return pool.map((p) => p.u);
}

// ---------------------------------------------------------------- workers
export function onBotOffer(d, bot) {
  later(rand(2500, 8000), () => {
    if (d.status !== 'searching') return;
    const s = statsOf(bot);
    const p = 0.35 + (s.reliability / 100) * 0.35;
    if (Math.random() < p) acceptOffer(d.id, bot);
    else declineOffer(d.id, bot);
  });
}

export function botWorkerOnConfirmed(b) {
  const employer = getUser(b.employerId);
  if (employer?.isBot) return;
  const bot = getUser(b.workerId);
  later(rand(2500, 5000), () => postMessage(b, bot, pick(['Thank you sir, I will be there on time 🙏', 'Thanks for confirming. I will reach 15 minutes early.', 'Ji sir, confirmed. See you at the venue.'])));
}

export function startBotJourney(b, { delayMs = 0, durationSec = 75 } = {}) {
  if (journeys.has(b.id)) return;
  journeys.set(b.id, 'pending');
  setTimeout(async () => {
    const job = getJob(b.jobId);
    const bot = getUser(b.workerId);
    if (!job || !bot || !['confirmed', 'on_the_way'].includes(b.status)) {
      journeys.delete(b.id);
      return;
    }
    let start = bot.location || bot.home;
    const d0 = haversineKm(start, job.location);
    if (d0 < 1.2 || d0 > 14) start = randomNear(job.location, 2.5, 5);
    const route = await fetchRoute(start, job.location);
    const steps = Math.max(30, Math.round(durationSec / 1.5));
    const pts = resample(route.points, steps);
    b.route = {
      points: resample(route.points, Math.min(160, route.points.length)),
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
      source: route.source,
    };
    // ride the way this worker said they would come, with an arrival time to match
    const mode = b.travelMode || pickTravelMode(route.distanceKm);
    const total = travelMinutes(mode, route.distanceKm);
    try {
      if (b.status === 'confirmed') {
        updateWorkerLocation(bot, null, pts[0]);
        startJourney(b, { travelMode: mode, eta: total });
      } else if (!b.travelMode) b.travelMode = mode;
    } catch {
      journeys.delete(b.id);
      return;
    }
    let i = 0;
    const timer = setInterval(() => {
      if (b.status !== 'on_the_way') {
        clearInterval(timer);
        journeys.delete(b.id);
        return;
      }
      const p = pts[Math.min(i, pts.length - 1)];
      const left = 1 - i / (pts.length - 1);
      updateWorkerLocation(bot, b, p, Math.max(0, Math.round(total * left)));
      i += 1;
      if (i >= pts.length) {
        clearInterval(timer);
        journeys.delete(b.id);
        try {
          markArrived(b, job.location);
          later(rand(4000, 7000), () => {
            if (b.status === 'arrived') checkIn(b, job.checkinCode);
          });
        } catch (e) {
          if (process.env.DEBUG) console.warn('[bot arrive]', e.message);
        }
      }
    }, 1500);
    journeys.set(b.id, timer);
  }, delayMs);
}

export function resumeBotJourneys() {
  for (const b of db.bookings) {
    const w = getUser(b.workerId);
    if (w?.isBot && b.status === 'on_the_way') {
      b.status = 'confirmed';
      startBotJourney(b, { delayMs: 2000 });
    }
  }
}

// A handful of bot workers apply to a real employer's new job over the next minute
// Gold and Platinum (and people asked back) come first; the rest wait for the
// early-access window to pass, like real workers do.
export function botsApplyToJob(job, n = 4, invited = []) {
  const back = invited.map(getUser).filter((u) => u?.isBot);
  const near = ensureBotsNear(job.location, n + 8, { minKm: 1, maxKm: 9, exclude: invited, freeFor: job });
  const bots = [...back, ...near.sort((a, b) => isPriorityTier(b) - isPriorityTier(a))];
  const notes = [
    'I have done 10+ wedding caterings. Available full shift.',
    'College student, free in the evening. Will come in proper uniform.',
    'Experienced, live nearby. Can reach in 15 minutes.',
    '',
    'Worked at banquets in this area before.',
    'Punctual and hardworking. Have my own bike.',
  ];
  bots.slice(0, Math.max(n, back.length)).forEach((bot, i) => {
    const wait = isPriorityTier(bot) || invited.includes(bot.id) ? 0 : Math.max(0, job.earlyAccessUntil - Date.now());
    later(wait + rand(4000, 12000) + i * rand(2000, 5000), () => {
      if (job.status !== 'open' && job.status !== 'filled') return;
      applyToJob(bot, job, pick(notes));
    });
  });
}

// Demo helper: a simulated friend opens the worker's link and books the other spot
export function botFriendJoins(b) {
  const job = getJob(b.jobId);
  const near = ensureBotsNear(job.location, 12, { minKm: 1, maxKm: 6, freeFor: job, exclude: db.bookings.filter((x) => x.jobId === job.id).map((x) => x.workerId) });
  for (const bot of near.sort((x, y) => statsOf(y).reliability - statsOf(x).reliability)) {
    if (roomFor(bot, job, b) <= 0) continue;
    try {
      applyToJob(bot, job, '', { friendCode: b.friend?.code });
      return !!partnerOf(b);
    } catch {
      /* this one cannot take the spot, try the next */
    }
  }
  return false;
}

// --------------------------------------------------------------- employers
export function botEmployerReview(b) {
  later(rand(5000, 9000), () => {
    if (b.status !== 'applied') return;
    const job = getJob(b.jobId);
    const worker = getUser(b.workerId);
    const employer = getUser(b.employerId);
    if (statsOf(worker).reliability < 50) return;
    confirmBooking(b, job, { source: 'employer', allowNegative: true });
    later(2000, () =>
      postMessage(
        b,
        employer,
        `Hi ${worker.name.split(' ')[0]}, you're confirmed. Please reach by ${fmtTime(job.startAt - 15 * 60000)}. Dress code: ${job.dressCode || 'neat clothes'}.`,
      ),
    );
  });
}

export function botEmployerOnArrived(b) {
  const job = getJob(b.jobId);
  const employer = getUser(b.employerId);
  later(2500, () => postMessage(b, employer, `Welcome! I can see you at the gate. Your check-in code is ${job.checkinCode}.`));
}

export function botEmployerOnCheckIn(b) {
  const worker = getUser(b.workerId);
  if (worker?.isBot) return;
  const employer = getUser(b.employerId);
  later(4000, () => postMessage(b, null, 'Demo mode: this shift is time-compressed. The employer will close it in about 40 seconds.', { type: 'system' }));
  later(40000, () => {
    if (b.status !== 'checked_in') return;
    completeBooking(b);
    later(3000, () =>
      rateBooking(b, employer, {
        stars: b.late ? 4 : 5,
        text: b.late ? 'Good work, but please be on time.' : pick(['Very good work, polite with guests.', 'Hardworking and on time. Will hire again.', 'Excellent, handled the rush well.']),
        tags: b.late ? ['Hardworking'] : ['On time', 'Hardworking', 'Polite'],
      }),
    );
  });
}

// -------------------------------------------------------------------- chat
const workerReplies = [
  [/where|kaha|kahan|reach|eta|how long|kitna time|kab tak/i, (ctx) => (ctx.b.status === 'on_the_way' ? `On my way sir, about ${ctx.b.eta ?? 10} minutes away.` : `I will leave on time and reach by ${fmtTime(ctx.job.startAt - 15 * 60000)}.`)],
  [/dress|uniform|shirt|kapde|clothes/i, () => 'Yes sir, I have black trousers, white shirt and black shoes.'],
  [/otp|code/i, () => 'Okay, I will ask for the code at the gate.'],
  [/cancel|coming|aa rahe|sure/i, () => 'Yes sir, I am coming for sure 🙏'],
  [/food|khana|dinner|lunch/i, () => 'Okay, thank you sir.'],
  [/late|der/i, () => 'No sir, I will be on time.'],
];
const employerReplies = [
  [/where|address|location|kaha|kahan|gate|entry/i, (ctx) => `Come to ${ctx.job.address}. Use the staff entry and ask for ${ctx.employer.name.split(' ')[0]} ji.`],
  [/time|kitne baje|when|kab/i, (ctx) => `Please reach by ${fmtTime(ctx.job.startAt - 15 * 60000)}. Shift starts at ${fmtTime(ctx.job.startAt)}.`],
  [/food|khana|dinner|lunch|meal/i, () => 'Yes, staff food is provided after the service.'],
  [/dress|uniform|kapde|clothes|wear/i, (ctx) => ctx.job.dressCode || 'Neat and clean clothes.'],
  [/pay|payment|paisa|money|salary/i, () => 'Your payment is already in ShiftSathi escrow. You get it as soon as I close the shift.'],
  [/late|der|traffic/i, () => 'Okay, please come as fast as possible and keep live location on.'],
  [/code|otp/i, (ctx) => (ctx.b.status === 'arrived' ? `The code is ${ctx.job.checkinCode}.` : 'I will give you the check-in code when you reach the venue.')],
];

export function botChatReply(b, bot, text) {
  const job = getJob(b.jobId);
  const employer = getUser(b.employerId);
  const ctx = { b, job, employer, bot };
  const table = bot.role === 'worker' ? workerReplies : employerReplies;
  const hit = table.find(([re]) => re.test(text));
  const reply = hit
    ? hit[1](ctx)
    : bot.role === 'worker'
      ? pick(['Okay sir 👍', 'Ji sir, noted.', 'Sure sir, I will do that.'])
      : pick(['Okay, see you at the venue.', 'Noted, thank you.', 'Sure. Message me if you need anything.']);
  const other = bot.role === 'worker' ? b.employerId : b.workerId;
  later(900, () => emitTo(other, 'chat:typing', { convoId: b.id, userId: bot.id }));
  later(rand(1800, 3000), () => postMessage(b, bot, reply));
}
