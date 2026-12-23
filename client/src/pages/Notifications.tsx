import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Bell, CalendarCheck, CircleAlert, IndianRupee, MessageCircle, Siren, Star, UserCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useUI } from '../store/ui';
import { useSocketEvent } from '../lib/socket';
import { relTime } from '../lib/format';
import { Button, Empty, PageLoader } from '../components/ui';
import type { AppNotification } from '../lib/types';

const ICON: Record<string, typeof Bell> = {
  job_alert: Bell,
  booking: CalendarCheck,
  applicant: UserCheck,
  payment: IndianRupee,
  penalty: CircleAlert,
  dispatch: Siren,
  urgent: Siren,
  rating: Star,
  chat: MessageCircle,
};

export default function Notifications() {
  const nav = useNavigate();
  const setUnread = useUI((s) => s.setUnread);
  const [list, setList] = useState<AppNotification[] | null>(null);
  const load = () =>
    api.get<{ notifications: AppNotification[]; unread: number }>('/notifications').then((r) => {
      setList(r.notifications);
      setUnread(r.unread);
    });
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useSocketEvent<AppNotification>('notification', (n) => setList((l) => (l ? [n, ...l.filter((x) => x.id !== n.id)] : l)));

  const open = async (n: AppNotification) => {
    if (!n.read) {
      api.post(`/notifications/${n.id}/read`).catch(() => {});
      setList((l) => l?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) || l);
      setUnread(Math.max(0, (list?.filter((x) => !x.read).length || 1) - 1));
    }
    if (n.link) nav(n.link);
  };
  const readAll = async () => {
    await api.post('/notifications/read-all');
    load();
  };

  if (!list) return <PageLoader />;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">Alerts</h1>
        {list.some((n) => !n.read) && (
          <Button variant="ghost" size="sm" onClick={readAll}>
            Mark all as read
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <Empty icon={<Bell className="h-8 w-8" />} title="No alerts yet" body="New shifts near you, confirmations and payments show up here." />
      ) : (
        <ul className="overflow-hidden sheet-flush rounded-3xl border border-line bg-white">
          {list.map((n) => {
            const Icon = ICON[n.type] || Bell;
            return (
              <li key={n.id} className="border-b border-line last:border-0">
                <button onClick={() => open(n)} className={clsx('flex w-full items-start gap-3 px-4 py-3.5 text-left transition hover:bg-mist', !n.read && 'bg-neel-50/60')}>
                  <span className={clsx('mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full', n.priority === 'high' ? 'bg-sindoor-50 text-sindoor-500' : 'bg-neel-50 text-neel-600')}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block', !n.read && 'font-semibold')}>{n.title}</span>
                    {n.body && <span className="block text-sm text-slate-600">{n.body}</span>}
                    <span className="mt-0.5 block text-xs text-slate-500">{relTime(n.at)}</span>
                  </span>
                  {!n.read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-sindoor-500" aria-label="Unread" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
