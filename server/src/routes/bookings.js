import { Router } from 'express';
import { db, getUser, getJob, getBooking } from '../db.js';
import { HttpError } from '../core.js';
import { ah, auth, requireRole, num } from '../http.js';
import { bookingView, jobView } from '../services/views.js';
import { previewCancel } from '../services/reliability.js';
import {
  confirmBooking,
  setStandby,
  rejectBooking,
  cancelByWorker,
  cancelByEmployer,
  confirmGroup,
  inviteFriends,
  startJourney,
  setTravelPlan,
  markArrived,
  checkIn,
  completeBooking,
  rateBooking,
  markNoShow,
  updateWorkerLocation,
} from '../services/shifts.js';
import { acceptOffer, declineOffer, getDispatch, dispatchView } from '../services/dispatch.js';
import { botFriendJoins, startBotJourney } from '../services/bots.js';

const r = Router();
const fail = (s, m) => {
  throw new HttpError(s, m);
};

function load(req, { as } = {}) {
  const b = getBooking(req.params.id);
  if (!b) fail(404, 'Booking not found.');
  const u = req.user;
  const isWorker = b.workerId === u.id;
  const isEmployer = b.employerId === u.id;
  if (u.role !== 'admin' && !isWorker && !isEmployer) fail(403, 'This is not your booking.');
  if (as === 'worker' && !isWorker) fail(403, 'Only the worker can do this.');
  if (as === 'employer' && !isEmployer && u.role !== 'admin') fail(403, 'Only the employer can do this.');
  return { b, job: getJob(b.jobId), isWorker, isEmployer };
}

const send = (res, b, user) => res.json({ booking: bookingView(b, user) });

r.get(
  '/bookings/mine',
  auth,
  requireRole('worker'),
  ah((req, res) => {
    const mine = db.bookings.filter((b) => b.workerId === req.user.id);
    res.json({ bookings: mine.map((b) => bookingView(b, req.user)).sort((a, b) => (a.job?.startAt || 0) - (b.job?.startAt || 0)) });
  }),
);

r.get(
  '/bookings/:id',
  auth,
  ah((req, res) => {
    const { b } = load(req);
    send(res, b, req.user);
  }),
);

r.post('/bookings/:id/accept', auth, ah((req, res) => {
  const { b, job } = load(req, { as: 'employer' });
  confirmBooking(b, job);
  send(res, b, req.user);
}));

r.post('/bookings/:id/accept-group', auth, ah((req, res) => {
  const { b, job } = load(req, { as: 'employer' });
  const result = confirmGroup(b);
  res.json({ job: jobView(job, req.user), ...result });
}));

r.post('/bookings/:id/standby', auth, ah((req, res) => {
  const { b } = load(req, { as: 'employer' });
  setStandby(b);
  send(res, b, req.user);
}));

r.post('/bookings/:id/reject', auth, ah((req, res) => {
  const { b } = load(req, { as: 'employer' });
  rejectBooking(b);
  send(res, b, req.user);
}));

r.get('/bookings/:id/cancel-preview', auth, ah((req, res) => {
  const { b, job } = load(req, { as: 'worker' });
  if (['applied', 'standby'].includes(b.status)) return res.json({ preview: { rule: 'withdraw', label: 'Withdraw application', fine: 0, reliability: 0, strike: false } });
  res.json({ preview: previewCancel(getUser(b.workerId), job, req.query.reason, b) });
}));

r.post('/bookings/:id/cancel', auth, ah((req, res) => {
  const { b, isWorker } = load(req);
  const result = isWorker ? cancelByWorker(b, req.body.reason, req.body.note) : cancelByEmployer(b, req.body.reason || 'Plans changed');
  res.json({ booking: bookingView(b, req.user), result });
}));

r.post('/bookings/:id/invite', auth, ah((req, res) => {
  const { b } = load(req, { as: 'worker' });
  inviteFriends(b, Math.round(num(req.body?.friends, 1)));
  send(res, b, req.user);
}));

// Demo helper: a simulated friend uses the link
r.post('/bookings/:id/invite/demo', auth, ah((req, res) => {
  const { b } = load(req, { as: 'worker' });
  if (!b.friend?.code) fail(409, 'Make the link first.');
  if (!botFriendJoins(b)) fail(409, 'No simulated friend could take the spot. Try another shift.');
  send(res, b, req.user);
}));

r.post('/bookings/:id/start', auth, ah((req, res) => {
  const { b } = load(req, { as: 'worker' });
  if (Number.isFinite(num(req.body.lat, NaN))) updateWorkerLocation(req.user, null, { lat: num(req.body.lat), lng: num(req.body.lng) });
  startJourney(b, { travelMode: String(req.body.travelMode || ''), eta: num(req.body.eta, NaN) });
  send(res, b, req.user);
}));

r.post('/bookings/:id/travel', auth, ah((req, res) => {
  const { b } = load(req, { as: 'worker' });
  setTravelPlan(b, String(req.body.travelMode || ''));
  send(res, b, req.user);
}));

r.post('/bookings/:id/arrived', auth, ah((req, res) => {
  const { b } = load(req, { as: 'worker' });
  const pos = Number.isFinite(num(req.body.lat, NaN)) ? { lat: num(req.body.lat), lng: num(req.body.lng) } : null;
  if (pos) updateWorkerLocation(req.user, b, pos);
  markArrived(b, pos);
  send(res, b, req.user);
}));

r.post('/bookings/:id/check-in', auth, ah((req, res) => {
  const { b, isEmployer } = load(req);
  const at = Number.isFinite(num(req.body.lat, NaN)) ? { lat: num(req.body.lat), lng: num(req.body.lng) } : null;
  checkIn(b, req.body.code, { pos: at, byEmployer: isEmployer });
  send(res, b, req.user);
}));

r.post('/bookings/:id/complete', auth, ah((req, res) => {
  const { b } = load(req, { as: 'employer' });
  completeBooking(b);
  send(res, b, req.user);
}));

r.post('/bookings/:id/no-show', auth, ah((req, res) => {
  const { b, job } = load(req, { as: 'employer' });
  if (req.user.role !== 'admin' && Date.now() < job.startAt + 15 * 60000) fail(409, 'You can report a no-show 15 minutes after the shift starts.');
  const result = markNoShow(b, { by: 'employer' });
  res.json({ booking: bookingView(b, req.user), result });
}));

r.post('/bookings/:id/rate', auth, ah((req, res) => {
  const { b } = load(req);
  rateBooking(b, req.user, req.body || {});
  send(res, b, req.user);
}));

// Demo helper: make a bot worker start travelling right now
r.post('/bookings/:id/simulate', auth, ah((req, res) => {
  const { b } = load(req, { as: 'employer' });
  const w = getUser(b.workerId);
  if (!w?.isBot) fail(400, 'Only simulated workers can be moved by the demo.');
  if (!['confirmed'].includes(b.status)) fail(409, 'This worker is not waiting to start.');
  startBotJourney(b, { delayMs: 500 });
  send(res, b, req.user);
}));

// --------------------------------------------------------- dispatch offers
r.get('/dispatch/:id', auth, ah((req, res) => {
  const d = getDispatch(req.params.id);
  if (!d) fail(404, 'Not found.');
  if (req.user.role !== 'admin' && d.employerId !== req.user.id) fail(403, 'Not yours.');
  res.json({ dispatch: dispatchView(d) });
}));

r.post('/dispatch/:id/accept', auth, requireRole('worker'), ah((req, res) => {
  const b = acceptOffer(req.params.id, req.user);
  send(res, b, req.user);
}));

r.post('/dispatch/:id/decline', auth, requireRole('worker'), ah((req, res) => {
  declineOffer(req.params.id, req.user);
  res.json({ ok: true });
}));

export default r;
