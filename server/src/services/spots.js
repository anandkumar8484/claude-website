// Open spots on a shift, and who can take them. Two things can narrow them down:
//  - the business may ask for a number of men and women (job.split)
//  - a worker may be holding some for friends for a short while (booking.friend)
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
// A group is the worker who shared the link (the lead) and the friends who booked with it.
// Each friend's booking points at the lead's with friendOf.
export const friendsWelcome = (job) => job.friends !== false && job.slots >= RULES.friends.minSlots;
const WAITING = ['applied', 'standby'];
export const onShift = (b) => [...WAITING, ...CONFIRMED_STATES].includes(b.status);
export const groupIdOf = (b) => b.friendOf || b.id;

// Everyone else in this worker's group who is still on the shift
export const matesOf = (b) => bookingsForJob(b.jobId).filter((x) => x.id !== b.id && groupIdOf(x) === groupIdOf(b) && onShift(x));

// How many spots are being kept for friends who have not booked yet
export function heldBy(b) {
  if (!LIVE_STATES.includes(b.status) || !(b.friend?.heldUntil > Date.now())) return 0;
  return Math.max(0, (b.friend.want ?? 1) - matesOf(b).length);
}
export const holdsOn = (job, exceptId) => bookingsForJob(job.id).filter((b) => b.id !== exceptId && heldBy(b) > 0);

// Spots left for more friends, after everyone in the group who still waits for a yes
const freeFor = (lead, job) => Math.max(0, openSpots(job, lead.id) - [lead, ...matesOf(lead)].filter((b) => WAITING.includes(b.status)).length);

// How many friends this worker can bring in all, counting those who have booked.
// Never more than the shift has spots for, and only the lead invites.
export function friendRoom(b, job) {
  if (!friendsWelcome(job) || !['applied', 'confirmed', 'on_the_way'].includes(b.status) || job.startAt <= Date.now()) return 0;
  const joined = matesOf(b).length;
  if (b.friendOf && joined) return 0;
  return Math.max(joined, Math.min(RULES.friends.max, joined + freeFor(b, job)));
}
export const canInvite = (b, job) => friendRoom(b, job) > matesOf(b).length;

// Until when spots can be kept for friends. None are kept close to the start or during an
// urgent search, when an empty spot hurts the business most, nor when men and women have
// separate spots, since nobody knows yet which ones the friends need.
function holdUntil(job) {
  if (job.split?.male && job.split?.female) return 0;
  if (db.dispatches.some((d) => d.jobId === job.id && d.status === 'searching')) return 0;
  const until = Math.min(Date.now() + RULES.friends.holdMinutes * 60000, job.startAt - RULES.friends.noHoldMinutes * 60000);
  return until > Date.now() ? until : 0;
}

export function makeInvite(b, job, want = 1) {
  const joined = matesOf(b).length;
  if (!joined) b.friendOf = null; // the one who brought them has left, so they can start their own group
  b.friend ??= { code: null, heldUntil: 0 };
  b.friend.code ??= crypto.randomBytes(6).toString('base64url');
  b.friend.want = Math.max(joined, Math.min(want, friendRoom(b, job)));
  // the time starts once per booking, so spots cannot be kept back again and again
  if (b.status === 'confirmed' && !b.friend.held && openSpots(job) > 0) {
    b.friend.heldUntil = holdUntil(job);
    b.friend.held = true;
  }
  return b.friend;
}

// Coming alone after all: the old link stops working for the group and the spots open up again
export function dropInvite(b) {
  if (b.friend) Object.assign(b.friend, { code: null, heldUntil: 0, want: 0 });
}

// The booking a friend's link belongs to
export const findLink = (job, code, workerId) => (code ? bookingsForJob(job.id).find((b) => b.friend?.code === code && b.workerId !== workerId && ['applied', ...LIVE_STATES].includes(b.status)) || null : null);
export const groupFull = (lead) => matesOf(lead).length >= RULES.friends.max;
// The same, only while the group and the shift both have room for one more
export function findInvite(job, code, workerId) {
  const lead = findLink(job, code, workerId);
  return lead && !groupFull(lead) && freeFor(lead, job) > 0 ? lead : null;
}

// ------------------------------------------------------------ room
export const openSpots = (job, exceptId) => Math.max(0, jobCounts(job).slotsLeft - holdsOn(job, exceptId).reduce((n, b) => n + heldBy(b), 0));

// Spots this worker could take right now. `invite` is the booking whose friend they are.
export function roomFor(u, job, invite = null) {
  const open = openSpots(job, invite?.id);
  if (!job.split) return open;
  const left = splitLeft(job);
  return Math.min(open, KINDS.includes(genderOf(u)) ? left[genderOf(u)] : left.male + left.female);
}
