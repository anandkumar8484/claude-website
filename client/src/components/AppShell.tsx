import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import {
  Bell,
  CalendarCheck,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  PlusCircle,
  Search,
  User,
  Wallet,
  Radar,
  BookOpen,
} from 'lucide-react';
import { useAuth, homeFor } from '../store/auth';
import { useUI, toast } from '../store/ui';
import { useSocketEvent, useSocketStore } from '../lib/socket';
import { api } from '../lib/api';
import { chime, alertSound } from '../lib/sound';
import { inr } from '../lib/format';
import { Avatar, Logo, TierBadge, Toggle } from './ui';
import { AddMoney } from './AddMoney';
import { OfferModal } from './OfferModal';
import { CallManager } from './CallManager';
import type { AppNotification, Message, Offer, Wallet as WalletT, Role, Conversation } from '../lib/types';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Search;
  end?: boolean;
  badge?: 'chat' | 'notif';
}

const NAV: Record<Role, NavItem[]> = {
  worker: [
    { to: '/w', label: 'Find shifts', icon: Search, end: true },
    { to: '/w/shifts', label: 'My shifts', icon: CalendarCheck },
    { to: '/chat', label: 'Chats', icon: MessageCircle, badge: 'chat' },
    { to: '/w/wallet', label: 'Wallet', icon: Wallet },
    { to: '/w/profile', label: 'Profile', icon: User },
  ],
  employer: [
    { to: '/e', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/e/post', label: 'Post a shift', icon: PlusCircle },
    { to: '/chat', label: 'Chats', icon: MessageCircle, badge: 'chat' },
    { to: '/e/wallet', label: 'Wallet & plans', icon: Wallet },
    { to: '/notifications', label: 'Alerts', icon: Bell, badge: 'notif' },
  ],
  admin: [
    { to: '/admin', label: 'Control room', icon: Radar, end: true },
    { to: '/notifications', label: 'Alerts', icon: Bell, badge: 'notif' },
  ],
};

export function RequireAuth({ role }: { role?: Role }) {
  const user = useAuth((s) => s.user);
  const loc = useLocation();
  const next = `?next=${encodeURIComponent(loc.pathname + loc.search)}`;
  if (!user) return <Navigate to={`/login${next}`} replace />;
  if (!user.onboarded && user.role !== 'admin') return <Navigate to={`/onboarding${next}`} replace />;
  if (role && user.role !== role) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}

function Count({ n }: { n: number }) {
  if (!n) return null;
  return <span className="num ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-sindoor-500 px-1.5 text-[11px] font-bold text-white">{n > 99 ? '99+' : n}</span>;
}

function OnlineSwitch() {
  const user = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const [busy, setBusy] = useState(false);
  const flip = async (online: boolean) => {
    setBusy(true);
    const send = async (pos?: GeolocationPosition) => {
      try {
        const { user: u } = await api.post<{ user: typeof user }>('/me/online', { online, lat: pos?.coords.latitude, lng: pos?.coords.longitude });
        setUser(u);
        toast({ title: online ? 'You are online' : 'You are offline', body: online ? 'Urgent shifts near you will pop up here.' : 'You will not get urgent offers.', tone: online ? 'green' : 'neutral' });
      } catch (e) {
        toast({ title: 'Could not change status', body: (e as Error).message, tone: 'red' });
      } finally {
        setBusy(false);
      }
    };
    if (online && navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => send(p), () => send(), { timeout: 5000 });
    else send();
  };
  return (
    <div className={clsx('mx-3 mb-3 flex items-center justify-between rounded-2xl px-3 py-2.5', user.online ? 'bg-mehendi-50' : 'bg-mist')}>
      <div>
        <div className="text-sm font-bold">{user.online ? 'Available now' : 'Offline'}</div>
        <div className="text-xs text-slate-500">{user.online ? 'Getting urgent shifts' : 'Go online for urgent shifts'}</div>
      </div>
      <Toggle checked={user.online} onChange={flip} disabled={busy} label="Available for urgent shifts" />
    </div>
  );
}

function RealtimeBridge() {
  const user = useAuth((s) => s.user)!;
  const patchUser = useAuth((s) => s.patchUser);
  const refresh = useAuth((s) => s.refresh);
  const version = useSocketStore((s) => s.version);
  const { setUnread, setChatUnread, setOffer } = useUI();

  useEffect(() => {
    api.get<{ unread: number }>('/notifications').then((r) => setUnread(r.unread)).catch(() => {});
    api.get<{ conversations: Conversation[] }>('/chats').then((r) => setChatUnread(r.conversations.reduce((s, c) => s + c.unread, 0))).catch(() => {});
  }, [user.id, version, setUnread, setChatUnread]);

  useSocketEvent<AppNotification>('notification', (n) => {
    useUI.getState().setUnread(useUI.getState().unread + 1);
    if (n.type !== 'urgent') {
      const tone = ['penalty', 'cancel', 'risk'].includes(n.type) ? 'red' : ['payment', 'rating'].includes(n.type) ? 'green' : 'neel';
      toast({ title: n.title, body: n.body, link: n.link, tone });
      if (n.priority === 'high') chime();
    }
    if (['account', 'penalty', 'payment', 'rating'].includes(n.type)) refresh();
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(n.title, { body: n.body, icon: '/favicon.svg', tag: n.id });
      } catch {
        /* some browsers need a service worker */
      }
    }
  });
  useSocketEvent<Offer>('dispatch:offer', (o) => {
    setOffer(o);
    alertSound();
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(`Urgent shift: ${inr(o.job.pay + o.bonus)}`, { body: `${o.job.title}, ${o.distanceKm} km away. Open ShiftSathi to accept.`, requireInteraction: true });
      } catch {
        /* ignore */
      }
    }
  });
  useSocketEvent<{ dispatchId: string; reason: string }>('dispatch:closed', (p) => {
    const cur = useUI.getState().offer;
    if (cur?.dispatchId === p.dispatchId) {
      setOffer(null);
      toast({ title: p.reason === 'taken' ? 'Another worker took this shift' : 'The urgent offer closed', body: 'Stay online for the next one.', tone: 'neutral' });
    }
  });
  useSocketEvent<WalletT>('wallet:update', (w) => patchUser({ wallet: w }));
  useSocketEvent<Message>('chat:message', (m) => {
    if (m.from === user.id) return;
    const ui = useUI.getState();
    if (ui.activeConvo !== m.convoId) {
      if (m.type !== 'system') ui.setChatUnread(ui.chatUnread + 1);
      if (m.type === 'text') toast({ title: 'New message', body: m.text, link: `/chat/${m.convoId}`, tone: 'neel' });
    }
  });
  return null;
}

export function AppShell() {
  const user = useAuth((s) => s.user)!;
  const logout = useAuth((s) => s.logout);
  const { unread, chatUnread } = useUI();
  const nav = useNavigate();
  const items = NAV[user.role];
  const counts = { chat: chatUnread, notif: unread };
  const displayName = user.role === 'employer' ? user.businessName || user.name : user.name;
  const connected = useSocketStore((s) => s.connected);

  const doLogout = async () => {
    await logout();
    nav('/');
  };

  return (
    <div className="min-h-screen md:pl-[248px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-white md:flex">
        <Link to="/" className="px-5 pb-4 pt-5" aria-label="ShiftSathi home">
          <Logo />
        </Link>
        {user.role === 'worker' && <OnlineSwitch />}
        <nav className="flex flex-col gap-0.5 px-3" aria-label="Main">
          {items.map((it) => (
            <NavLink
              key={it.to}
              to={it.to}
              end={it.end}
              className={({ isActive }) => clsx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold transition', isActive ? 'bg-neel-50 text-neel-700' : 'text-slate-600 hover:bg-mist hover:text-ink')}
            >
              <it.icon className="h-5 w-5" aria-hidden />
              {it.label}
              {it.badge && <Count n={counts[it.badge]} />}
            </NavLink>
          ))}
          {user.role === 'worker' && (
            <NavLink to="/notifications" className={({ isActive }) => clsx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold transition', isActive ? 'bg-neel-50 text-neel-700' : 'text-slate-600 hover:bg-mist hover:text-ink')}>
              <Bell className="h-5 w-5" aria-hidden />
              Alerts
              <Count n={unread} />
            </NavLink>
          )}
          <NavLink to="/research" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold text-slate-600 transition hover:bg-mist hover:text-ink">
            <BookOpen className="h-5 w-5" aria-hidden />
            How it works
          </NavLink>
        </nav>
        <div className="mt-auto border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-xl p-2">
            <Avatar name={displayName} size={38} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{displayName}</div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <span className={clsx('h-1.5 w-1.5 rounded-full', connected ? 'bg-mehendi-500' : 'bg-slate-300')} aria-hidden />
                {user.role === 'worker' ? <TierBadge tier={user.tier} className="!px-1.5 !py-0 text-[10px]" /> : user.role === 'employer' ? `${user.planInfo?.name || 'Starter'} plan` : 'Operations'}
              </div>
            </div>
            <button onClick={doLogout} className="rounded-lg p-2 text-slate-500 hover:bg-mist hover:text-ink" aria-label="Sign out" title="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur md:hidden">
        <Link to={homeFor(user.role)} aria-label="Home">
          <Logo />
        </Link>
        <div className="flex items-center gap-1">
          <Link to="/notifications" className="relative rounded-xl p-2 text-slate-600 hover:bg-mist" aria-label={`Alerts, ${unread} unread`}>
            <Bell className="h-5 w-5" />
            {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-sindoor-500" />}
          </Link>
          <button onClick={doLogout} className="rounded-xl p-2 text-slate-600 hover:bg-mist" aria-label="Sign out">
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] px-4 pb-28 pt-4 md:px-8 md:pb-12 md:pt-7">
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} aria-label="Main">
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => clsx('relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold', isActive ? 'text-neel-600' : 'text-slate-500')}>
            <it.icon className="h-5 w-5" aria-hidden />
            {it.label.split(' ')[0] === 'Post' ? 'Post' : it.label.replace(' & plans', '')}
            {it.badge && counts[it.badge] > 0 && <span className="absolute right-[28%] top-1.5 h-2 w-2 rounded-full bg-sindoor-500" />}
          </NavLink>
        ))}
      </nav>

      <RealtimeBridge />
      <OfferModal />
      {user.role === 'employer' && <AddMoney />}
      <CallManager />
    </div>
  );
}

export { OnlineSwitch };
