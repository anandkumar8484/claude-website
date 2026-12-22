// Background jobs (a cron / queue worker in production):
//  - "Leave now" reminders based on ETA (like Uber's pickup reminders)
//  - At-risk prediction: worker not moving close to start time -> warn employer early
//  - No-show detection after the grace period -> penalty + automatic replacement
//  - Auto-close shifts the employer forgot to close, so workers always get paid
//  - Expire past shifts and keep the demo marketplace stocked
import { db, getUser, getJob, save, bookingsForJob } from './db.js';
import { RULES } from './config.js';
import { notify } from './core.js';
import { etaMinutes } from './geo.js';
import { markNoShow, completeBooking, emitBooking, fmtTime } from './services/shifts.js';
import { startBotJourney } from './services/bots.js';
import { LIVE_STATES, jobCounts } from './services/views.js';
import { topUpJobs } from './seed.js';

let ticks = 0;

function tick() {
  const now = Date.now();
  ticks++;
  for (const b of db.bookings) {
    if (!LIVE_STATES.includes(b.status)) continue;
    const job = getJob(b.jobId);
    const worker = getUser(b.workerId);
    if (!job || !worker) continue;
    const minsToStart = (job.startAt - now) / 60000;

    if (b.status === 'confirmed' && !worker.isBot && minsToStart < 75 && minsToStart > 0 && !b.remindedLeave) {
      b.remindedLeave = true;
      const eta = etaMinutes(worker.location || worker.home, job.location) || 20;
      notify(worker.id, {
        type: 'reminder',
        priority: 'high',
        title: `Leave by ${fmtTime(job.startAt - (eta + 15) * 60000)} for ${job.title}`,
        body: `It takes about ${eta} min to get there. Tap "I'm leaving now" when you go, so the business can see you coming.`,
        link: `/w/shifts/${b.id}`,
      });
    }

    if (b.status === 'confirmed' && worker.isBot && minsToStart < 40 && minsToStart > -20) startBotJourney(b);

    if (['confirmed', 'on_the_way'].includes(b.status) && !b.atRiskNotified && minsToStart > -RULES.noShowGraceMinutes) {
      const eta = b.status === 'on_the_way' ? b.eta ?? 0 : etaMinutes(worker.location || worker.home, job.location) || 0;
      const notMoving = b.status === 'confirmed' && minsToStart < 20;
      const tooFar = b.status === 'on_the_way' && eta > minsToStart + 10;
      if (notMoving || tooFar) {
        b.atRisk = true;
        b.atRiskNotified = true;
        notify(b.employerId, {
          type: 'risk',
          priority: 'high',
          title: `${worker.name} may be late`,
          body: notMoving
            ? `Has not started the journey and the shift starts in ${Math.max(0, Math.round(minsToStart))} min. Message them or find a backup now.`
            : `About ${eta} min away and the shift starts in ${Math.max(0, Math.round(minsToStart))} min.`,
          link: `/e/jobs/${job.id}`,
        });
        emitBooking(b);
      }
    }

    if (['confirmed', 'on_the_way'].includes(b.status) && now > job.startAt + RULES.noShowGraceMinutes * 60000) {
      try {
        markNoShow(b);
      } catch {
        /* state changed meanwhile */
      }
    }

    // Checked in: pay goes out the same night even if the business forgets. Only
    // arrived, never checked in: the business gets a day to say they did not work.
    const payAfter = { checked_in: RULES.autoCompleteHours, arrived: RULES.arrivedOnlyHours }[b.status];
    if (payAfter && now > job.endAt + payAfter * 3600000) {
      try {
        completeBooking(b, { auto: true });
      } catch {
        /* ignore */
      }
    }
  }

  for (const job of db.jobs) {
    if (['open', 'filled'].includes(job.status) && now > job.endAt) {
      const live = bookingsForJob(job.id).some((b) => LIVE_STATES.includes(b.status));
      const toPay = bookingsForJob(job.id).filter((b) => b.status === 'checked_in').length;
      const unsure = bookingsForJob(job.id).filter((b) => b.status === 'arrived').length;
      if ((toPay || unsure) && !job.remindedClose && !getUser(job.employerId)?.isBot) {
        job.remindedClose = true;
        notify(job.employerId, {
          type: 'reminder',
          priority: 'high',
          title: `Pay your team for ${job.title}`,
          body: [
            toPay && `${toPay} worker${toPay > 1 ? 's' : ''} finished. Pay everyone in one tap, or wages go out on their own at ${fmtTime(job.endAt + RULES.autoCompleteHours * 3600000)}.`,
            unsure && `${unsure} reached the venue but never checked in. Pay them, or mark that they did not work, within ${RULES.arrivedOnlyHours} hours.`,
          ]
            .filter(Boolean)
            .join(' '),
          link: `/e/jobs/${job.id}`,
        });
      }
      if (!live) job.status = jobCounts(job).confirmed > 0 ? 'completed' : 'expired';
    }
  }

  // supply churn: a few bot workers go on/offline, like drivers logging in and out
  if (ticks % 4 === 0) {
    const bots = db.users.filter((u) => u.isBot && u.role === 'worker');
    for (let i = 0; i < 12; i++) {
      const u = bots[Math.floor(Math.random() * bots.length)];
      if (u) u.online = Math.random() < 0.5;
    }
    topUpJobs();
  }
  save();
}

export function startScheduler() {
  setTimeout(tick, 3000);
  setInterval(tick, 15000);
}
