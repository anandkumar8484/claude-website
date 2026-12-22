// Open spots on a shift, and who can take them. Two things can narrow them down:
//  - the business may ask for a number of men and women (job.split)
//  - a worker may be holding one for a friend for a short while (booking.friend)
import crypto from 'node:crypto';
import { RULES } from '../config.js';
import { db, bookingsForJob } from '../db.js';
import { CONFIRMED_STATES, LIVE_STATES, jobCounts } from './views.js';

export const GENDERS = ['male', 'female', 'other'];
const KINDS = ['male', 'female'];
export const genderOf = (u) => u?.profile?.gender || null;

// ------------------------------------------------------------ men and women
// "Other", and anyone who has not said, is never turned away by a split.
export const fits = (u, job) => !job.split || !KINDS.includes(genderOf(u)) || job.split[genderOf(u)] > 0;

export function splitLeft(job) {
  if (!job.split) return null;
  const team = bookingsForJob(job.id).filter((b) => CONFIRMED_STATES.includes(b.status));
  return Object.fromEntries(KINDS.map((k) => [k, Math.max(0, job.split[k] - team.filter((b) => b.spot === k).length)]));
}

// Which kind of spot this worker fills once confirmed
export function spotFor(u, job) {
  if (!job.split) return null;
  if (KINDS.includes(genderOf(u))) return genderOf(u);
  const left = splitLeft(job);
  return left.female > left.male ? 'female' : 'male';
}

// ------------------------------------------------------------ friends
export const friendsWelcome = (job) => job.friends !== false && job.slots >= RULES.friends.minSlots;

// The other half of a pair, while they are still on the shift
export function partnerOf(b) {
  const id = b.friend?.bookingId || b.friendOf;
  const p = id && db.bookings.find((x) => x.id === id);
  return p && ['applied', 'standby', ...CONFIRMED_STATES].includes(p.status) ? p : null;
}

export const isHolding = (b) => LIVE_STATES.includes(b.status) && b.friend?.heldUntil > Date.now() && !partnerOf(b);
export const holdsOn = (job, exceptId) => bookingsForJob(job.id).filter((b) => b.id !== exceptId && isHolding(b));

// Until when a spot can be kept for a friend. None is kept close to the start or during an
// urgent search, when an empty spot hurts the business most, nor when men and women have
// separate spots, since nobody knows yet which one the friend needs.
function holdUntil(job) {
  if (job.split?.male && job.split?.female) return 0;
  if (db.dispatches.some((d) => d.jobId === job.id && d.status === 'searching')) return 0;
  const until = Math.min(Date.now() + RULES.friends.holdMinutes * 60000, job.startAt - RULES.friends.noHoldMinutes * 60000);
  return until > Date.now() ? until : 0;
}

export function makeInvite(b, job) {
  b.friend ??= { code: null, heldUntil: 0, bookingId: null };
  b.friend.code ??= crypto.randomBytes(6).toString('base64url');
  // one hold per booking, so a spot cannot be kept back again and again
  if (b.status === 'confirmed' && !b.friend.held && openSpots(job) > 0) {
    b.friend.heldUntil = holdUntil(job);
    b.friend.held = true;
  }
  return b.friend;
}

// Coming alone after all: the old link stops pairing and the spot opens up again
export function dropInvite(b) {
  if (b.friend) Object.assign(b.friend, { code: null, heldUntil: 0 });
}

export const findInvite = (job, code, workerId) =>
  code ? bookingsForJob(job.id).find((b) => b.friend?.code === code && b.workerId !== workerId && ['applied', ...LIVE_STATES].includes(b.status) && !partnerOf(b)) || null : null;

export const canInvite = (b, job) =>
  friendsWelcome(job) && ['applied', 'confirmed', 'on_the_way'].includes(b.status) && job.startAt > Date.now() && !partnerOf(b) && (isHolding(b) || openSpots(job) > 0);

// ------------------------------------------------------------ room
export const openSpots = (job, exceptId) => Math.max(0, jobCounts(job).slotsLeft - holdsOn(job, exceptId).length);

// Spots this worker could take right now. `invite` is the booking whose friend they are.
export function roomFor(u, job, invite = null) {
  const open = openSpots(job, invite?.id);
  if (!job.split) return open;
  const left = splitLeft(job);
  return Math.min(open, KINDS.includes(genderOf(u)) ? left[genderOf(u)] : left.male + left.female);
}
