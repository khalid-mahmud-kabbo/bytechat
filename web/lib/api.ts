// All talking to the server (REST + login tokens). Tokens live in this browser's localStorage.
const BASE = process.env.NEXT_PUBLIC_API_BASE ?? '/api/v1';
/** Where the realtime socket lives: the API's own address. */
export const SOCKET_URL = BASE.startsWith('http') ? BASE.replace(/\/api\/v1\/?$/, '') : undefined;

type Tokens = { access: string; refresh: string };
const KEY = 'hn_tokens';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export const getTokens = (): Tokens | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};
export const setTokens = (t: Tokens | null) => {
  if (t) localStorage.setItem(KEY, JSON.stringify(t));
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
};
const listeners = new Set<() => void>();
export const onTokensChange = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

async function raw(method: string, path: string, body?: unknown, token?: string, form?: FormData): Promise<Response> {
  return fetch(BASE + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
}

async function parse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? 'Something went wrong', data?.error?.code);
  return data as T;
}

/**
 * Refresh the login. A refresh token can be used only once, so with several tabs open only ONE
 * may refresh at a time (Web Locks) and the others pick up the new tokens.
 */
async function refresh(usedAccess: string | undefined): Promise<boolean> {
  const run = async () => {
    const cur = getTokens();
    if (!cur) return false;
    if (cur.access !== usedAccess) return true; // another tab already did it
    const res = await raw('POST', '/auth/refresh', { refreshToken: cur.refresh });
    if (!res.ok) {
      setTokens(null);
      return false;
    }
    const d = await res.json();
    setTokens({ access: d.accessToken, refresh: d.refreshToken });
    return true;
  };
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  return locks ? locks.request('hn-refresh', run) : run();
}

export async function api<T = Record<string, unknown>>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
  const t = getTokens();
  let res = await raw(method, path, body, t?.access, form);
  if (res.status === 401 && t) {
    if (await refresh(t.access)) res = await raw(method, path, body, getTokens()?.access, form);
  }
  return parse<T>(res);
}

export const get = <T = Record<string, unknown>>(path: string) => api<T>('GET', path);
export const post = <T = Record<string, unknown>>(path: string, body?: unknown) => api<T>('POST', path, body ?? {});

/** Public calls (login) that need no token. */
export const publicPost = async <T = Record<string, unknown>>(path: string, body: unknown) => parse<T>(await raw('POST', path, body));
export const publicGet = async <T = Record<string, unknown>>(path: string) => parse<T>(await raw('GET', path));

export function logoutLocal() {
  const t = getTokens();
  if (t) void raw('POST', '/auth/logout', { refreshToken: t.refresh }).catch(() => {});
  setTokens(null);
}

/** Full address of an uploaded file (the server may return a path). */
export const mediaUrl = (u: string | null | undefined) => (!u ? '' : u.startsWith('http') ? u : (SOCKET_URL ?? '') + u);
