// Job alerts: when a shift is posted, nearby workers whose skills and minimum
// pay match get a push. Gold/Platinum workers hear about it first.
import { db, getUser } from '../db.js';
import { RULES, CATEGORIES } from '../config.js';
import { notify } from '../core.js';
import { haversineKm } from '../geo.js';
import { isPriorityTier, isSuspended } from './reliability.js';
import { fmtWhen } from './shifts.js';
import { fits } from './spots.js';

export function alertWorkersForJob(job) {
  const emp = getUser(job.employerId);
  const cat = CATEGORIES.find((c) => c.id === job.category);
  let count = 0;
  for (const u of db.users) {
    if (u.role !== 'worker' || u.isBot || !u.onboarded || isSuspended(u)) continue;
    if (job.invited?.includes(u.id)) continue; // already asked personally
    if (!fits(u, job)) continue;
    const a = u.alerts || { enabled: true, categories: [], radiusKm: 15, minPay: 0 };
    if (!a.enabled) continue;
    const cats = a.categories?.length ? a.categories : u.profile?.skills || [];
    if (cats.length && !cats.includes(job.category)) continue;
    if (job.pay < (a.minPay || 0)) continue;
    const dist = haversineKm(u.location || u.home, job.location);
    if (dist > (a.radiusKm || 15)) continue;
    const early = isPriorityTier(u) && !job.urgent;
    const delay = early || job.urgent ? 0 : RULES.earlyAccessMinutes * 60000;
    const send = () =>
      notify(u.id, {
        type: 'job',
        priority: job.urgent ? 'high' : 'normal',
        title: `${early ? 'Early access: ' : ''}₹${job.pay} ${cat?.short || ''} shift, ${dist.toFixed(1)} km away`,
        body: `${job.title} at ${emp?.business?.name || 'a business'}, ${fmtWhen(job.startAt)}.${job.tasks?.length ? ` Work: ${job.tasks.slice(0, 3).join(', ').toLowerCase()}.` : ''}`,
        link: `/w/jobs/${job.id}`,
      });
    if (delay) setTimeout(send, delay);
    else send();
    count++;
  }
  return count;
}
