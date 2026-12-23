import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, ChevronRight } from 'lucide-react';
import { api } from '../../lib/api';
import { useSocketEvent } from '../../lib/socket';
import { inr, timeFmt, dateLabel, STATUS_LABEL, STATUS_TONE, untilLabel } from '../../lib/format';
import { Badge, Empty, PageLoader, Segmented } from '../../components/ui';
import { CategoryIcon } from '../../lib/categories';
import type { Booking } from '../../lib/types';

const GROUPS = {
  upcoming: ['confirmed', 'on_the_way', 'arrived', 'checked_in'],
  applied: ['applied', 'standby'],
  past: ['completed', 'cancelled', 'no_show', 'rejected', 'withdrawn'],
};

export default function MyShifts() {
  const [list, setList] = useState<Booking[] | null>(null);
  const [tab, setTab] = useState<keyof typeof GROUPS>('upcoming');
  const load = () => api.get<{ bookings: Booking[] }>('/bookings/mine').then((r) => setList(r.bookings));
  useEffect(() => {
    load();
  }, []);
  useSocketEvent('booking:update', load);

  if (!list) return <PageLoader />;
  const shown = list.filter((b) => GROUPS[tab].includes(b.status));
  if (tab === 'past') shown.sort((a, b) => (b.job?.startAt || 0) - (a.job?.startAt || 0));
  const earned = list.filter((b) => b.status === 'completed').reduce((s, b) => s + (b.paid || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold">My shifts</h1>
          <p className="mt-1 text-slate-600">{inr(earned)} earned from {list.filter((b) => b.status === 'completed').length} completed shifts on ShiftSathi.</p>
        </div>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upcoming', label: `Upcoming (${list.filter((b) => GROUPS.upcoming.includes(b.status)).length})` },
            { value: 'applied', label: `Applied (${list.filter((b) => GROUPS.applied.includes(b.status)).length})` },
            { value: 'past', label: 'Past' },
          ]}
        />
      </div>

      {shown.length === 0 ? (
        <Empty
          icon={<CalendarCheck className="h-8 w-8" />}
          title={tab === 'upcoming' ? 'No confirmed shifts yet' : tab === 'applied' ? 'No pending applications' : 'Nothing here yet'}
          body="Shifts you apply for and get confirmed on show up here."
          action={
            <Link to="/w" className="inline-flex h-10 items-center rounded-xl bg-neel-600 px-4 font-semibold text-white">
              Find shifts
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3">
          {shown.map((b) =>
            b.job ? (
              <li key={b.id}>
                <Link to={['applied', 'standby', 'rejected', 'withdrawn'].includes(b.status) ? `/w/jobs/${b.jobId}` : `/w/shifts/${b.id}`} className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4 transition hover:border-neel-300">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-neel-50 text-neel-600">
                    <CategoryIcon id={b.job.category} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-bold">{b.job.title}</span>
                      <Badge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
                      {b.isReplacement && <Badge tone="red">Urgent fill</Badge>}
                    </div>
                    <div className="text-sm text-slate-600 md:truncate">
                      <span className="font-semibold text-ink max-md:block">
                        {dateLabel(b.job.startAt)}, {timeFmt(b.job.startAt)}
                      </span>
                      {tab === 'upcoming' && <span className="text-neel-600 max-md:block md:before:content-['_']">{untilLabel(b.job.startAt)}</span>}
                      <span className="max-md:block max-md:truncate md:before:content-[',_']">{b.job.employer?.name}</span>
                    </div>
                    {b.status === 'cancelled' && b.cancelReason && <div className="text-xs text-slate-500">Cancelled by {b.cancelledBy === 'employer' ? 'the business' : 'you'}: {b.cancelReason}</div>}
                  </div>
                  <div className="text-right">
                    <div className="num font-display text-lg font-bold">{inr(b.paid ?? b.cancelPaid ?? b.job.pay + (b.bonus || 0))}</div>
                    {!!b.cancelPaid && <div className="text-xs font-semibold text-mehendi-600">In your wallet</div>}
                    {b.status === 'completed' && !b.ratedByWorker && <div className="text-xs font-semibold text-haldi-600">Rate employer</div>}
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-slate-400 max-md:hidden" />
                </Link>
              </li>
            ) : null,
          )}
        </ul>
      )}
    </div>
  );
}
