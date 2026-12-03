import { useAuth } from './auth-store';

const BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

function send(path: string, init: RequestInit, token: string | null) {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const hasBody = init.body !== undefined && init.body !== null;
  if (hasBody && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(BASE + path, { ...init, headers });
}

/** A refresh token works only once, so only one refresh runs at a time (also across tabs). */
let refreshing: Promise<boolean> | null = null;

function refreshSession(usedAccess: string | null): Promise<boolean> {
  if (refreshing) return refreshing;

  const run = async (): Promise<boolean> => {
    // read what is saved in localStorage: another tab may have refreshed already
    let accessToken = useAuth.getState().accessToken;
    let refreshToken = useAuth.getState().refreshToken;
    try {
      const s = JSON.parse(localStorage.getItem('bytechat-auth') ?? 'null')?.state;
      if (s?.accessToken && s?.refreshToken) {
        accessToken = s.accessToken;
        refreshToken = s.refreshToken;
      }
    } catch {
      /* use the in-memory state */
    }
    if (!accessToken || !refreshToken) return false;
    if (accessToken !== usedAccess) {
      useAuth.getState().setTokens({ accessToken, refreshToken });
      return true;
    }
    try {
      const res = await send('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }) }, null);
      if (!res.ok) throw new Error('refresh failed');
      const d = await res.json();
      useAuth.getState().setTokens({ accessToken: d.accessToken, refreshToken: d.refreshToken });
      return true;
    } catch {
      useAuth.getState().clear();
      return false;
    }
  };

  const attempt = async (): Promise<boolean> => {
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    return locks ? await locks.request('bytechat-refresh', run) : await run();
  };
  const job: Promise<boolean> = attempt().finally(() => {
    refreshing = null;
  });
  refreshing = job;
  return job;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = useAuth.getState().accessToken;
  let res = await send(path, init, token);

  // access token expired: refresh once and retry (never for the login endpoints)
  if (res.status === 401 && token && !path.startsWith('/auth/')) {
    if (await refreshSession(token)) res = await send(path, init, useAuth.getState().accessToken);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? data?.message ?? 'Something went wrong', data?.error?.code);
  return data as T;
}