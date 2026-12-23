import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { BadgeCheck, Clock, Heart, Lock, MapPin, UserCheck, Users, Zap, Flame } from 'lucide-react';
import { CategoryIcon } from '../lib/categories';
import { inr, timeFmt, dateLabel, STATUS_LABEL, STATUS_TONE } from '../lib/format';
import { fmtKm } from '../lib/geo';
import { whoText, workLine } from '../lib/work';
import { Badge, RatingInline } from './ui';
import type { ReactNode } from 'react';
import type { Job } from '../lib/types';

// The signature element: every shift is a tear-off ticket with the pay on its stub,
// like the "Wanted: catering boys ₹500" slips pasted on walls and lamp posts.
// With an `action`, the stub carries its own button and the rest of the ticket stays a link.
export function JobTicket({ job, to, active, notch = '#F3F4F8', onHover, compact, action }: { job: Job; to?: string; active?: boolean; notch?: string; onHover?: (id: string | null) => void; compact?: boolean; action?: ReactNode }) {
  const perHour = Math.round(job.pay / Math.max(job.hours, 1));
  const full = job.slotsLeft <= 0;
  const body = (
    <article
      className={clsx('ticket text-ink transition', active ? 'ring-2 ring-haldi-400' : 'hover:-translate-y-0.5 hover:shadow-lift')}
      style={{ ['--notch' as string]: notch }}
      onMouseEnter={() => onHover?.(job.id)}
      onMouseLeave={() => onHover?.(null)}
    >
      <div className="min-w-0 p-4">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md bg-neel-50 px-1.5 py-0.5 text-xs font-semibold text-neel-700">
            <CategoryIcon id={job.category} className="h-3.5 w-3.5" />
            {dateLabel(job.startAt)}
          </span>
          {job.urgent && job.status === 'open' && (
            <Badge tone="red">
              <Zap className="h-3 w-3" aria-hidden />
              Urgent
            </Badge>
          )}
          {job.invited && !job.myBooking && (
            <Badge tone="green">
              <Heart className="h-3 w-3" aria-hidden />
              Asked you back
            </Badge>
          )}
          {job.boosted && <Badge tone="amber"><Flame className="h-3 w-3" aria-hidden />Featured</Badge>}
          {job.myBooking && <Badge tone={STATUS_TONE[job.myBooking.status]}>{STATUS_LABEL[job.myBooking.status]}</Badge>}
          {job.clash && <Badge>Same time as your shift</Badge>}
          {job.locked && (
            <Badge tone="neutral">
              <Lock className="h-3 w-3" aria-hidden />
              Gold early access
            </Badge>
          )}
        </div>
        <h3 className="line-clamp-2 font-display text-[17px] font-bold leading-snug">
          {to && action ? (
            <Link to={to} className="after:absolute after:inset-0 after:z-[1] after:rounded-[18px]">
              {job.title}
            </Link>
          ) : (
            job.title
          )}
        </h3>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-slate-600">
          <span className="truncate">{job.employer?.name}</span>
          {job.employer?.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-neel-500" aria-label="Verified business" />}
          <RatingInline rating={job.employer?.rating} className="shrink-0 text-xs" />
        </div>
        {!compact && workLine(job) && (
          <p className="mt-2 line-clamp-3 text-sm leading-snug">
            <span className="font-semibold">Work:</span> {workLine(job)}
          </p>
        )}
        {!compact && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-4 w-4 text-slate-400" aria-hidden />
              {timeFmt(job.startAt)} to {timeFmt(job.endAt)}
            </span>
            {job.distanceKm != null && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4 text-slate-400" aria-hidden />
                {fmtKm(job.distanceKm)}
                {job.etaMin ? <span className="text-slate-400">({job.etaMin} min)</span> : null}
              </span>
            )}
            <span className={clsx('inline-flex items-center gap-1', full && 'text-sindoor-500')}>
              <Users className="h-4 w-4 text-slate-400" aria-hidden />
              {full ? 'Full, waitlist open' : `${job.slotsLeft} of ${job.slots} spots left`}
            </span>
            <span className={clsx('inline-flex items-center gap-1', job.split && 'font-semibold text-ink')}>
              <UserCheck className="h-4 w-4 text-slate-400" aria-hidden />
              {whoText(job.split)}
            </span>
          </div>
        )}
        {!compact && job.perks?.length > 0 && <p className="mt-2 line-clamp-1 text-xs text-mehendi-600">{job.perks.join(', ')}</p>}
      </div>
      <div className="ticket-stub flex w-[104px] flex-col items-center justify-center bg-haldi-50 px-2 py-4 text-center sm:w-[116px]">
        <div className="num font-display text-[26px] font-extrabold leading-none text-ink">{inr(job.pay)}</div>
        <div className="mt-1 text-xs text-slate-600">per shift</div>
        <div className="mt-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
          {job.hours} h, {inr(perHour)}/h
        </div>
        {action && <div className="relative z-[2] mt-3 w-full">{action}</div>}
      </div>
    </article>
  );
  return to && !action ? (
    <Link to={to} className="block rounded-[18px]">
      {body}
    </Link>
  ) : (
    body
  );
}
