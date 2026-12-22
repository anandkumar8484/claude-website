import { create } from 'zustand';
import { api, tokenStore, setUnauthorizedHandler } from '../lib/api';
import { connectSocket, disconnectSocket } from '../lib/socket';
import type { Me, Meta } from '../lib/types';

interface AuthState {
  token: string | null;
  user: Me | null;
  meta: Meta | null;
  ready: boolean;
  init: () => Promise<void>;
  login: (token: string, user: Me) => void;
  logout: () => Promise<void>;
  setUser: (u: Me) => void;
  patchUser: (p: Partial<Me>) => void;
  refresh: () => Promise<Me | null>;
}

export const useAuth = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  meta: null,
  ready: false,
  async init() {
    setUnauthorizedHandler(() => {
      tokenStore.clear();
      disconnectSocket();
      set({ token: null, user: null });
    });
    const metaP = api.get<Meta>('/meta').catch(() => null);
    const token = tokenStore.get();
    if (token) {
      try {
        const { user } = await api.get<{ user: Me }>('/me');
        sessionStorage.setItem('ss_token', token);
        connectSocket(token);
        set({ token, user });
      } catch {
        tokenStore.clear();
      }
    }
    set({ meta: await metaP, ready: true });
  },
  login(token, user) {
    tokenStore.set(token);
    connectSocket(token);
    set({ token, user });
  },
  async logout() {
    try {
      await api.post('/auth/logout');
    } catch {
      /* already gone */
    }
    tokenStore.clear();
    disconnectSocket();
    set({ token: null, user: null });
  },
  setUser: (user) => set({ user }),
  patchUser: (p) => {
    const u = get().user;
    if (u) set({ user: { ...u, ...p } });
  },
  async refresh() {
    try {
      const { user } = await api.get<{ user: Me }>('/me');
      set({ user });
      return user;
    } catch {
      return null;
    }
  },
}));

/** The page someone was on their way to before signing in. Only pages of this site. */
export const nextPath = (p: URLSearchParams) => {
  const n = p.get('next');
  return n && /^\/(?![/\\])/.test(n) && !/^\/(login|onboarding)/.test(n) ? n : null;
};
export const homeFor = (role?: string) => (role === 'employer' ? '/e' : role === 'admin' ? '/admin' : '/w');
