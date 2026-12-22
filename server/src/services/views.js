// Shapes data for the client. Phone numbers never leave the server: like
// Swiggy/Uber number masking, all contact happens through in-app chat and calls.
import { db, getUser, bookingsForJob } from '../db.js';
import { RULES, PLANS } from '../config.js';
import { haversineKm, etaMinutes } from '../geo.js';
import { statsOf, tierOf, isPriorityTier, isInvited, canBookInstantly, undoUntil, activeStrikes, isSuspended, nextTierProgress } from './reliability.js';
import { shiftCost, shortBy, walletOf } from './wallet.js';
import { findInvite, findLink, fits, friendRoom, friendsWelcome, genderOf, groupFull, groupIdOf, heldBy, holdsOn, matesOf, onShift, openSpots, roomFor, splitLeft } from './spots.js';

export const CONFIRMED_STATES = ['confirmed', 'on_the_way', 'arrived', 'checked_in', 'completed'];
export const LIVE_STATES = ['confirmed', 'on_the_way', 'arrived', 'checked_in'];

const maskPhone = (p = '') => (p.length >= 4 ? `+91 ••••• •${p.slice(-4)}` : '');

export function publicUser(u, { withReviews = false } = {}) {
  if (!u) return null;
  const s = statsOf(u);
  const base = {
    id: u.id,
    role: u.role,
    name: u.name,
    city: u.city,
    isBot: !!u.isBot,
    joinedAt: u.createdAt,
    rating: s.rating,
  };
  if (u.role === 'worker') {
    Object.assign(base, {
      tier: tierOf(u),
      reliability: s.reliability,
      completed: s.completed,
      noShows: s.noShows,
      onTimeRate: s.completed ? Math.round((s.onTime / s.completed) * 100) : null,
      student: !!u.profile?.student,
      college: u.profile?.college || null,
      skills: u.profile?.skills || [],
      languages: u.profile?.languages || [],
      age: u.profile?.age || null,
      verified: u.profile?.verification === 'verified',
      bio: u.profile?.bio || '',
    });
  }
  if (u.role === 'employer') {
    Object.assign(base, {
      businessName: u.business?.name,
      businessType: u.business?.type,
      address: u.business?.address,
      verified: u.business?.verification === 'verified',
      hired: s.completed,
      cancellations: s.cancellations,
      plan: u.business?.plan || 'free',
    });
  }
  if (withReviews) base.reviews = (u.reviews || []).slice(0, 10);
  return base;
}

// The signed-in user's own view of themselves
export function selfUser(u) {
  const s = statsOf(u);
  const out = {
    ...publicUser(u, { withReviews: true }),
    phone: maskPhone(u.phone),
    onboarded: !!u.onboarded,
    home: u.home,
    location: u.location,
    online: !!u.online,
    wallet: walletOf(u),
    profile: u.profile || null,
    business: u.business || null,
    alerts: u.alerts || null,
    isDemo: !!u.isDemo,
  };
  if (u.role === 'worker') {
    out.trust = {
      strikes: activeStrikes(u).length,
      strikeLimit: RULES.strikesToSuspend,
      suspended: isSuspended(u),
      suspendedUntil: s.suspendedUntil,
      penalties: s.penalties.slice(0, 15),
      lateArrivals: s.lateArrivals,
      cancellations: s.cancellations,
      earned: s.earned,
      progress: nextTierProgress(u),
    };
  }
  if (u.role === 'employer') {
    out.planInfo = PLANS[u.business?.plan || 'free'];
  }
  return out;
}

export function employerMini(u) {
  if (!u) return null;
  const s = statsOf(u);
  return {
    id: u.id,
    name: u.business?.name || u.name,
    contactName: u.name,
    type: u.business?.type,
    rating: s.rating,
    verified: u.business?.verification === 'verified',
    isBot: !!u.isBot,
  };
}

export function jobCounts(job) {
  const bks = bookingsForJob(job.id);
  const confirmed = bks.filter((b) => CONFIRMED_STATES.includes(b.status)).length;
  return {
    confirmed,
    applied: bks.filter((b) => b.status === 'applied').length,
    standby: bks.filter((b) => b.status === 'standby').length,
    slotsLeft: Math.max(0, job.slots - confirmed),
  };
}

// A shift this worker already holds that runs at the same time as this one
export function overlapping(worker, job) {
  return db.bookings.find((b) => {
    if (b.workerId !== worker.id || b.jobId === job.id || !LIVE_STATES.includes(b.status)) return false;
    const j = db.jobs.find((x) => x.id === b.jobId);
    return j && j.startAt < job.endAt && j.endAt > job.startAt;
  });
}

export function jobView(job, viewer, { origin, friendCode } = {}) {
  const emp = getUser(job.employerId);
  const { checkinCode, invited, ...rest } = job;
  const out = {
    ...rest,
    hours: +((job.endAt - job.startAt) / 3600000).toFixed(1),
    employer: employerMini(emp),
    ...jobCounts(job),
    tasks: job.tasks || [],
    split: job.split || null,
    splitLeft: splitLeft(job),
    friends: friendsWelcome(job),
  };
  const isOwner = viewer && (viewer.id === job.employerId || viewer.role === 'admin');
  if (isOwner) {
    out.checkinCode = checkinCode;
    out.holds = holdsOn(job).map((b) => ({ name: getUser(b.workerId)?.name, spots: heldBy(b), until: b.friend.heldUntil }));
  }
  const dispatch = db.dispatches.find((d) => d.jobId === job.id && d.status === 'searching');
  if (dispatch && isOwner) out.dispatchId = dispatch.id;

  if (viewer?.role === 'worker') {
    const from = origin || viewer.location || viewer.home;
    if (from) {
      out.distanceKm = +haversineKm(from, job.location).toFixed(1);
      out.etaMin = etaMinutes(from, job.location);
    }
    const mine = db.bookings.find((b) => b.jobId === job.id && b.workerId === viewer.id && !['withdrawn'].includes(b.status));
    out.myBooking = mine ? { id: mine.id, status: mine.status, bonus: mine.bonus || 0, travelMode: mine.travelMode || null } : null;
    out.invited = isInvited(viewer, job);
    const invite = findInvite(job, friendCode, viewer.id);
    const link = findLink(job, friendCode, viewer.id);
    // the link still says who sent it when there is no room to join them any more
    if (link) out.friendInvite = { name: getUser(link.workerId)?.name, heldUntil: heldBy(link) ? link.friend.heldUntil : 0, full: invite ? null : groupFull(link) ? 'group' : 'spots' };
    // what this worker can take, so leave out spots meant for others
    out.slotsLeft = roomFor(viewer, job, invite);
    out.fits = fits(viewer, job);
    out.needsGender = !!job.split && !genderOf(viewer);
    // friends they could bring: one spot is theirs, the rest of the open ones can be shared
    out.friendRoom = out.friends && !invite ? Math.max(0, Math.min(RULES.friends.max, openSpots(job) - 1)) : 0;
    out.clash = !out.myBooking && !!overlapping(viewer, job);
    out.locked = job.earlyAccessUntil > Date.now() && !job.urgent && !isPriorityTier(viewer) && !out.invited;
    // true when one tap confirms the spot, false when the business has to approve first
    out.bookable = !out.locked && !out.clash && out.fits && !out.needsGender && job.status === 'open' && job.startAt > Date.now() && !!job.instantBook && out.slotsLeft > 0 && canBookInstantly(viewer, job) && !shortBy(emp, shiftCost(job, emp));
  }
  return out;
}

// Who this worker is coming with
export function groupView(b) {
  const mates = onShift(b) ? matesOf(b) : [];
  return mates.length ? { id: groupIdOf(b), lead: !b.friendOf, mates: mates.map((m) => ({ name: getUser(m.workerId)?.name, status: m.status, lead: !m.friendOf })) } : null;
}

export function bookingView(b, viewer) {
  const job = db.jobs.find((j) => j.id === b.jobId);
  const worker = getUser(b.workerId);
  const { friend, friendOf, ...rest } = b;
  const out = {
    ...rest,
    group: groupView(b),
    job: job ? jobView(job, viewer) : null,
    worker: publicUser(worker),
    employer: employerMini(getUser(b.employerId)),
  };
  if (viewer && viewer.id === b.employerId) out.gender = genderOf(worker); // only the business they booked with
  out.undoUntil = undoUntil(b);
  if (viewer?.role === 'worker' && job) {
    // the worker always sees the exact venue once booked
    out.job.address = job.address;
    out.friendRoom = friendRoom(b, job);
    // the link is only for the worker who made it
    if (friend?.code && b.workerId === viewer.id) out.invite = { code: friend.code, friends: friend.want ?? 1, heldUntil: heldBy(b) ? friend.heldUntil : 0 };
  }
  return out;
}
