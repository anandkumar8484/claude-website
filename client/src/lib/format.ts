import type { BookingStatus } from './types';

export const inr = (n: number | undefined | null) => {
  const v = Math.round(n || 0);
  return `${v < 0 ? '−' : ''}₹${Math.abs(v).toLocaleString('en-IN')}`;
};

// A full Indian mobile number: 10 digits, starting with 6 to 9.
export const validMobile = (n: string) => /^[6-9]\d{9}$/.test(n);

export const timeFmt = (ms: number) => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function dayLabel(ms: number) {
  const today = startOfDay(new Date());
  const day = startOfDay(new Date(ms));
  const diff = Math.round((day - today) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return new Date(ms).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** The day with its date, always: "Today, 23 Dec", "Sun, 27 Dec" */
export function dateLabel(ms: number) {
  const day = dayLabel(ms);
  return /\d/.test(day) ? day : `${day}, ${new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
}

export const whenLabel = (start: number, end: number) => `${dateLabel(start)}, ${timeFmt(start)} to ${timeFmt(end)}`;

export function relTime(ms: number) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function untilLabel(ms: number) {
  const m = Math.round((ms - Date.now()) / 60000);
  if (m <= 0) return m > -60 ? 'started' : 'ended';
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
  const d = Math.round(h / 24);
  return `in ${d} day${d > 1 ? 's' : ''}`;
}

export function clock(secs: number) {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
  applied: 'Applied',
  standby: 'Standby',
  confirmed: 'Confirmed',
  on_the_way: 'On the way',
  arrived: 'Arrived',
  checked_in: 'Working',
  completed: 'Completed',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};

export type Tone = 'neutral' | 'neel' | 'green' | 'red' | 'amber';

export const STATUS_TONE: Record<BookingStatus, Tone> = {
  applied: 'amber',
  standby: 'amber',
  confirmed: 'neel',
  on_the_way: 'neel',
  arrived: 'green',
  checked_in: 'green',
  completed: 'green',
  rejected: 'neutral',
  withdrawn: 'neutral',
  cancelled: 'red',
  no_show: 'red',
};

export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || '?';

const AVATAR = ['#2E2A7A', '#1F8A5B', '#B4531C', '#7A2E6B', '#245E8F', '#8A6A00', '#5C4BC9', '#B02B22'];
export function avatarColor(seed = '') {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR[h % AVATAR.length];
}

export const pct = (n: number) => `${Math.round(n * 100)}%`;

export const TXN_LABEL: Record<string, string> = {
  earning: 'Shift earnings',
  bonus: 'Urgent fill bonus',
  reward: 'Reward bonus',
  compensation: 'Paid for a late cancellation',
  withdrawal: 'Sent to UPI',
  penalty: 'Cancellation fine',
  payout_fee: 'Instant payout fee',
  topup: 'Money added',
  escrow_hold: 'Held for a booked worker',
  escrow_refund: 'Returned to your wallet',
  escrow_release: 'Wages paid',
  fee: 'Service fee',
  subscription: 'Plan subscription',
  boost: 'Featured boost',
  urgent_fee: 'Urgent replacement fee',
  promo: 'Welcome credit',
  sorry_credit: 'Sorry credit',
};
