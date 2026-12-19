// Sample activity for the ops control room. After the demo data is created,
// a short stream of everyday marketplace events (about two dozen, one every
// 20 seconds) shows what a busy day looks like. These are log lines only:
// they use real demo names but change no balances, shifts or counts.
import { db, getUser } from '../db.js';
import { logEvent } from '../core.js';
import { REWARDS, RULES } from '../config.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

let timer = null;
let followUps = [];

function nextEvent() {
  if (followUps.length) return followUps.shift();
  const now = Date.now();
  const workers = db.users.filter((u) => u.role === 'worker' && u.isBot);
  const jobs = db.jobs.filter((j) => ['open', 'filled'].includes(j.status) && j.startAt > now);
  const employers = db.users.filter((u) => u.role === 'employer' && u.business);
  if (!workers.length || !jobs.length) return null;
  const w = pick(workers);
  const job = pick(jobs);
  const place = getUser(job.employerId)?.business?.name || 'a business';
  const other = pick(workers.filter((x) => x.id !== w.id)) || w;
  const reward = pick(REWARDS.filter((r) => r.period === 'week'));
  const lateRule = RULES.cancellation.find((r) => r.id === 'late');

  const kinds = [
    [3, () => ['online', `${w.name} went online in ${w.city}`]],
    [4, () => ['applied', `${w.name} applied to ${job.title} (${job.city})`]],
    [3, () => ['confirmed', `${w.name} confirmed for ${job.title} (${job.city})`]],
    [2, () => ['job_posted', `${place} posted ${job.title} (${job.slots} × ₹${job.pay}) in ${job.city}`]],
    [3, () => ['checked_in', `${w.name} checked in at ${place}, on time`]],
    [3, () => ['completed', `${w.name} paid ₹${job.pay} by ${place}`]],
    [1, () => ['payout', `${w.name} withdrew ₹${between(3, 18) * 50} to UPI`]],
    [1, () => ['reward', `${w.name} earned the ₹${reward.amount} ${reward.title} reward`]],
    [1, () => ['tier_up', `${w.name} moved up to ${pick(['Silver', 'Gold'])}`]],
    [1, () => ['subscription', `${pick(employers)?.business?.name || place} switched to ${pick(['Pro', 'Business'])}`]],
    [
      1,
      () => {
        followUps.push(['dispatch_matched', `${other.name} took urgent shift ${job.title} in ${between(14, 48)}s`]);
        return ['dispatch_started', `Urgent search for ${job.title} (${job.city})`];
      },
    ],
    [
      1,
      () => {
        followUps.push(['dispatch_standby', `Standby worker promoted for ${job.title}`]);
        return ['worker_cancelled', `${w.name} cancelled ${job.title} (${lateRule?.label || 'late cancellation'})`];
      },
    ],
  ];
  const total = kinds.reduce((s, [wgt]) => s + wgt, 0);
  let roll = Math.random() * total;
  for (const [wgt, make] of kinds) {
    roll -= wgt;
    if (roll <= 0) return make();
  }
  return kinds[0][1]();
}

export function stopDemoActivity() {
  if (timer) clearTimeout(timer);
  timer = null;
  followUps = [];
}

export function startDemoActivity({ count = 24, everyMs = 20000, firstMs = 6000 } = {}) {
  stopDemoActivity();
  let sent = 0;
  const tick = () => {
    try {
      const e = nextEvent();
      if (e) {
        logEvent(e[0], e[1], { demo: true });
        sent += 1;
      }
    } catch (err) {
      console.warn('[activity]', err.message);
    }
    timer = sent < count ? setTimeout(tick, everyMs) : null;
    timer?.unref?.();
  };
  timer = setTimeout(tick, firstMs);
  timer.unref?.();
}

// Run the stream at start-up only when the control room has been quiet
export function startDemoActivityIfQuiet(quietMs = 10 * 60000) {
  const last = db.events.at(-1);
  if (!last || Date.now() - last.at > quietMs) startDemoActivity();
}
