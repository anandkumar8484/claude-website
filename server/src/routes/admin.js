// Ops control room + guided demo scenarios.
import { Router } from 'express';
import { db, save, getUser, getJob, flush, resetDb } from '../db.js';
import { CITIES, PLANS, suggestPay, nearestCity } from '../config.js';
import { HttpError, logEvent } from '../core.js';
import { ah, auth, requireRole, num } from '../http.js';
import { randomNear, haversineKm } from '../geo.js';
import { needMoney, platformRevenue, shiftCost } from '../services/wallet.js';
import { tierOf, statsOf } from '../services/reliability.js';
import { LIVE_STATES, CONFIRMED_STATES, jobView } from '../services/views.js';
import { newBooking, confirmBooking, cancelByWorker, markNoShow, updateWorkerLocation } from '../services/shifts.js';
import { startDispatch, dispatchView } from '../services/dispatch.js';
import { ensureBotsNear, startBotJourney } from '../services/bots.js';
import { makeJob, makeEmployer, seedNearby, seedAll, TEMPLATES } from '../seed.js';
import { startDemoActivity } from '../services/activity.js';

const r = Router();
const fail = (s, m) => {
  throw new HttpError(s, m);
};

r.get(
  '/admin/overview',
  auth,
  requireRole('admin'),
  ah((_req, res) => {
    const workers = db.users.filter((u) => u.role === 'worker');
    const employers = db.users.filter((u) => u.role === 'employer');
    const now = Date.now();
    const openJobs = db.jobs.filter((j) => ['open', 'filled'].includes(j.status) && j.endAt > now);
    const slots = openJobs.reduce((s, j) => s + j.slots, 0);
    const confirmedSlots = db.bookings.filter((b) => CONFIRMED_STATES.includes(b.status) && openJobs.some((j) => j.id === b.jobId)).length;
    const completed = db.bookings.filter((b) => b.status === 'completed').length;
    const noShows = db.bookings.filter((b) => b.status === 'no_show').length;
    const rated = workers.filter((u) => statsOf(u).rating.count);
    const gmv = db.transactions.filter((t) => t.type === 'earning').reduce((s, t) => s + t.amount, 0) + workers.reduce((s, u) => s + (u.isBot ? statsOf(u).earned : 0), 0);
    const revenue = platformRevenue();
    const tiers = { Platinum: 0, Gold: 0, Silver: 0, Bronze: 0 };
    for (const w of workers) tiers[tierOf(w)]++;
    const cities = CITIES.map((c) => ({
      city: c.name,
      workers: workers.filter((u) => u.city === c.name).length,
      online: workers.filter((u) => u.city === c.name && u.online).length,
      openJobs: openJobs.filter((j) => j.city === c.name).length,
    })).sort((a, b) => b.openJobs - a.openJobs);
    res.json({
      kpis: {
        workers: workers.length,
        online: workers.filter((u) => u.online).length,
        employers: employers.length,
        openJobs: openJobs.length,
        liveShifts: db.bookings.filter((b) => ['on_the_way', 'arrived', 'checked_in'].includes(b.status)).length,
        fillRate: slots ? Math.round((confirmedSlots / slots) * 100) : 0,
        noShowRate: completed + noShows ? +((noShows / (completed + noShows)) * 100).toFixed(1) : 0,
        avgRating: rated.length ? +(rated.reduce((s, u) => s + statsOf(u).rating.avg, 0) / rated.length).toFixed(2) : 0,
        gmv,
        revenue: revenue.net,
        suspended: workers.filter((u) => statsOf(u).suspendedUntil > now).length,
      },
      revenue: revenue.rows,
      tiers,
      plans: Object.keys(PLANS).map((p) => ({ plan: PLANS[p].name, count: employers.filter((e) => (e.business?.plan || 'free') === p).length })),
      cities,
      workers: workers.filter((u) => u.online).slice(0, 500).map((u) => ({ id: u.id, name: u.name, lat: (u.location || u.home).lat, lng: (u.location || u.home).lng, tier: tierOf(u) })),
      jobs: openJobs.slice(0, 400).map((j) => ({ id: j.id, title: j.title, lat: j.location.lat, lng: j.location.lng, urgent: j.urgent, pay: j.pay, city: j.city })),
      live: db.bookings
        .filter((b) => ['on_the_way', 'arrived'].includes(b.status) && b.lastLocation)
        .map((b) => ({ id: b.workerId, bookingId: b.id, name: getUser(b.workerId)?.name, lat: b.lastLocation.lat, lng: b.lastLocation.lng, eta: b.eta })),
      dispatches: db.dispatches.filter((d) => d.status === 'searching').map(dispatchView),
      events: db.events.slice(-60).reverse(),
    });
  }),
);

r.post(
  '/admin/reset',
  auth,
  requireRole('admin'),
  ah((_req, res) => {
    resetDb();
    seedAll();
    flush();
    startDemoActivity(); // a short stream of sample events so the control room shows a working day
    res.json({ ok: true, note: 'Demo data recreated. Everyone needs to sign in again.' });
  }),
);

// ------------------------------------------------------------- scenarios
const roundTo5 = (ms) => Math.ceil(ms / 300000) * 300000;

function pointFrom(req, fallback) {
  const lat = num(req.body?.lat, NaN);
  const lng = num(req.body?.lng, NaN);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : fallback;
}

r.post(
  '/demo/scenario',
  auth,
  ah((req, res) => {
    const u = req.user;
    const type = req.body?.type;
    const now = Date.now();

    if (u.role === 'employer' && (type === 'cancellation' || type === 'tracking')) {
      const center = u.home;
      const bots = ensureBotsNear(center, 14, { minKm: 1.2, maxKm: 8 });
      const isCancel = type === 'cancellation';
      const job = makeJob(u, {
        category: 'catering',
        template: TEMPLATES.catering[1],
        startAt: roundTo5(now + (isCancel ? 80 : 40) * 60000),
        pay: 600,
        slots: isCancel ? 3 : 2,
        instantBook: false,
      });
      needMoney(u, shiftCost(job, u) * job.slots, 'try this demo');
      job.title = isCancel ? 'Catering staff for engagement party' : 'Buffet helpers for birthday party';
      job.createdAt = now;
      job.earlyAccessUntil = 0;
      job.address = `${u.business.name}, ${u.business.address}`;
      db.jobs.push(job);
      const crew = bots.slice(0, job.slots);
      const bookings = crew.map((w) => {
        const b = newBooking(job, w);
        confirmBooking(b, job);
        return b;
      });
      if (isCancel) {
        setTimeout(() => {
          try {
            cancelByWorker(bookings[0], 'personal');
          } catch (e) {
            console.warn('[demo]', e.message);
          }
        }, 7000);
      } else {
        bookings.forEach((b, i) => startBotJourney(b, { delayMs: 1500 + i * 2500 }));
      }
      logEvent('demo', `Demo scenario "${type}" started by ${u.business.name}`);
      save();
      return res.json({ jobId: job.id });
    }

    if (u.role === 'worker' && (type === 'urgent-offer' || type === 'shift-soon')) {
      const pos = pointFrom(req, u.location || u.home);
      u.location = { ...pos, at: now };
      const emp = makeEmployer({ type: 'Banquet hall', city: nearestCity(pos).name, point: randomNear(pos, type === 'urgent-offer' ? 1.5 : 2.2, type === 'urgent-offer' ? 3.5 : 4.5) });
      db.users.push(emp);
      const cat = u.profile?.skills?.includes('catering') ? 'catering' : u.profile?.skills?.[0] || 'catering';
      const tpl = TEMPLATES[cat]?.[0] || TEMPLATES.catering[0];
      const start = roundTo5(now + (type === 'urgent-offer' ? 70 : 45) * 60000);
      const hours = tpl.hours;
      const job = makeJob(emp, { category: cat, template: tpl, startAt: start, slots: type === 'urgent-offer' ? 1 : 3, pay: suggestPay({ category: cat, city: emp.city, hours, startAt: start }).recommended });
      job.createdAt = now;
      job.earlyAccessUntil = 0;
      db.jobs.push(job);
      if (type === 'urgent-offer') {
        u.online = true;
        ensureBotsNear(job.location, 5, { minKm: 3.5, maxKm: 9 });
        const d = startDispatch(job, { reason: 'worker_cancelled', needed: 1, fundedBonus: 80, waiveFee: true, force: [u.id], exclusive: true });
        logEvent('demo', `Demo urgent offer sent to ${u.name}`);
        save();
        return res.json({ jobId: job.id, dispatchId: d?.id });
      }
      const b = newBooking(job, u);
      confirmBooking(b, job);
      logEvent('demo', `Demo shift created for ${u.name}`);
      save();
      return res.json({ jobId: job.id, bookingId: b.id });
    }
    fail(400, 'Unknown demo scenario.');
  }),
);

r.post(
  '/demo/nearby-jobs',
  auth,
  ah((req, res) => {
    const pos = pointFrom(req, req.user.location || req.user.home);
    if (!pos) fail(400, 'Share your location first.');
    const jobs = seedNearby(pos, 10);
    res.json({ created: jobs.length, city: nearestCity(pos).name });
  }),
);

export default r;
