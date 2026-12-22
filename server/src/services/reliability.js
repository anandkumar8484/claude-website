// Trust engine: star ratings, reliability score, strikes, suspensions and tiers.
// Modeled on Uber Pro / Rapido captain tiers and Swiggy's delivery partner
// incentives: reliable people get more and better work, no-shows lose access.
import { RULES, TIERS } from '../config.js';
import { haversineKm } from '../geo.js';
import { notify } from '../core.js';
import { chargeToPlatform } from './wallet.js';
import { save } from '../db.js';

const DAY = 86400000;

export function statsOf(u) {
  if (!u.stats) u.stats = {};
  const s = u.stats;
  s.rating ??= { avg: 0, count: 0 };
  s.reliability ??= 90;
  s.completed ??= 0;
  s.noShows ??= 0;
  s.cancellations ??= 0;
  s.lateArrivals ??= 0;
  s.onTime ??= 0;
  s.strikes ??= [];
  s.penalties ??= [];
  s.earned ??= 0;
  s.suspendedUntil ??= null;
  s.lastWaiverAt ??= null;
  return s;
}

export function tierOf(u) {
  if (u.role !== 'worker') return null;
  const s = statsOf(u);
  const rating = s.rating.count ? s.rating.avg : 0;
  for (const t of TIERS) {
    if (s.completed >= t.minShifts && rating >= t.minRating && s.reliability >= t.minReliability) return t.id;
  }
  return 'Bronze';
}

// Progress towards the next tier, shown on the worker's profile
export function nextTierProgress(u) {
  const s = statsOf(u);
  const current = tierOf(u);
  const idx = TIERS.findIndex((t) => t.id === current);
  const next = idx > 0 ? TIERS[idx - 1] : null;
  if (!next) return { current, next: null, needs: [] };
  const needs = [];
  if (s.completed < next.minShifts) needs.push(`${next.minShifts - s.completed} more shifts`);
  if ((s.rating.avg || 0) < next.minRating) needs.push(`rating of ${next.minRating}+`);
  if (s.reliability < next.minReliability) needs.push(`reliability of ${next.minReliability}+`);
  return { current, next: next.id, needs };
}

export const isPriorityTier = (u) => ['Gold', 'Platinum'].includes(tierOf(u));

export function activeStrikes(u) {
  const s = statsOf(u);
  return s.strikes.filter((x) => Date.now() - x.at < RULES.strikeWindowDays * DAY);
}

export function isSuspended(u) {
  const s = statsOf(u);
  return !!(s.suspendedUntil && s.suspendedUntil > Date.now());
}

export function cancelRuleFor(hoursBefore) {
  return RULES.cancellation.find((r) => hoursBefore >= r.minHours);
}

// One-tap booking is open to every worker with a checked ID and a decent record.
// People the business has invited back only need the checked ID.
export function canBookInstantly(u, job) {
  if (u.role !== 'worker' || !u.onboarded || isSuspended(u) || u.profile?.verification !== 'verified') return false;
  return isInvited(u, job) || statsOf(u).reliability >= RULES.instantBook.minReliability;
}
export const isInvited = (u, job) => !!job?.invited?.includes(u.id);

// A wrong tap should not cost money: one-tap bookings can be undone for a few minutes
export function undoUntil(b) {
  return b?.source === 'instant' && b.status === 'confirmed' ? b.confirmedAt + RULES.undoMinutes * 60000 : 0;
}

/** What the business pays this worker if it cancels now. Never more than the wage already set aside for them. */
export function cancelPay(b, job, now = Date.now()) {
  const r = RULES.employerCancel;
  if (!['confirmed', 'on_the_way', 'arrived'].includes(b.status) || job.startAt - now >= r.noticeHours * 3600000) return 0;
  const share = b.status === 'arrived' ? r.arrived : b.status === 'on_the_way' ? r.onTheWay : 0;
  return Math.max(r.compensation, Math.round((b.escrow || job.pay) * share));
}

export function previewCancel(worker, job, reason, booking = null) {
  const hoursBefore = (job.startAt - Date.now()) / 3600000;
  if (undoUntil(booking) > Date.now()) {
    return {
      rule: 'undo',
      label: `Free: you booked this less than ${RULES.undoMinutes} minutes ago`,
      hoursBefore: Math.max(0, +hoursBefore.toFixed(1)),
      fine: 0,
      waived: false,
      reliability: 0,
      strike: false,
      strikesAfter: activeStrikes(worker).length,
      willSuspend: false,
    };
  }
  const rule = cancelRuleFor(hoursBefore);
  const s = statsOf(worker);
  const canWaive =
    reason === 'emergency' && rule.fine > 0 && (!s.lastWaiverAt || Date.now() - s.lastWaiverAt > RULES.emergencyWaiverDays * DAY);
  const strikesAfter = activeStrikes(worker).length + (rule.strike ? 1 : 0);
  return {
    rule: rule.id,
    label: rule.label,
    hoursBefore: Math.max(0, +hoursBefore.toFixed(1)),
    fine: canWaive ? 0 : rule.fine,
    waived: canWaive,
    reliability: rule.reliability,
    strike: rule.strike,
    strikesAfter,
    willSuspend: rule.strike && strikesAfter >= RULES.strikesToSuspend,
  };
}

const clamp = (n) => Math.max(0, Math.min(100, n));

// Apply a penalty and return a summary. Fines go into the urgent-bonus pool
// that pays the replacement worker, so the no-show funds the fix.
export function applyPenalty(worker, { kind, fine = 0, reliability = 0, strike = false, jobId, bookingId, note, waived = false }) {
  const s = statsOf(worker);
  s.reliability = clamp(s.reliability + reliability);
  if (fine > 0) chargeToPlatform(worker, 'penalty', fine, { jobId, bookingId, note: note || 'Cancellation fine' });
  if (waived) s.lastWaiverAt = Date.now();
  if (strike) s.strikes.push({ at: Date.now(), kind, jobId });
  const entry = { at: Date.now(), kind, fine, reliability, strike, note, jobId };
  s.penalties.unshift(entry);
  s.penalties = s.penalties.slice(0, 30);

  let suspended = false;
  if (strike && activeStrikes(worker).length >= RULES.strikesToSuspend) {
    s.suspendedUntil = Date.now() + RULES.suspensionDays * DAY;
    suspended = true;
    notify(worker.id, {
      type: 'penalty',
      priority: 'high',
      title: `Account paused for ${RULES.suspensionDays} days`,
      body: `You reached ${RULES.strikesToSuspend} strikes in ${RULES.strikeWindowDays} days. You can take shifts again after the pause ends.`,
      link: '/w/profile',
    });
  }
  const parts = [];
  if (fine) parts.push(`₹${fine} fine`);
  if (reliability) parts.push(`${reliability} reliability`);
  if (strike) parts.push('1 strike');
  if (parts.length) {
    notify(worker.id, {
      type: 'penalty',
      title: `${note || 'Penalty applied'}`,
      body: `${parts.join(', ')}. Reliability is now ${s.reliability}/100.`,
      link: '/w/profile',
    });
  }
  save();
  return { ...entry, suspended };
}

export function rewardShift(worker, { onTime }) {
  const s = statsOf(worker);
  s.completed += 1;
  if (onTime) {
    s.onTime += 1;
    s.reliability = clamp(s.reliability + RULES.onTimeReward);
  } else {
    s.lateArrivals += 1;
    s.reliability = clamp(s.reliability + RULES.lateArrival.reliability);
  }
}

export function addRating(target, stars, { byName, text, tags = [], jobTitle, at = Date.now() }, prev = null) {
  const s = statsOf(target);
  const r = s.rating;
  if (prev) {
    // correcting a rating given moments ago: swap it, do not count it twice
    r.avg = +((r.avg * r.count - prev.stars + stars) / r.count).toFixed(2);
    const review = target.reviews?.find((v) => v.at === prev.at && v.byName === byName);
    if (review) Object.assign(review, { stars, text, tags, at });
    if (target.role === 'worker') s.reliability = clamp(s.reliability + ((stars === 5) - (prev.stars === 5)) * RULES.fiveStarReward);
    save();
    return;
  }
  r.avg = +((r.avg * r.count + stars) / (r.count + 1)).toFixed(2);
  r.count += 1;
  target.reviews ??= [];
  target.reviews.unshift({ stars, text, tags, byName, jobTitle, at });
  target.reviews = target.reviews.slice(0, 25);
  if (target.role === 'worker' && stars === 5) s.reliability = clamp(s.reliability + RULES.fiveStarReward);
  save();
}

// Ranking used for applicant lists and urgent dispatch (like Uber's dispatch score:
// closeness first, then quality signals).
export function matchScore(worker, job) {
  const s = statsOf(worker);
  const pos = worker.location || worker.home;
  const distanceKm = haversineKm(pos, job.location);
  const radius = worker.profile?.radiusKm || 15;
  const ratingPart = s.rating.count ? (s.rating.avg - 3) / 2 : 0.5; // 0..1
  const relPart = s.reliability / 100;
  const distPart = Math.max(0, 1 - distanceKm / Math.max(radius, 5));
  const skillPart = worker.profile?.skills?.includes(job.category) ? 1 : 0.3;
  const expPart = Math.min(1, s.completed / 40);
  const tierBonus = { Platinum: 1, Gold: 0.7, Silver: 0.4, Bronze: 0 }[tierOf(worker)] || 0;
  const score = 100 * (0.27 * ratingPart + 0.28 * relPart + 0.2 * distPart + 0.12 * skillPart + 0.06 * expPart + 0.07 * tierBonus);
  return { score: Math.round(Math.max(0, Math.min(100, score))), distanceKm: +distanceKm.toFixed(1) };
}
