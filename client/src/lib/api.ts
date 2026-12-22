// Thin fetch wrapper. The session token lives in sessionStorage so you can be
// a worker in one tab and an employer in another tab at the same time.
const TOKEN_KEY = 'ss_token';
const LAST_KEY = 'ss_last_token';

export const tokenStore = {
  get(): string | null {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(LAST_KEY);
  },
  set(token: string) {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(LAST_KEY, token);
  },
  clear() {
    const t = sessionStorage.getItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (localStorage.getItem(LAST_KEY) === t) localStorage.removeItem(LAST_KEY);
  },
};

export class ApiError extends Error {
  status: number;
  /** how much money is missing in the wallet, in rupees */
  short?: number;
  constructor(message: string, status: number, short?: number) {
    super(message);
    this.status = status;
    this.short = short;
  }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Cannot reach ShiftSathi. Check that the server is running and your internet is on.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) onUnauthorized?.();
    throw new ApiError((data as { error?: string }).error || `Request failed (${res.status})`, res.status, (data as { short?: number }).short);
  }
  return data as T;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, body: unknown = {}) => request<T>('POST', p, body),
  put: <T>(p: string, body: unknown = {}) => request<T>('PUT', p, body),
  patch: <T>(p: string, body: unknown = {}) => request<T>('PATCH', p, body),
};

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
