// The shift lifecycle - the heart of the marketplace.
//
//   applied -> confirmed -> on_the_way -> arrived -> checked_in -> completed
//      |           |  \______________________/
//      |           |            |
//   rejected   cancelled     no_show  -> penalty + urgent replacement dispatch
//   withdrawn  (worker / employer)
//
// Mirrors a ride: booked -> captain en route -> arrived -> OTP -> trip -> paid.
import { db, uid, save, getUser, getJob, bookingsForJob } from '../db.js';
import { RULES, PLANS } from '../config.js';
import { HttpError, emitTo, emitJob, emitAdmin, notify, logEvent } from '../core.js';
import { haversineKm, etaMinutes, roadKm, pickTravelMode } from '../geo.js';
import { feeFor, holdEscrow, needMoney, refundEscrow, releaseEscrow, shiftCost, shortBy, takeHeldFee, chargeToPlatform, payFromPlatform, transfer, walletOf } from './wallet.js';
import { checkRewards } from './rewards.js';
import { statsOf, isSuspended, isPriorityTier, isInvited, canBookInstantly, undoUntil, previewCancel, applyPenalty, rewardShift, addRating, matchScore } from './reliability.js';
import { bookingView, jobView, jobCounts, overlapping, LIVE_STATES, CONFIRMED_STATES } from './views.js';
import { systemMessage, postMessage } from './chat.js';
import { startDispatch, stopDispatchForJob } from './dispatch.js';
import { canInvite, dropInvite, findInvite, fits, genderOf, groupIdOf, holdsOn, makeInvite, matesOf, openSpots, roomFor, splitLeft, spotFor } from './spots.js';
import { botEmployerReview, botEmployerOnArrived, botEmployerOnCheckIn, botWorkerOnConfirmed } from './bots.js';

const fail = (s, m) => {
  throw new HttpError(s, m);
};

export function fmtWhen(ms) {
  return new Date(ms).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}
export function fmtTime(ms) {
  return new Date(ms).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
}

const employerName = (job) => {
  const e = getUser(job.employerId);
  return e?.business?.name || e?.name || 'Employer';
};

// The worker is not doing this shift after all: the business gets the wage and the fee back
function giveBack(b, job, employer) {
  refundEscrow(employer, b.escrow + (b.feeHeld || 0), { jobId: job.id, bookingId: b.id });
  b.escrow = 0;
  b.feeHeld = 0;
}

export function emitBooking(b) {
  const worker = getUser(b.workerId);
  const employer = getUser(b.employerId);
  if (worker) emitTo(worker.id, 'booking:update', bookingView(b, worker));
  if (employer) emitTo(employer.id, 'booking:update', bookingView(b, employer));
}

export function emitJobUpdate(job) {
  const employer = getUser(job.employerId);
  if (employer) emitTo(employer.id, 'job:update', jobView(job, employer));
  emitJob(job.id, 'job:update', jobView(job, null));
}

export function newBooking(job, worker, { status = 'applied', note = '' } = {}) {
  const { score, distanceKm } = matchScore(worker, job);
  const b = {
    id: uid('bkg'),
    jobId: job.id,
    workerId: worker.id,
    employerId: job.employerId,
    status,
    note,
    score,
    distanceKm,
    bonus: 0,
    escrow: 0,
    createdAt: Date.now(),
  };
  db.bookings.push(b);
  return b;
}

const KIND = { male: 'men', female: 'women' };

// Why someone cannot be confirmed although the shift still has an open spot
function noRoomReason(worker, job) {
  if (jobCounts(job).slotsLeft <= 0) return 'All the spots are already filled.';
  if (!fits(worker, job)) return `The business asked for ${KIND[genderOf(worker) === 'male' ? 'female' : 'male']} for this shift.`;
  const hold = holdsOn(job)[0];
  if (hold && (!job.split || splitLeft(job)[spotFor(worker, job)] > 0)) return `The open spot is kept for a friend of ${getUser(hold.workerId)?.name} until ${fmtTime(hold.friend.heldUntil)}.`;
  return `All the spots for ${KIND[spotFor(worker, job)]} are filled.`;
}

// --------------------------------------------------------------- groups
const nameOf = (b) => getUser(b.workerId)?.name;
const namesOf = (list) => new Intl.ListFormat('en-IN').format(list.map(nameOf));

// The worker shares one link with up to three friends. Each friend signs in and books for
// themselves, so everyone on a shift has their own ID check and pay.
export function inviteFriends(b, want = 1) {
  const job = getJob(b.jobId);
  const mates = matesOf(b);
  if (want < 1 && !mates.length) return comeAlone(b);
  if (want < mates.length) fail(409, `${namesOf(mates)} already booked to come with you. Only they can cancel their own spot.`);
  if (want > mates.length && !canInvite(b, job)) fail(409, b.friendOf && mates.length ? `You are coming with ${namesOf(mates)}. Only the person who shared the shift can add friends.` : `There is no spot left for ${mates.length ? 'another' : 'a'} friend on this shift.`);
  makeInvite(b, job, want);
  emitBooking(b);
  emitJobUpdate(job);
  save();
  return b;
}

function comeAlone(b) {
  const mates = matesOf(b);
  if (mates.length) fail(409, `${namesOf(mates)} already booked to come with you. Only they can cancel their own spot.`);
  dropInvite(b);
  emitBooking(b);
  emitJobUpdate(getJob(b.jobId));
  save();
  return b;
}

function tellGroup(b, reason) {
  for (const m of matesOf(b)) {
    notify(m.workerId, { type: 'booking', title: `${nameOf(b)} is not coming with you`, body: `${reason} Your own spot has not changed.`, link: `/w/shifts/${m.id}` });
    emitBooking(m);
  }
}

// The business says yes to a whole group at once, or to nobody if they do not all fit
export function confirmGroup(b) {
  const job = getJob(b.jobId);
  // people who said man or woman first, so anyone else gets whichever spot is left
  const waiting = [b, ...matesOf(b)].filter((x) => ['applied', 'standby'].includes(x.status)).sort((x, y) => !!KIND[genderOf(getUser(y.workerId))] - !!KIND[genderOf(getUser(x.workerId))]);
  if (!waiting.length) fail(409, 'Nobody in this group is waiting for a yes.');
  const left = openSpots(job, groupIdOf(b));
  if (left < waiting.length) fail(409, `This group needs ${waiting.length} spots and ${left ? `only ${left} ${left > 1 ? 'are' : 'is'}` : 'none are'} open.${left ? ' You can still confirm them one by one.' : ''}`);
  for (const k of job.split ? Object.keys(KIND) : []) {
    const need = waiting.filter((x) => genderOf(getUser(x.workerId)) === k).length;
    if (need > splitLeft(job)[k]) fail(409, `This group needs ${need} spots for ${KIND[k]} and ${splitLeft(job)[k] || 'none'} ${splitLeft(job)[k] === 1 ? 'is' : 'are'} open. You can still confirm them one by one.`);
  }
  const employer = getUser(job.employerId);
  needMoney(employer, shiftCost(job, employer) * waiting.length, `confirm ${waiting.length > 1 ? `all ${waiting.length} of them` : nameOf(waiting[0])}`);
  for (const x of waiting) confirmBooking(x, job);
  return { confirmed: waiting.length, names: waiting.map(nameOf) };
}

// ---------------------------------------------------------------- apply
export function applyToJob(worker, job, note = '', { friends = 0, friendCode = '' } = {}) {
  if (worker.role !== 'worker') fail(403, 'Only workers can apply to shifts.');
  if (!worker.onboarded) fail(400, 'Finish your profile before applying.');
  if (isSuspended(worker)) fail(403, `Your account is paused until ${fmtWhen(statsOf(worker).suspendedUntil)} because of repeated no-shows or last-minute cancellations.`);
  if (['cancelled', 'completed'].includes(job.status)) fail(409, 'This shift is closed.');
  if (job.startAt < Date.now()) fail(409, 'This shift has already started.');
  const existing = db.bookings.find((b) => b.jobId === job.id && b.workerId === worker.id && !['withdrawn'].includes(b.status));
  if (existing) fail(409, existing.status === 'rejected' ? 'The employer has already picked other workers for this shift.' : 'You have already applied to this shift.');
  if (job.earlyAccessUntil > Date.now() && !job.urgent && !isPriorityTier(worker) && !isInvited(worker, job)) {
    const mins = Math.ceil((job.earlyAccessUntil - Date.now()) / 60000);
    fail(403, `Gold and Platinum workers get first pick of new shifts. This one opens for you in ${mins} min.`);
  }
  const clash = overlapping(worker, job);
  if (clash) fail(409, `You already have a shift at this time (${getJob(clash.jobId)?.title}).`);
  if (!fits(worker, job)) fail(409, noRoomReason(worker, job));
  if (job.split && !genderOf(worker)) fail(400, 'This shift has separate spots for men and women. Choose yours on the shift page first.');

  const invite = findInvite(job, friendCode, worker.id);
  const b = newBooking(job, worker, { note: String(note || '').slice(0, 300) });
  if (invite) {
    // joining the group frees one spot that was kept for it, so the friend can take it now
    b.friendOf = invite.id;
    invite.friend.want = Math.max(invite.friend.want ?? 1, matesOf(invite).length);
  }
  const mates = invite ? matesOf(b) : [];
  const employer = getUser(job.employerId);
  const s = statsOf(worker);
  let instant = false;
  const wouldBook = job.instantBook && canBookInstantly(worker, job) && roomFor(worker, job) > 0;
  const short = shortBy(employer, shiftCost(job, employer));
  if (wouldBook && !short) {
    confirmBooking(b, job, { source: 'instant' });
    instant = true;
    notify(employer.id, {
      type: 'applicant',
      title: `${worker.name} booked your shift`,
      body: `${invite ? `Coming with ${namesOf(mates)}. ` : ''}${s.rating.count ? `${s.rating.avg.toFixed(1)}★, ` : ''}${s.reliability}% reliable, ${b.distanceKm} km away. ${jobCounts(job).slotsLeft ? `${jobCounts(job).slotsLeft} spots left` : 'All spots are filled'} for ${job.title}.`,
      link: `/e/jobs/${job.id}`,
    });
  } else {
    notify(employer.id, {
      type: 'applicant',
      title: `New applicant: ${worker.name}`,
      body: `${invite ? `Wants to come with ${namesOf(mates)}. ` : ''}${s.rating.count ? `${s.rating.avg.toFixed(1)}★, ` : ''}${s.reliability}% reliable, ${b.distanceKm} km away. ${job.title}.${wouldBook ? ` Add ₹${short} to your wallet to confirm them.` : ''}`,
      link: `/e/jobs/${job.id}?tab=applicants`,
    });
    systemMessage(b, `${worker.name} applied for this shift.${b.note ? ` Note: "${b.note}"` : ''}`);
    if (employer.isBot) botEmployerReview(b);
  }
  for (const m of mates) {
    notify(m.workerId, { type: 'booking', title: instant ? `${worker.name} is coming with you` : `${worker.name} asked to come with you`, body: instant ? `They booked their own spot for ${job.title}.` : 'The business has to say yes to them first.', link: `/w/shifts/${m.id}` });
    emitBooking(m);
  }
  if (!invite && friends > 0 && canInvite(b, job)) makeInvite(b, job, friends);
  emitBooking(b);
  emitJobUpdate(job);
  logEvent('applied', `${worker.name} applied to ${job.title} (${job.city})${instant ? ' and was booked in one tap' : ''}`, { jobId: job.id });
  save();
  return b;
}

// -------------------------------------------------------------- confirm
export function confirmBooking(b, job, { bonus = 0, source = 'employer' } = {}) {
  const employer = getUser(job.employerId);
  const worker = getUser(b.workerId);
  if (!['applied', 'standby'].includes(b.status)) fail(409, 'This worker is no longer available for this shift.');
  if (jobCounts(job).slotsLeft <= 0) fail(409, 'All slots are filled. Add this worker as standby instead.');
  if (roomFor(worker, job) <= 0) fail(409, noRoomReason(worker, job));
  const fee = feeFor(job, employer);
  needMoney(employer, job.pay + fee, `confirm ${worker.name}`);
  holdEscrow(employer, job.pay, fee, { jobId: job.id, bookingId: b.id });
  b.escrow = job.pay;
  b.feeHeld = fee;
  b.bonus = bonus;
  b.status = 'confirmed';
  b.confirmedAt = Date.now();
  b.source = source;
  if (job.split) b.spot = spotFor(worker, job);
  if (jobCounts(job).slotsLeft === 0 && job.status === 'open') job.status = 'filled';

  notify(worker.id, {
    type: 'booking',
    priority: 'high',
    title: bonus ? `Urgent shift confirmed: ₹${job.pay + bonus}` : `You're hired: ${job.title}`,
    body: `${employerName(job)}, ${fmtWhen(job.startAt)}. Reach 15 minutes early and ask the manager for the check-in code.`,
    link: `/w/shifts/${b.id}`,
  });
  systemMessage(
    b,
    `Shift confirmed${source === 'instant' ? ' in one tap' : ''}. ₹${job.pay} is held in escrow${bonus ? ` plus a ₹${bonus} urgent bonus` : ''} and is paid out as soon as the shift is closed.`,
  );
  emitBooking(b);
  emitJobUpdate(job);
  logEvent('confirmed', `${worker.name} confirmed for ${job.title} (${job.city})`, { jobId: job.id });
  if (worker.isBot) {
    if (!b.travelMode) b.travelMode = pickTravelMode(roadKm(worker.location || worker.home, job.location));
    botWorkerOnConfirmed(b);
  }
  save();
  return b;
}

export function setStandby(b) {
  if (b.status !== 'applied') fail(409, 'Only applicants can be put on standby.');
  const job = getJob(b.jobId);
  b.status = 'standby';
  notify(b.workerId, {
    type: 'booking',
    title: `You're on standby: ${job.title}`,
    body: 'If a confirmed worker drops out, you get the shift first. Keep your phone close.',
    link: `/w/shifts/${b.id}`,
  });
  systemMessage(b, 'Added as a standby worker. You will be moved up automatically if someone drops out.');
  emitBooking(b);
  emitJobUpdate(job);
  save();
  return b;
}

export function rejectBooking(b) {
  if (!['applied', 'standby'].includes(b.status)) fail(409, 'Only pending applicants can be declined.');
  const job = getJob(b.jobId);
  b.status = 'rejected';
  notify(b.workerId, { type: 'booking', title: `Not selected: ${job.title}`, body: 'The employer filled this shift. New shifts near you are waiting.', link: '/w' });
  emitBooking(b);
  emitJobUpdate(job);
  save();
  return b;
}

// --------------------------------------------------------------- cancel
const REASONS = {
  emergency: 'Medical or family emergency',
  transport: 'Transport problem',
  clash: 'Exam or college clash',
  personal: 'Personal reason',
  other: 'Other reason',
};

export function cancelByWorker(b, reason = 'other', note = '') {
  const job = getJob(b.jobId);
  const worker = getUser(b.workerId);
  const employer = getUser(b.employerId);
  if (['applied', 'standby'].includes(b.status)) {
    b.status = 'withdrawn';
    tellGroup(b, 'They took back their application.');
    emitBooking(b);
    emitJobUpdate(job);
    save();
    return { penalty: null, withdrawn: true };
  }
  if (!['confirmed', 'on_the_way', 'arrived'].includes(b.status)) fail(409, 'This shift can no longer be cancelled.');
  // Wrong tap: undo the booking as if it never happened, no fine and no record
  if (undoUntil(b) > Date.now()) {
    giveBack(b, job, employer);
    b.status = 'withdrawn';
    if (job.status === 'filled') job.status = 'open';
    notify(employer.id, { type: 'applicant', title: `${worker.name} undid their booking`, body: `The spot is open again for ${job.title}. Your ₹${job.pay} is back in your wallet.`, link: `/e/jobs/${job.id}` });
    systemMessage(b, `${worker.name} undid this booking a few minutes after making it.`);
    tellGroup(b, 'They undid their booking.');
    emitBooking(b);
    emitJobUpdate(job);
    save();
    return { penalty: null, withdrawn: true, undone: true };
  }
  const p = previewCancel(worker, job, reason, b);
  giveBack(b, job, employer);
  b.status = 'cancelled';
  b.cancelledBy = 'worker';
  b.cancelledAt = Date.now();
  b.cancelReason = REASONS[reason] || REASONS.other;
  b.cancelNote = note;
  statsOf(worker).cancellations += 1;
  const penalty = applyPenalty(worker, {
    kind: p.rule,
    fine: p.fine,
    reliability: p.reliability,
    strike: p.strike,
    waived: p.waived,
    jobId: job.id,
    bookingId: b.id,
    note: p.label,
  });
  if (job.status === 'filled') job.status = 'open';

  const soon = job.startAt - Date.now() < 48 * 3600000 && job.endAt > Date.now();
  notify(employer.id, {
    type: 'cancel',
    priority: 'high',
    title: `${worker.name} cancelled: ${job.title}`,
    body: soon
      ? `Reason: ${b.cancelReason}. We are already searching for a replacement nearby. No urgent fee for you.`
      : `Reason: ${b.cancelReason}. Your shift is open again and workers on the waitlist have been alerted.`,
    link: `/e/jobs/${job.id}`,
  });
  systemMessage(b, `${worker.name} cancelled this shift. Reason: ${b.cancelReason}.`);
  tellGroup(b, 'They cancelled.');
  emitBooking(b);
  emitJobUpdate(job);
  logEvent('worker_cancelled', `${worker.name} cancelled ${job.title} (${p.label})`, { jobId: job.id, severity: 'warn' });

  let dispatch = null;
  if (soon) dispatch = startDispatch(job, { reason: 'worker_cancelled', needed: 1, fundedBonus: p.fine, waiveFee: true });
  save();
  return { penalty, dispatchId: dispatch?.id || null };
}

export function markNoShow(b, { by = 'system' } = {}) {
  const job = getJob(b.jobId);
  const worker = getUser(b.workerId);
  const employer = getUser(b.employerId);
  // reached the venue but never checked in: the business can say so once the shift is over
  const neverWorked = b.status === 'arrived' && by === 'employer' && Date.now() > job.endAt;
  if (!['confirmed', 'on_the_way'].includes(b.status) && !neverWorked) fail(409, 'Only confirmed workers who have not arrived can be marked as no-show.');
  giveBack(b, job, employer);
  b.status = 'no_show';
  b.noShowAt = Date.now();
  statsOf(worker).noShows += 1;
  applyPenalty(worker, { kind: 'no_show', ...RULES.noShow, jobId: job.id, bookingId: b.id, note: 'No-show penalty' });
  if (job.status === 'filled') job.status = 'open';
  notify(employer.id, {
    type: 'cancel',
    priority: 'high',
    title: neverWorked ? `${worker.name} marked as did not work` : `${worker.name} did not show up`,
    body: neverWorked ? 'Their wage is back in your wallet.' : 'Your wages are back in your wallet and we are dispatching a replacement right now. The urgent bonus is paid from the no-show fine.',
    link: `/e/jobs/${job.id}`,
  });
  systemMessage(b, `${worker.name} was marked as a no-show${by === 'employer' ? ' by the employer' : ''}.`);
  emitBooking(b);
  emitJobUpdate(job);
  logEvent('no_show', `${worker.name} no-show for ${job.title} (${job.city})`, { jobId: job.id, severity: 'error' });
  let dispatch = null;
  if (job.endAt > Date.now() + 3600000) {
    dispatch = startDispatch(job, { reason: 'no_show', needed: 1, fundedBonus: RULES.noShow.fine, waiveFee: true });
  }
  save();
  return { dispatchId: dispatch?.id || null };
}

export function cancelByEmployer(b, reason = 'Plans changed', { wholeShift = false } = {}) {
  const job = getJob(b.jobId);
  const worker = getUser(b.workerId);
  const employer = getUser(b.employerId);
  if (['applied', 'standby'].includes(b.status)) return rejectBooking(b);
  if (!['confirmed', 'on_the_way', 'arrived'].includes(b.status)) fail(409, 'This booking can no longer be cancelled.');
  giveBack(b, job, employer);
  const hoursBefore = (job.startAt - Date.now()) / 3600000;
  let compensation = 0;
  if (hoursBefore < RULES.employerCancel.noticeHours) {
    compensation = RULES.employerCancel.compensation;
    transfer(employer, worker, 'compensation', compensation, { jobId: job.id, note: 'Late cancellation by employer' });
  }
  b.status = 'cancelled';
  b.cancelledBy = 'employer';
  b.cancelledAt = Date.now();
  b.cancelReason = reason;
  statsOf(employer).cancellations += 1;
  if (job.status === 'filled') job.status = 'open';
  notify(worker.id, {
    type: 'cancel',
    priority: 'high',
    title: `Shift cancelled by employer: ${job.title}`,
    body: compensation ? `You received ₹${compensation} compensation for the short notice.` : 'No penalty for you. Find another shift nearby.',
    link: '/w',
  });
  systemMessage(b, `The employer cancelled this booking.${compensation ? ` ₹${compensation} compensation was paid to ${worker.name}.` : ''}`);
  if (!wholeShift) tellGroup(b, 'The business removed them.');
  emitBooking(b);
  emitJobUpdate(job);
  save();
  return { compensation };
}

export function cancelJob(job) {
  // people already at work must be paid, so the shift is finished, not cancelled
  if (bookingsForJob(job.id).some((b) => b.status === 'checked_in')) fail(409, 'Someone is already working on this shift. Finish it and pay them instead.');
  for (const b of bookingsForJob(job.id)) {
    if (['confirmed', 'on_the_way', 'arrived'].includes(b.status)) cancelByEmployer(b, 'Shift cancelled', { wholeShift: true });
    else if (['applied', 'standby'].includes(b.status)) rejectBooking(b);
  }
  stopDispatchForJob(job.id);
  job.status = 'cancelled';
  emitJobUpdate(job);
  logEvent('job_cancelled', `${employerName(job)} cancelled ${job.title}`, { jobId: job.id });
  save();
}

// ---------------------------------------------------------- shift day
export const TRAVEL_MODES = { walk: 'on foot', own: 'on their own bike', biketaxi: 'by bike taxi', auto: 'by auto rickshaw', transit: 'by bus or metro' };

// The worker says how they will come before leaving, so the business knows early.
export function setTravelPlan(b, travelMode) {
  if (!TRAVEL_MODES[travelMode]) fail(400, 'Pick one of the travel options.');
  if (b.status !== 'confirmed') fail(409, 'You can change how you travel only before you start the journey.');
  if (b.travelMode === travelMode) return;
  b.travelMode = travelMode;
  emitBooking(b);
  save();
}

export function startJourney(b, { travelMode, eta } = {}) {
  if (b.status !== 'confirmed') fail(409, 'You can start the journey only for a confirmed shift.');
  const job = getJob(b.jobId);
  const worker = getUser(b.workerId);
  b.status = 'on_the_way';
  b.startedAt = Date.now();
  if (TRAVEL_MODES[travelMode]) b.travelMode = travelMode;
  const from = worker.location || worker.home;
  b.eta = Number.isFinite(eta) && eta > 0 ? Math.round(eta) : etaMinutes(from, job.location);
  const how = b.travelMode ? ` ${TRAVEL_MODES[b.travelMode]}` : '';
  notify(b.employerId, {
    type: 'tracking',
    title: `${worker.name} is on the way${how}`,
    body: `About ${b.eta} min away. Watch them live on the map.`,
    link: `/e/jobs/${job.id}`,
  });
  systemMessage(b, `${worker.name} started the journey${how}. Live location is on.`);
  emitBooking(b);
  save();
  return b;
}

export function updateWorkerLocation(worker, b, pos, etaOverride) {
  worker.location = { lat: +pos.lat, lng: +pos.lng, at: Date.now() };
  if (b) {
    const job = getJob(b.jobId);
    b.lastLocation = worker.location;
    b.distanceLeftKm = +roadKm(pos, job.location).toFixed(2);
    b.eta = etaOverride ?? etaMinutes(pos, job.location);
    emitJob(job.id, 'location', {
      role: 'worker',
      userId: worker.id,
      bookingId: b.id,
      name: worker.name,
      lat: worker.location.lat,
      lng: worker.location.lng,
      heading: pos.heading ?? null,
      eta: b.eta,
      distanceKm: b.distanceLeftKm,
      status: b.status,
      at: worker.location.at,
    });
  }
  emitAdmin('admin:location', { id: worker.id, name: worker.name, lat: worker.location.lat, lng: worker.location.lng, live: !!b });
}

function mustBeAtVenue(at, job) {
  const meters = Math.round(haversineKm(at, job.location) * 1000);
  if (meters > RULES.geofenceMeters) fail(400, `You are ${meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`} from the venue. Get within ${RULES.geofenceMeters} m first.`);
}

export function markArrived(b, pos) {
  if (!['on_the_way', 'confirmed'].includes(b.status)) fail(409, 'You can mark arrival only while on the way.');
  const job = getJob(b.jobId);
  const worker = getUser(b.workerId);
  mustBeAtVenue(pos || worker.location, job);
  if (b.status === 'confirmed') b.startedAt = Date.now();
  b.status = 'arrived';
  b.arrivedAt = Date.now();
  b.eta = 0;
  notify(b.employerId, {
    type: 'tracking',
    priority: 'high',
    title: `${worker.name} has arrived`,
    body: `Share check-in code ${job.checkinCode} with them at the venue.`,
    link: `/e/jobs/${job.id}`,
  });
  systemMessage(b, `${worker.name} reached the venue.`);
  emitBooking(b);
  const employer = getUser(b.employerId);
  if (employer?.isBot) botEmployerOnArrived(b);
  save();
  return b;
}

// One step at the door. The venue's code proves the worker is there, so there is no
// separate "I have arrived" tap: entering it marks arrival and starts the shift.
// If the worker has no phone or signal, the business can check them in instead.
export function checkIn(b, code, { pos = null, byEmployer = false } = {}) {
  if (!['confirmed', 'on_the_way', 'arrived'].includes(b.status)) fail(409, 'This shift is not waiting for a check-in.');
  const job = getJob(b.jobId);
  const worker = getUser(b.workerId);
  const early = b.status !== 'arrived';
  if (early && job.startAt - Date.now() > RULES.checkInOpensHours * 3600000) fail(409, `Check-in opens ${RULES.checkInOpensHours} hours before the shift starts.`);
  if (!byEmployer) {
    if (b.codeLockedUntil > Date.now()) fail(429, 'Too many wrong codes. Wait 10 minutes, or ask the manager to check you in from their app.');
    if (String(code).trim() !== String(job.checkinCode)) {
      b.codeMisses = (b.codeMisses || 0) + 1;
      if (b.codeMisses >= RULES.codeTries) {
        b.codeMisses = 0;
        b.codeLockedUntil = Date.now() + 10 * 60000;
      }
      save();
      fail(400, 'That code is not right. Ask the manager at the venue for the 4-digit check-in code.');
    }
    if (early && pos) mustBeAtVenue(pos, job);
  }
  if (early) {
    b.startedAt ??= Date.now();
    b.arrivedAt = Date.now();
    b.eta = 0;
  }
  b.checkInBy = byEmployer ? 'employer' : early && !pos ? 'code' : 'code_gps';
  b.status = 'checked_in';
  b.checkInAt = Date.now();
  const lateMin = Math.round((b.checkInAt - job.startAt) / 60000);
  b.late = lateMin > RULES.lateAfterMinutes;
  b.lateMinutes = Math.max(0, lateMin);
  notify(b.employerId, {
    type: 'tracking',
    title: `${worker.name} checked in${b.late ? `, ${lateMin} min late` : ' on time'}`,
    body: `Close the shift when work is done to release ₹${b.escrow + (b.bonus || 0)}.`,
    link: `/e/jobs/${job.id}`,
  });
  systemMessage(b, `${worker.name} checked in${b.late ? ` ${lateMin} minutes late` : ' on time'}. Shift started.`);
  emitBooking(b);
  logEvent('checked_in', `${worker.name} checked in at ${employerName(job)}`, { jobId: job.id });
  const employer = getUser(b.employerId);
  if (employer?.isBot) botEmployerOnCheckIn(b);
  save();
  return b;
}

export function completeBooking(b, { auto = false } = {}) {
  if (!['checked_in', 'arrived'].includes(b.status)) fail(409, 'Only checked-in workers can be paid out.');
  const job = getJob(b.jobId);
  const worker = getUser(b.workerId);
  const employer = getUser(b.employerId);
  const plan = PLANS[employer.business?.plan || 'free'];
  const owed = Math.max(0, -walletOf(worker).balance); // an unpaid fine is settled first
  releaseEscrow(employer, worker, b.escrow, { jobId: job.id, bookingId: b.id });
  const feeMeta = { jobId: job.id, bookingId: b.id, note: `${Math.round(plan.feePct * 100)}% service fee` };
  // never more than was held for it. Bookings from before the fee was held pay it from the balance, as far as that goes.
  const held = b.feeHeld;
  const fee = Math.min(feeFor(job, employer), held ?? Math.max(0, walletOf(employer).balance));
  if (held === undefined) chargeToPlatform(employer, 'fee', fee, feeMeta);
  else takeHeldFee(employer, held, fee, feeMeta);
  b.feeHeld = 0;
  if (b.bonus) payFromPlatform(worker, 'bonus', b.bonus, { jobId: job.id, bookingId: b.id, note: 'Urgent shift bonus' });
  const paid = b.escrow + (b.bonus || 0);
  // The pay stays in the worker's wallet. They send it to their UPI themselves.
  b.paid = paid;
  b.fee = fee;
  b.escrow = 0;
  b.status = 'completed';
  b.completedAt = Date.now();
  rewardShift(worker, { onTime: !b.late });
  statsOf(worker).earned += paid;
  checkRewards(worker);
  statsOf(employer).completed += 1;
  notify(worker.id, {
    type: 'payment',
    priority: 'high',
    title: `₹${paid} added to your wallet`,
    body: `${job.title} is done${auto ? ' (closed automatically)' : ''}.${owed ? ` ₹${Math.min(owed, paid)} cleared what you owed.` : ''} Rate ${employerName(job)} to help other workers.`,
    link: `/w/shifts/${b.id}`,
  });
  notify(employer.id, {
    type: 'payment',
    title: `Shift closed: ${worker.name}`,
    body: `₹${b.paid} paid to the worker, ₹${fee} service fee. Rate ${worker.name} to improve future matches.`,
    link: `/e/jobs/${job.id}`,
  });
  systemMessage(b, `Shift closed. ₹${paid} paid to ${worker.name}.`);
  const stillLive = bookingsForJob(job.id).some((x) => LIVE_STATES.includes(x.status));
  // The shift is closed once nobody is still working it, either because it has
  // started or because every spot was filled and everyone has now been paid.
  if (!stillLive && (Date.now() > job.startAt || jobCounts(job).slotsLeft === 0)) {
    job.status = 'completed';
    job.closedAt = Date.now();
    stopDispatchForJob(job.id);
    for (const x of bookingsForJob(job.id)) if (['applied', 'standby'].includes(x.status)) rejectBooking(x);
  }
  emitBooking(b);
  emitJobUpdate(job);
  logEvent('completed', `${worker.name} paid ₹${paid} by ${employerName(job)}`, { jobId: job.id });
  save();
  return b;
}

// Everyone who checked in is paid in one tap. Someone who only reached the venue
// is left for the business to decide, since nothing shows that they worked.
export function closeShift(job) {
  const crew = bookingsForJob(job.id).filter((b) => b.status === 'checked_in');
  if (!crew.length) fail(409, 'Nobody has checked in yet, so there is nobody to pay.');
  for (const b of crew) completeBooking(b);
  return { workers: crew.length, total: crew.reduce((s, b) => s + b.paid, 0), fee: crew.reduce((s, b) => s + b.fee, 0) };
}

// Fill the open spots with the best-ranked applicants in one tap
export function confirmBest(job) {
  const employer = getUser(job.employerId);
  const queue = bookingsForJob(job.id)
    .filter((b) => ['standby', 'applied'].includes(b.status))
    .sort((a, b) => (b.status === 'standby') - (a.status === 'standby') || b.score - a.score);
  const cost = shiftCost(job, employer);
  const names = [];
  let short = 0;
  for (const b of queue) {
    if (jobCounts(job).slotsLeft <= 0) break;
    if (roomFor(getUser(b.workerId), job) <= 0) continue; // no spot of their kind, or it is held for a friend
    if (shortBy(employer, cost)) {
      short = shortBy(employer, cost * Math.min(jobCounts(job).slotsLeft, queue.length - names.length));
      break;
    }
    confirmBooking(b, job);
    names.push(getUser(b.workerId)?.name);
  }
  if (!names.length && short) needMoney(employer, walletOf(employer).balance + short, 'confirm them');
  if (!names.length) fail(409, queue.length ? noRoomReason(getUser(queue[0].workerId), job) : 'There is nobody waiting to be confirmed.');
  return { confirmed: names.length, names, short };
}

export function rateBooking(b, by, { stars, text = '', tags = [] }) {
  stars = Math.max(1, Math.min(5, Math.round(Number(stars))));
  if (!Number.isFinite(stars)) fail(400, 'Choose between 1 and 5 stars.');
  text = String(text).slice(0, 300);
  const at = Date.now();
  // one tap saves a rating, so a wrong tap can be corrected for a few minutes
  const locked = (prev) => prev && at - prev.at > RULES.undoMinutes * 60000;
  if (b.status !== 'completed') fail(409, 'You can rate after the shift is closed.');
  const job = getJob(b.jobId);
  if (by.id === b.employerId) {
    const prev = b.ratedByEmployer;
    if (locked(prev)) fail(409, 'You have already rated this worker.');
    b.ratedByEmployer = { stars, text, tags, at };
    addRating(getUser(b.workerId), stars, { byName: by.business?.name || by.name, text, tags, jobTitle: job.title, at }, prev);
    if (prev?.stars !== stars) notify(b.workerId, { type: 'rating', title: `You got ${stars}★ from ${by.business?.name || by.name}`, body: text || 'Keep it up.', link: '/w/profile' });
  } else if (by.id === b.workerId) {
    const prev = b.ratedByWorker;
    if (locked(prev)) fail(409, 'You have already rated this employer.');
    b.ratedByWorker = { stars, text, tags, at };
    addRating(getUser(b.employerId), stars, { byName: by.name, text, tags, jobTitle: job.title, at }, prev);
  } else fail(403, 'Not your shift.');
  emitBooking(b);
  save();
  return b;
}
