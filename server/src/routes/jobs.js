import { Router } from 'express';
import crypto from 'node:crypto';
import { db, uid, save, getUser, getJob, bookingsForJob } from '../db.js';
import { CATEGORIES, CITIES, PLANS, TIERS, RULES, suggestPay, fillOutlook, nearestCity } from '../config.js';
import { HttpError, logEvent, notify } from '../core.js';
import { ah, auth, authOptional, requireRole, num } from '../http.js';
import { haversineKm } from '../geo.js';
import { groupView, jobView, publicUser, LIVE_STATES, CONFIRMED_STATES } from '../services/views.js';
import { applyToJob, cancelJob, closeShift, confirmBest, emitJobUpdate, fmtWhen } from '../services/shifts.js';
import { activeDispatchFor, startDispatch, latestDispatchFor, dispatchView } from '../services/dispatch.js';
import { chargeToPlatform, needMoney, shiftCost } from '../services/wallet.js';
import { alertWorkersForJob } from '../services/alerts.js';
import { botsApplyToJob } from '../services/bots.js';
import { fits, genderOf, holdsOn, openSpots } from '../services/spots.js';
import { cancelPay } from '../services/reliability.js';

const r = Router();
const fail = (s, m) => {
  throw new HttpError(s, m);
};

// ------------------------------------------------------------------ meta
r.get('/meta', (_req, res) => {
  res.json({
    categories: CATEGORIES,
    cities: CITIES,
    plans: PLANS,
    tiers: TIERS,
    rules: {
      cancellation: RULES.cancellation.map((c) => ({ ...c, minHours: Number.isFinite(c.minHours) ? c.minHours : null })),
      noShow: RULES.noShow,
      strikesToSuspend: RULES.strikesToSuspend,
      strikeWindowDays: RULES.strikeWindowDays,
      suspensionDays: RULES.suspensionDays,
      geofenceMeters: RULES.geofenceMeters,
      noShowGraceMinutes: RULES.noShowGraceMinutes,
      boostFee: RULES.boostFee,
      instantPayoutFee: RULES.instantPayoutFee,
      employerCancel: RULES.employerCancel,
      dispatch: RULES.dispatch,
      earlyAccessMinutes: RULES.earlyAccessMinutes,
      minAge: RULES.minAge,
      instantBook: RULES.instantBook,
      sorryCredit: RULES.sorryCredit,
      undoMinutes: RULES.undoMinutes,
      friends: RULES.friends,
      topUp: RULES.topUp,
      checkInOpensHours: RULES.checkInOpensHours,
      autoCompleteHours: RULES.autoCompleteHours,
      arrivedOnlyHours: RULES.arrivedOnlyHours,
    },
  });
});

r.get('/meta/suggest-pay', (req, res) => {
  const s = suggestPay({ category: req.query.category, city: req.query.city, hours: num(req.query.hours, 6), startAt: num(req.query.startAt, Date.now()) });
  const pay = num(req.query.pay, 0);
  res.json({ ...s, outlook: pay ? fillOutlook(pay, s.recommended) : null });
});

// ------------------------------------------------------------- public
r.get('/public/jobs', (req, res) => {
  const now = Date.now();
  const list = db.jobs
    .filter((j) => j.status === 'open' && j.startAt > now)
    .sort((a, b) => a.startAt - b.startAt)
    .slice(0, 40)
    .sort(() => Math.random() - 0.5)
    .slice(0, num(req.query.limit, 6))
    .map((j) => {
      const v = jobView(j, null);
      const area = (j.address.split(',')[1] || j.city).trim();
      return { ...v, address: area === j.city ? j.city : `${area}, ${j.city}` };
    });
  res.json({ jobs: list });
});

r.get('/public/stats', (_req, res) => {
  const workers = db.users.filter((u) => u.role === 'worker').length;
  const employers = db.users.filter((u) => u.role === 'employer').length;
  const openShifts = db.jobs.filter((j) => j.status === 'open' && j.startAt > Date.now()).length;
  const paidOut = db.users.reduce((s, u) => s + (u.role === 'worker' ? u.stats?.earned || 0 : 0), 0);
  res.json({ workers, employers, cities: CITIES.length, openShifts, paidOut, online: db.users.filter((u) => u.online).length });
});

// --------------------------------------------------------------- feed
r.get(
  '/jobs',
  authOptional,
  ah((req, res) => {
    const viewer = req.user;
    const lat = num(req.query.lat, NaN);
    const lng = num(req.query.lng, NaN);
    const origin = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : viewer?.location || viewer?.home || CITIES[0];
    const radius = num(req.query.radius, 25);
    const cat = req.query.category;
    const q = String(req.query.q || '').toLowerCase().trim();
    const sort = req.query.sort || 'best';
    const now = Date.now();
    let list = db.jobs.filter((j) => ['open', 'filled'].includes(j.status) && j.startAt > now - 15 * 60000);
    // spots meant only for others would just be in the way
    if (viewer?.role === 'worker') list = list.filter((j) => fits(viewer, j) || db.bookings.some((b) => b.jobId === j.id && b.workerId === viewer.id && LIVE_STATES.includes(b.status)));
    if (cat && cat !== 'all') list = list.filter((j) => j.category === cat);
    if (q) {
      list = list.filter((j) => {
        const e = getUser(j.employerId);
        return `${j.title} ${(j.tasks || []).join(' ')} ${j.description} ${j.address} ${j.city} ${e?.business?.name || ''}`.toLowerCase().includes(q);
      });
    }
    const all = list.map((j) => ({ j, d: haversineKm(origin, j.location) }));
    const inside = all.filter((x) => x.d <= radius);
    const outside = all.filter((x) => x.d > radius);
    const score = (x) => {
      const hours = (x.j.endAt - x.j.startAt) / 3600000;
      return (x.j.urgent ? 3 : 0) + (x.j.boosted ? 2 : 0) + (x.j.status === 'open' ? 2 : 0) - (x.d / Math.max(radius, 1)) * 3 + x.j.pay / hours / 60;
    };
    const sorters = {
      best: (a, b) => score(b) - score(a),
      nearest: (a, b) => a.d - b.d,
      pay: (a, b) => b.j.pay - a.j.pay,
      soonest: (a, b) => a.j.startAt - b.j.startAt,
    };
    inside.sort(sorters[sort] || sorters.best);
    res.json({
      jobs: inside.slice(0, 120).map((x) => jobView(x.j, viewer, { origin })),
      total: inside.length,
      origin,
      radius,
      city: nearestCity(origin).name,
      outsideCount: outside.length,
      nearestOutsideKm: outside.length ? +Math.min(...outside.map((x) => x.d)).toFixed(1) : null,
    });
  }),
);

function ownerBooking(b) {
  const w = getUser(b.workerId);
  const { route, friend, friendOf, ...rest } = b;
  return { ...rest, ifCancelled: cancelPay(b, getJob(b.jobId)), group: groupView(b), gender: genderOf(w), hasRoute: !!route, route: route ? { points: route.points, distanceKm: route.distanceKm, durationMin: route.durationMin } : null, worker: publicUser(w, { withReviews: true }) };
}

r.get(
  '/jobs/:id',
  authOptional,
  ah((req, res) => {
    const job = getJob(req.params.id);
    if (!job) fail(404, 'This shift does not exist anymore.');
    const viewer = req.user;
    const isOwner = viewer && (viewer.id === job.employerId || viewer.role === 'admin');
    const out = { job: jobView(job, viewer, { friendCode: String(req.query.friend || '') }), employer: publicUser(getUser(job.employerId), { withReviews: true }) };
    if (viewer?.role === 'worker' || !viewer) out.job.address = job.address;
    if (isOwner) {
      const order = { checked_in: 0, arrived: 1, on_the_way: 2, confirmed: 3, standby: 4, applied: 5, completed: 6, no_show: 7, cancelled: 8, rejected: 9, withdrawn: 10 };
      out.bookings = bookingsForJob(job.id)
        .map(ownerBooking)
        .sort((a, b) => (order[a.status] ?? 20) - (order[b.status] ?? 20) || b.score - a.score);
      out.dispatch = dispatchView(latestDispatchFor(job.id));
    }
    res.json(out);
  }),
);

// ----------------------------------------------------------- employer
r.post(
  '/jobs',
  auth,
  requireRole('employer'),
  ah((req, res) => {
    const e = req.user;
    if (!e.onboarded) fail(400, 'Finish your business profile first.');
    const b = req.body || {};
    const cat = CATEGORIES.find((c) => c.id === b.category);
    if (!cat) fail(400, 'Choose the kind of work.');
    const title = String(b.title || '').trim();
    if (title.length < 4) fail(400, 'Give the shift a short title, like "Catering staff for wedding".');
    const startAt = num(b.startAt);
    const endAt = num(b.endAt);
    if (!startAt || !endAt) fail(400, 'Choose the date, the start time and the end time.');
    if (startAt < Date.now() - 5 * 60000) fail(400, 'The start time must be in the future.');
    if (endAt <= startAt) fail(400, 'The end time must be after the start time.');
    if (endAt - startAt > 14 * 3600000) fail(400, 'A shift can be at most 14 hours long.');
    const pay = Math.round(num(b.pay));
    if (pay < 100) fail(400, 'Pay must be at least ₹100 per worker.');
    if (b.slots == null) fail(400, 'Say how many workers you need.');
    const slots = Math.round(num(b.slots));
    if (slots < 1 || slots > 50) fail(400, 'You can hire between 1 and 50 workers per shift.');
    const tasks = [...new Set((Array.isArray(b.tasks) ? b.tasks : []).map((t) => String(t).trim().slice(0, 60)).filter(Boolean))].slice(0, 8);
    const description = String(b.description || '').trim().slice(0, 1200);
    if (!tasks.length && description.length < 10) fail(400, 'Say what the workers will do, so they know the work before they book.');
    // null means anyone can come. It has to be said, never guessed
    if (b.split === undefined) fail(400, 'Choose who can come: men, women or anyone.');
    let split = null;
    if (b.split) {
      split = { male: Math.round(num(b.split.male, -1)), female: Math.round(num(b.split.female, -1)) };
      if (split.male < 0 || split.female < 0 || split.male + split.female !== slots) fail(400, `The men and women you ask for must add up to ${slots}.`);
    }
    const lat = num(b.location?.lat, NaN);
    const lng = num(b.location?.lng, NaN);
    const location = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : e.home;

    const plan = PLANS[e.business?.plan || 'free'];
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const used = db.jobs.filter((j) => j.employerId === e.id && j.createdAt >= monthStart.getTime()).length;
    if (used >= plan.monthlyPosts) fail(402, `You have used all ${plan.monthlyPosts} posts on the ${plan.name} plan this month. Upgrade your plan to post more shifts.`);

    // "Post again": the people who worked that shift are asked first
    const last = b.inviteFrom ? getJob(b.inviteFrom) : null;
    const invited = last && last.employerId === e.id ? bookingsForJob(last.id).filter((x) => x.status === 'completed' && fits(getUser(x.workerId), { split })).map((x) => x.workerId) : [];

    const urgent = !!b.urgent;
    // the money for the whole team has to be there, so every worker who books is sure to be paid
    needMoney(e, shiftCost({ pay }, e) * slots + (b.boosted ? RULES.boostFee : 0) + (urgent ? plan.urgentFee : 0), `post this shift for ${slots} worker${slots > 1 ? 's' : ''}`);
    const job = {
      id: uid('job'),
      employerId: e.id,
      title: title.slice(0, 90),
      category: cat.id,
      tasks,
      description,
      city: nearestCity(location).name,
      address: String(b.address || e.business?.address || '').slice(0, 160) || `${e.business?.name}, ${e.city}`,
      location,
      startAt,
      endAt,
      pay,
      slots,
      split,
      friends: b.friends !== false,
      standbySlots: Math.max(0, Math.min(10, Math.round(num(b.standbySlots, 0)))),
      requirements: (b.requirements || []).map(String).filter(Boolean).slice(0, 8),
      perks: (b.perks || []).map(String).filter(Boolean).slice(0, 8),
      dressCode: String(b.dressCode || cat.dressCode || '').slice(0, 120),
      urgent,
      boosted: !!b.boosted,
      instantBook: b.instantBook !== false,
      status: 'open',
      checkinCode: String(crypto.randomInt(1000, 9999)),
      createdAt: Date.now(),
      earlyAccessUntil: urgent ? 0 : Date.now() + RULES.earlyAccessMinutes * 60000,
      invited,
    };
    db.jobs.push(job);
    if (job.boosted) chargeToPlatform(e, 'boost', RULES.boostFee, { jobId: job.id, note: 'Featured shift boost' });
    logEvent('job_posted', `${e.business?.name} posted ${job.title} (${slots} × ₹${pay}) in ${job.city}`, { jobId: job.id });
    for (const id of invited) {
      notify(id, { type: 'job', priority: 'high', title: `${e.business?.name} wants you back`, body: `₹${pay}, ${fmtWhen(startAt)}. You are asked first: book it in one tap.`, link: `/w/jobs/${job.id}` });
    }
    const alerted = alertWorkersForJob(job);
    let dispatch = null;
    if (urgent) dispatch = startDispatch(job, { reason: 'urgent', needed: slots });
    else if (!e.isBot) botsApplyToJob(job, Math.min(slots + 2, 5), invited);
    save();
    res.json({ job: jobView(job, e), alerted, invited: invited.length, dispatchId: dispatch?.id || null });
  }),
);

function ownJob(req) {
  const job = getJob(req.params.id);
  if (!job) fail(404, 'Shift not found.');
  if (job.employerId !== req.user.id && req.user.role !== 'admin') fail(403, 'This is not your shift.');
  return job;
}

r.patch(
  '/jobs/:id',
  auth,
  requireRole('employer', 'admin'),
  ah((req, res) => {
    const job = ownJob(req);
    const b = req.body || {};
    if (b.pay !== undefined) job.pay = Math.max(100, Math.round(num(b.pay, job.pay)));
    if (b.slots !== undefined) {
      if (job.split) fail(409, 'This shift has separate spots for men and women, so its size cannot be changed. Post another shift instead.');
      const confirmed = bookingsForJob(job.id).filter((x) => CONFIRMED_STATES.includes(x.status)).length;
      job.slots = Math.max(confirmed, Math.min(50, Math.round(num(b.slots, job.slots))));
      if (job.status === 'filled' && job.slots > confirmed) job.status = 'open';
    }
    if (b.standbySlots !== undefined) job.standbySlots = Math.max(0, Math.min(10, Math.round(num(b.standbySlots))));
    if (b.instantBook !== undefined) job.instantBook = !!b.instantBook;
    if (b.description !== undefined) job.description = String(b.description).slice(0, 1200);
    emitJobUpdate(job);
    save();
    res.json({ job: jobView(job, req.user) });
  }),
);

r.post(
  '/jobs/:id/cancel',
  auth,
  requireRole('employer', 'admin'),
  ah((req, res) => {
    const job = ownJob(req);
    if (['completed', 'cancelled', 'expired'].includes(job.status)) fail(409, 'This shift is already closed, so there is nothing to cancel.');
    cancelJob(job, { agreed: req.body?.agreed });
    res.json({ job: jobView(job, req.user) });
  }),
);

r.post(
  '/jobs/:id/urgent-fill',
  auth,
  requireRole('employer', 'admin'),
  ah((req, res) => {
    const job = ownJob(req);
    if (!['open', 'filled'].includes(job.status)) fail(409, 'This shift is closed.');
    const needed = Math.max(1, Math.round(num(req.body.needed, 1)));
    // carry on a search that was paused for money: its fee was already paid or waived
    const last = latestDispatchFor(job.id);
    const paused = last?.status === 'paused' && last;
    const emp = getUser(job.employerId);
    const spots = Math.min(paused ? Math.max(needed, paused.needed) : needed, openSpots(job));
    if (spots > 0 && !activeDispatchFor(job.id)) needMoney(emp, shiftCost(job, emp) * spots + (paused ? 0 : PLANS[emp.business?.plan || 'free'].urgentFee), 'start the urgent search');
    const d = startDispatch(job, paused ? { reason: paused.reason, needed: spots, fundedBonus: paused.fundedBonus, waiveFee: paused.waiveFee, resumed: true } : { reason: 'urgent', needed });
    if (!d) fail(409, holdsOn(job).length ? 'The open spot is being kept for a worker’s friend for a few minutes.' : 'All slots are already filled.');
    res.json({ dispatch: dispatchView(d) });
  }),
);

r.post(
  '/jobs/:id/close',
  auth,
  requireRole('employer', 'admin'),
  ah((req, res) => {
    const job = ownJob(req);
    const result = closeShift(job);
    res.json({ job: jobView(job, req.user), ...result });
  }),
);

r.post(
  '/jobs/:id/confirm-best',
  auth,
  requireRole('employer', 'admin'),
  ah((req, res) => {
    const job = ownJob(req);
    if (!['open', 'filled'].includes(job.status)) fail(409, 'This shift is closed.');
    const result = confirmBest(job);
    res.json({ job: jobView(job, req.user), ...result });
  }),
);

r.post(
  '/jobs/:id/apply',
  auth,
  requireRole('worker'),
  ah((req, res) => {
    const job = getJob(req.params.id);
    if (!job) fail(404, 'Shift not found.');
    const b = applyToJob(req.user, job, req.body?.note, { friends: Math.round(num(req.body?.friends, 0)), friendCode: String(req.body?.friendCode || '') });
    res.json({ booking: { id: b.id, status: b.status, friends: b.friend?.want || 0 }, job: jobView(job, req.user) });
  }),
);

r.get(
  '/employer/jobs',
  auth,
  requireRole('employer'),
  ah((req, res) => {
    const now = Date.now();
    const mine = db.jobs.filter((j) => j.employerId === req.user.id);
    const upcoming = mine.filter((j) => ['open', 'filled'].includes(j.status) && j.endAt > now).sort((a, b) => a.startAt - b.startAt);
    const past = mine.filter((j) => !upcoming.includes(j)).sort((a, b) => b.startAt - a.startAt);
    res.json({ upcoming: upcoming.map((j) => jobView(j, req.user)), past: past.slice(0, 30).map((j) => jobView(j, req.user)) });
  }),
);

r.get(
  '/employer/stats',
  auth,
  requireRole('employer'),
  ah((req, res) => {
    const e = req.user;
    const now = Date.now();
    const mine = db.jobs.filter((j) => j.employerId === e.id);
    const ids = new Set(mine.map((j) => j.id));
    const bks = db.bookings.filter((b) => ids.has(b.jobId));
    const live = bks
      .filter((b) => ['on_the_way', 'arrived', 'checked_in'].includes(b.status))
      .map((b) => {
        const j = getJob(b.jobId);
        return { id: b.id, status: b.status, eta: b.eta, travelMode: b.travelMode, jobId: j.id, jobTitle: j.title, startAt: j.startAt, worker: { id: b.workerId, name: getUser(b.workerId)?.name } };
      });
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const spent = db.transactions
      .filter((t) => t.userId === e.id && t.at >= monthStart.getTime() && ['escrow_release', 'fee', 'subscription', 'boost', 'urgent_fee'].includes(t.type))
      .reduce((s, t) => s + Math.abs(t.shown ?? t.amount), 0);
    res.json({
      activeShifts: mine.filter((j) => ['open', 'filled'].includes(j.status) && j.endAt > now).length,
      openSlots: mine.filter((j) => j.status === 'open' && j.endAt > now).reduce((s, j) => s + Math.max(0, j.slots - bks.filter((b) => b.jobId === j.id && CONFIRMED_STATES.includes(b.status)).length), 0),
      pendingApplicants: bks.filter((b) => b.status === 'applied').length,
      confirmedUpcoming: bks.filter((b) => b.status === 'confirmed').length,
      hired: bks.filter((b) => b.status === 'completed').length,
      spentThisMonth: spent,
      live,
      atRisk: bks.filter((b) => b.atRisk && ['confirmed', 'on_the_way'].includes(b.status)).length,
    });
  }),
);

export default r;
export { LIVE_STATES };
