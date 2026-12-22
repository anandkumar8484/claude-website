// Urgent dispatch - how we rescue an employer when a worker drops out.
//
// Borrowed from ride-hailing and food-delivery dispatch:
//  1. Standby workers are promoted instantly (airline-style overbooking).
//  2. Then we broadcast to the best-ranked ONLINE workers inside a small
//     radius, plus anyone who already applied (they're warm leads).
//  3. Every few seconds without a taker, the radius widens (3 -> 5 -> 7 -> 10 km)
//     and the urgent bonus grows (surge). First to accept wins.
//  4. The cancelling worker's fine funds the bonus, so the employer pays nothing extra.
//  5. If nobody is found, the employer gets a credit (shift guarantee).
import { RULES, PLANS } from '../config.js';
import { db, uid, save, getUser, getJob, bookingsForJob } from '../db.js';
import { HttpError, emitTo, emitAdmin, notify, logEvent } from '../core.js';
import { haversineKm, etaMinutes } from '../geo.js';
import { matchScore, isSuspended, statsOf } from './reliability.js';
import { confirmBooking, newBooking, fmtTime } from './shifts.js';
import { chargeToPlatform, needMoney, payFromPlatform, shiftCost, shortBy } from './wallet.js';
import { LIVE_STATES } from './views.js';
import { onBotOffer, startBotJourney } from './bots.js';
import { genderOf, openSpots, roomFor } from './spots.js';

const timers = new Map();
const fail = (s, m) => {
  throw new HttpError(s, m);
};

export function dispatchView(d) {
  if (!d) return null;
  return {
    id: d.id,
    jobId: d.jobId,
    status: d.status,
    reason: d.reason,
    ring: d.ring,
    rings: RULES.dispatch.rings,
    radiusKm: d.radiusKm,
    bonus: d.bonus,
    needed: d.needed,
    matched: d.matched,
    notified: d.offers.length,
    declined: d.offers.filter((o) => o.status === 'declined').length,
    short: d.short || 0,
    pending: d.offers.filter((o) => o.status === 'pending').length,
    offers: d.offers.slice(-24).map((o) => ({ workerId: o.workerId, name: o.name, status: o.status, distanceKm: o.distanceKm, lat: o.lat, lng: o.lng })),
    log: d.log.slice(-10),
    startedAt: d.startedAt,
    endedAt: d.endedAt || null,
  };
}

function emitDispatch(d) {
  const v = dispatchView(d);
  emitTo(d.employerId, 'dispatch:update', v);
  emitAdmin('dispatch:update', v);
}

export const getDispatch = (id) => db.dispatches.find((d) => d.id === id);
export const activeDispatchFor = (jobId) => db.dispatches.find((d) => d.jobId === jobId && d.status === 'searching');
export const latestDispatchFor = (jobId) => [...db.dispatches].reverse().find((d) => d.jobId === jobId);

/** Standby workers take open spots first, with no wait. Returns how many moved up. */
export function moveUpStandby(job, needed = 1) {
  let moved = 0;
  for (const b of bookingsForJob(job.id).filter((x) => x.status === 'standby')) {
    if (moved >= Math.min(needed, openSpots(job) + moved)) break;
    try {
      confirmBooking(b, job, { source: 'standby' });
      moved += 1;
      notify(job.employerId, {
        type: 'dispatch',
        priority: 'high',
        title: `Standby worker moved up: ${getUser(b.workerId)?.name}`,
        body: 'Your standby worker is now confirmed for the shift.',
        link: `/e/jobs/${job.id}`,
      });
    } catch {
      /* not free any more, or not enough money in the wallet: the spot stays open */
    }
  }
  return moved;
}

export function startDispatch(job, { reason = 'urgent', needed = 1, fundedBonus = 0, waiveFee = false, resumed = false, force = [], exclusive = false } = {}) {
  const employer = getUser(job.employerId);
  needed = Math.min(needed, openSpots(job));
  if (needed <= 0) return null;

  // 1. standby workers first
  needed -= moveUpStandby(job, needed);
  if (needed <= 0) {
    logEvent('dispatch_standby', `Standby worker promoted for ${job.title}`, { jobId: job.id });
    return null;
  }

  let d = activeDispatchFor(job.id);
  if (d) {
    d.needed += needed;
    d.fundedBonus += fundedBonus;
    emitDispatch(d);
    return d;
  }
  if (!waiveFee && !resumed) {
    const fee = PLANS[employer.business?.plan || 'free'].urgentFee;
    if (fee) {
      needMoney(employer, fee, 'start the urgent search');
      chargeToPlatform(employer, 'urgent_fee', fee, { jobId: job.id, note: 'Urgent fill' });
    }
  }
  d = {
    id: uid('dsp'),
    jobId: job.id,
    employerId: job.employerId,
    reason,
    needed,
    fundedBonus,
    waiveFee,
    force,
    exclusive,
    status: 'searching',
    ring: -1,
    radiusKm: 0,
    bonus: 0,
    offers: [],
    matched: [],
    log: [],
    startedAt: Date.now(),
  };
  db.dispatches.push(d);
  job.urgent = true;
  logEvent('dispatch_started', `Urgent search for ${job.title} (${job.city})`, { jobId: job.id, severity: 'warn' });
  nextRing(d.id);
  return d;
}

function busyWorkers(job) {
  const set = new Set();
  for (const b of db.bookings) {
    if (!LIVE_STATES.includes(b.status) || b.jobId === job.id) continue;
    const j = getJob(b.jobId);
    if (j && j.startAt < job.endAt && j.endAt > job.startAt) set.add(b.workerId);
  }
  return set;
}

function candidates(job, d) {
  const offered = new Set(d.offers.map((o) => o.workerId));
  const jb = bookingsForJob(job.id);
  const excluded = new Set(jb.filter((b) => [...LIVE_STATES, 'completed', 'cancelled', 'no_show'].includes(b.status)).map((b) => b.workerId));
  const applicants = new Set(jb.filter((b) => b.status === 'applied').map((b) => b.workerId));
  const busy = busyWorkers(job);
  const out = [];
  for (const u of db.users) {
    if (u.role !== 'worker' || !u.onboarded || offered.has(u.id) || excluded.has(u.id) || busy.has(u.id) || isSuspended(u)) continue;
    if ((job.split && !genderOf(u)) || roomFor(u, job) <= 0) continue; // only people the open spot is for
    const forced = d.force?.includes(u.id);
    const applicant = applicants.has(u.id);
    if (!u.online && !applicant && !forced) continue;
    const pos = u.location || u.home;
    const dist = haversineKm(pos, job.location);
    if (dist > d.radiusKm && !applicant && !forced) continue;
    const { score } = matchScore(u, job);
    out.push({ worker: u, distanceKm: +dist.toFixed(1), score: score + (applicant ? 15 : 0) + (forced ? 100 : 0) });
  }
  return out.sort((a, b) => b.score - a.score);
}

function sendOffer(d, job, c) {
  const pos = c.worker.location || c.worker.home;
  const o = {
    workerId: c.worker.id,
    name: c.worker.name,
    at: Date.now(),
    expiresAt: Date.now() + RULES.dispatch.offerSeconds * 1000,
    status: 'pending',
    distanceKm: c.distanceKm,
    lat: pos?.lat,
    lng: pos?.lng,
  };
  d.offers.push(o);
  const emp = getUser(job.employerId);
  const payload = {
    dispatchId: d.id,
    expiresAt: o.expiresAt,
    bonus: d.bonus,
    distanceKm: c.distanceKm,
    etaMin: etaMinutes(pos, job.location),
    job: {
      id: job.id,
      title: job.title,
      category: job.category,
      tasks: job.tasks || [],
      description: job.description,
      pay: job.pay,
      startAt: job.startAt,
      endAt: job.endAt,
      address: job.address,
      city: job.city,
      location: job.location,
      employerName: emp?.business?.name || emp?.name,
    },
  };
  emitTo(c.worker.id, 'dispatch:offer', payload);
  if (c.worker.isBot) onBotOffer(d, c.worker);
  else {
    notify(c.worker.id, {
      type: 'urgent',
      priority: 'high',
      title: `Urgent: ₹${job.pay + d.bonus} shift ${c.distanceKm} km away`,
      body: `${job.title} at ${payload.job.employerName}, starts ${fmtTime(job.startAt)}. First to accept gets it.`,
      link: `/w/jobs/${job.id}`,
    });
  }
}

// The wallet cannot pay one more worker, so nobody is offered a shift that has no money behind it
function pausedForMoney(d, job) {
  const employer = getUser(d.employerId);
  const cost = shiftCost(job, employer);
  if (!shortBy(employer, cost)) return false;
  d.short = shortBy(employer, cost * Math.max(1, d.needed));
  d.log.push({ at: Date.now(), text: 'Paused: there is not enough money in the wallet' });
  notify(employer.id, {
    type: 'dispatch',
    priority: 'high',
    title: `Urgent search paused: ${job.title}`,
    body: `There is not enough money in your wallet for one more worker. Please add ₹${d.short.toLocaleString('en-IN')} and start the search again.`,
    link: `/e/jobs/${job.id}`,
  });
  finish(d, 'paused');
  return true;
}

function nextRing(id) {
  const d = getDispatch(id);
  if (!d || d.status !== 'searching') return;
  const job = getJob(d.jobId);
  if (!job || ['cancelled', 'completed'].includes(job.status)) return finish(d, 'cancelled');
  if (pausedForMoney(d, job)) return;
  // offers from earlier rings stay valid until their own countdown ends
  for (const o of d.offers) {
    if (o.status === 'pending' && o.expiresAt < Date.now()) {
      o.status = 'expired';
      emitTo(o.workerId, 'dispatch:closed', { dispatchId: d.id, reason: 'expired' });
    }
  }
  d.ring += 1;
  const { rings, surge, batch, ringSeconds, offerSeconds } = RULES.dispatch;
  if (d.ring >= rings.length) {
    // give the last ring's offers time to be answered before giving up
    const waiting = d.offers.filter((o) => o.status === 'pending');
    if (waiting.length) {
      d.ring = rings.length - 1;
      const wait = Math.max(...waiting.map((o) => o.expiresAt)) - Date.now() + 500;
      clearTimeout(timers.get(d.id));
      timers.set(d.id, setTimeout(() => nextRing(d.id), Math.max(1000, wait)));
      return;
    }
    return failDispatch(d);
  }
  d.radiusKm = rings[d.ring];
  const surgeBonus = Math.round((job.pay * surge[d.ring]) / 10) * 10;
  d.bonus = Math.max(surgeBonus, Math.round(d.fundedBonus / 10) * 10);
  // a demo "exclusive" first ring goes only to the forced worker (the real user)
  const exclusive = d.exclusive && d.ring === 0;
  const picked = candidates(job, d)
    .filter((c) => !exclusive || d.force.includes(c.worker.id))
    .slice(0, batch);
  for (const c of picked) sendOffer(d, job, c);
  d.log.push({
    at: Date.now(),
    text: picked.length
      ? `Searched ${d.radiusKm} km: offered to ${picked.length} worker${picked.length > 1 ? 's' : ''} with a ₹${d.bonus} urgent bonus`
      : `No free workers within ${d.radiusKm} km, widening the search`,
  });
  emitDispatch(d);
  save();
  clearTimeout(timers.get(d.id));
  timers.set(d.id, setTimeout(() => nextRing(d.id), (picked.length ? (exclusive ? offerSeconds : ringSeconds) : 3) * 1000));
}

function finish(d, status) {
  d.status = status;
  d.endedAt = Date.now();
  clearTimeout(timers.get(d.id));
  timers.delete(d.id);
  for (const o of d.offers) {
    if (o.status === 'pending') {
      o.status = 'closed';
      emitTo(o.workerId, 'dispatch:closed', { dispatchId: d.id, reason: status === 'matched' ? 'taken' : status });
    }
  }
  emitDispatch(d);
  save();
}

function failDispatch(d) {
  const job = getJob(d.jobId);
  const employer = getUser(d.employerId);
  const plan = PLANS[employer.business?.plan || 'free'];
  let credit = 0;
  if (plan.guarantee) credit = RULES.sorryCredit.guarantee;
  else if (d.reason !== 'urgent') credit = RULES.sorryCredit.standard;
  else credit = d.waiveFee ? 0 : plan.urgentFee; // refund the urgent fee
  if (credit) payFromPlatform(employer, 'sorry_credit', credit, { jobId: d.jobId, note: 'Could not fill urgently' });
  d.log.push({ at: Date.now(), text: `Searched up to ${RULES.dispatch.rings.at(-1)} km without a taker` });
  notify(employer.id, {
    type: 'dispatch',
    priority: 'high',
    title: `No replacement found yet for ${job?.title}`,
    body: `${credit ? `₹${credit} credit added to your wallet. ` : ''}Your shift stays open and new applicants will still come in.`,
    link: `/e/jobs/${d.jobId}`,
  });
  logEvent('dispatch_failed', `Could not fill ${job?.title} urgently`, { jobId: d.jobId, severity: 'error' });
  finish(d, 'failed');
}

export function acceptOffer(dispatchId, worker) {
  const d = getDispatch(dispatchId);
  if (!d) fail(404, 'Offer not found.');
  if (d.status !== 'searching') fail(409, 'Sorry, this shift was just taken by someone else.');
  const o = d.offers.find((x) => x.workerId === worker.id);
  if (!o) fail(403, 'This offer was not sent to you.');
  if (o.status !== 'pending' || o.expiresAt < Date.now()) fail(410, 'This offer has expired.');
  const job = getJob(d.jobId);
  if (roomFor(worker, job) <= 0) fail(409, 'Sorry, this spot was just taken by someone else.');
  if (pausedForMoney(d, job)) fail(409, 'Sorry, the business has paused this search. Your record is not affected.');
  let b = db.bookings.find((x) => x.jobId === job.id && x.workerId === worker.id && ['applied', 'standby'].includes(x.status));
  if (!b) b = newBooking(job, worker, { status: 'applied' });
  b.isReplacement = d.reason !== 'urgent';
  b.dispatchId = d.id;
  confirmBooking(b, job, { bonus: d.bonus, source: 'dispatch' });
  o.status = 'accepted';
  d.matched.push({ workerId: worker.id, name: worker.name, bookingId: b.id, at: Date.now(), distanceKm: o.distanceKm });
  d.needed -= 1;
  const eta = etaMinutes(worker.location || worker.home, job.location);
  const s = statsOf(worker);
  d.log.push({ at: Date.now(), text: `${worker.name} accepted, ${o.distanceKm} km away (about ${eta} min)` });
  notify(d.employerId, {
    type: 'dispatch',
    priority: 'high',
    title: `${b.isReplacement ? 'Replacement' : 'Worker'} found: ${worker.name}`,
    body: `${s.rating.count ? `${s.rating.avg.toFixed(1)}★, ` : ''}${s.reliability}% reliable, about ${eta} min away. Track them live.`,
    link: `/e/jobs/${job.id}`,
  });
  logEvent('dispatch_matched', `${worker.name} took urgent shift ${job.title} in ${Math.round((Date.now() - d.startedAt) / 1000)}s`, { jobId: job.id });
  if (d.needed <= 0) finish(d, 'matched');
  else emitDispatch(d);
  if (worker.isBot && job.startAt - Date.now() < 3 * 3600000) startBotJourney(b, { delayMs: 3000 });
  save();
  return b;
}

export function declineOffer(dispatchId, worker) {
  const d = getDispatch(dispatchId);
  if (!d) return;
  const o = d.offers.find((x) => x.workerId === worker.id && x.status === 'pending');
  if (!o) return;
  o.status = 'declined';
  emitDispatch(d);
  // everyone in this ring said no: widen right away instead of waiting
  const ringOpen = d.offers.some((x) => x.status === 'pending');
  if (!ringOpen && d.status === 'searching') {
    clearTimeout(timers.get(d.id));
    timers.set(d.id, setTimeout(() => nextRing(d.id), 1500));
  }
  save();
}

export function stopDispatchForJob(jobId) {
  const d = activeDispatchFor(jobId);
  if (d) finish(d, 'cancelled');
}

// After a server restart, resume searches that were in flight
export function resumeDispatches() {
  for (const d of db.dispatches) {
    if (d.status === 'searching') timers.set(d.id, setTimeout(() => nextRing(d.id), 2000));
  }
}
