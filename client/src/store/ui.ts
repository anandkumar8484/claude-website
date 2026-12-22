import { create } from 'zustand';
import type { Offer } from '../lib/types';
import type { Tone } from '../lib/format';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  tone?: Tone;
  link?: string | null;
}

/** What the "Add money" box is opened for. Empty when the business just wants to add money. */
export interface MoneyAsk {
  short?: number;
  text?: string;
  /** what the business was doing, to carry on with afterwards */
  then?: { label: string; run: () => void };
}

interface UIState {
  money: MoneyAsk | null;
  setMoney: (m: MoneyAsk | null) => void;
  toasts: Toast[];
  unread: number;
  chatUnread: number;
  activeConvo: string | null;
  offer: Offer | null;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
  setUnread: (n: number) => void;
  setChatUnread: (n: number) => void;
  setActiveConvo: (id: string | null) => void;
  setOffer: (o: Offer | null) => void;
}

let seq = 1;

export const useUI = create<UIState>((set, get) => ({
  toasts: [],
  unread: 0,
  chatUnread: 0,
  activeConvo: null,
  offer: null,
  money: null,
  setMoney: (money) => set({ money }),
  toast(t) {
    const id = seq++;
    set({ toasts: [...get().toasts.slice(-3), { id, ...t }] });
    setTimeout(() => get().dismiss(id), t.tone === 'red' ? 7000 : 5000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
  setUnread: (n) => set({ unread: Math.max(0, n) }),
  setChatUnread: (n) => set({ chatUnread: Math.max(0, n) }),
  setActiveConvo: (id) => set({ activeConvo: id }),
  setOffer: (offer) => set({ offer }),
}));

export const toast = (t: Omit<Toast, 'id'>) => useUI.getState().toast(t);
