'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Avatar from './Avatar';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useChatStore } from '@/lib/chat-store';
import { disconnectSocket } from '@/lib/socket';
import { contactOf, displayName, type LiteUser, type User } from '@/lib/types';

const card = 'mx-auto mt-5 max-w-md rounded-3xl bg-panel p-8 shadow-sm';
const input = 'h-11 w-full rounded-xl border border-line bg-app px-3 outline-none focus:border-brand';
const btn = 'h-11 rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-50';

function Switch({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2">
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[#12a868]" />
    </label>
  );
}

// -------------------------------------------------------------------- Account
/** Phone and email of this account. Add the missing one, so both open the same account. */
export function AccountSection() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [adding, setAdding] = useState<'phone' | 'email' | null>(null);
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function reset() {
    setAdding(null);
    setValue('');
    setCode('');
    setSent(false);
    setError('');
  }

  async function submit() {
    setBusy(true);
    setError('');
    const ident = adding === 'email' ? { email: value.trim().toLowerCase() } : { phone: value.trim() };
    try {
      if (!sent) {
        const r = await api<{ devOtp?: string }>('/auth/link/request-otp', { method: 'POST', body: JSON.stringify(ident) });
        if (r.devOtp) setCode(r.devOtp);
        setSent(true);
      } else {
        const r = await api<{ user: User }>('/auth/link/verify-otp', { method: 'POST', body: JSON.stringify({ ...ident, code: code.trim() }) });
        setUser(r.user);
        reset();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  const row = (kind: 'phone' | 'email', current: string | null | undefined) => (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <div className="text-sm text-muted">{kind === 'phone' ? 'Phone number' : 'Email'}</div>
        <div className="truncate font-medium">{current || 'Not added'}</div>
      </div>
      {!current && adding !== kind && (
        <button onClick={() => { reset(); setAdding(kind); setValue(kind === 'phone' ? '+880' : ''); }} className="text-sm font-semibold text-brand">Add</button>
      )}
    </div>
  );

  return (
    <div className={card}>
      <h2 className="mb-2 text-lg font-bold">Account</h2>
      {row('phone', user?.phone)}
      {row('email', user?.email)}
      {adding && (
        <div className="mt-2 space-y-3 rounded-2xl bg-app p-4">
          {!sent ? (
            <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} type={adding === 'email' ? 'email' : 'tel'} placeholder={adding === 'email' ? 'name@example.com' : '+8801XXXXXXXXX'} className={input} />
          ) : (
            <input autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" inputMode="numeric" className={`${input} text-center tracking-[0.3em]`} />
          )}
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div className="flex gap-2">
            <button disabled={busy || !(sent ? code : value).trim()} onClick={() => void submit()} className={btn}>{busy ? 'Please wait…' : sent ? 'Verify' : 'Send code'}</button>
            <button onClick={reset} className="px-3 text-sm text-muted">Cancel</button>
          </div>
        </div>
      )}
      <p className="mt-3 text-xs text-muted">You can log in with your phone number or your email. Both open this same account.</p>
    </div>
  );
}

// -------------------------------------------------------------------- Privacy
export function PrivacySection() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [blocked, setBlocked] = useState<LiteUser[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ users: LiteUser[] }>('/users/blocked').then((r) => setBlocked(r.users)).catch(() => setBlocked([]));
  }, []);

  async function save(patch: { hideLastSeen?: boolean; hideReadReceipts?: boolean }) {
    setError('');
    try {
      const r = await api<{ user: User }>('/users/me', { method: 'PATCH', body: JSON.stringify(patch) });
      setUser(r.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  }

  async function unblock(u: LiteUser) {
    await api(`/users/${u.id}/block`, { method: 'DELETE' }).catch(() => {});
    setBlocked((b) => (b ?? []).filter((x) => x.id !== u.id));
  }

  return (
    <div className={card}>
      <h2 className="mb-2 text-lg font-bold">Privacy</h2>
      <Switch on={!!user?.hideLastSeen} onChange={(v) => void save({ hideLastSeen: v })} label="Hide last seen and online" hint="Others will not see when you were last online" />
      <Switch on={!!user?.hideReadReceipts} onChange={(v) => void save({ hideReadReceipts: v })} label="Hide read receipts" hint="People will not see blue ticks when you read their messages" />
      {error && <p className="text-sm text-red-500">{error}</p>}
      <h3 className="mb-1 mt-4 font-semibold">Blocked contacts</h3>
      {blocked === null && <p className="text-sm text-muted">Loading…</p>}
      {blocked?.length === 0 && <p className="text-sm text-muted">No blocked contacts. To block someone, open their chat info and choose Block.</p>}
      {blocked?.map((u) => (
        <div key={u.id} className="flex items-center gap-3 py-1.5">
          <Avatar name={displayName(u)} src={u.avatarUrl} size={36} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{displayName(u)}</div>
            <div className="truncate text-xs text-muted">{contactOf(u)}</div>
          </div>
          <button onClick={() => void unblock(u)} className="text-sm font-semibold text-brand">Unblock</button>
        </div>
      ))}
    </div>
  );
}

// -------------------------------------------------------------- Linked devices
type Device = { id: string; deviceName: string; createdAt: string };

/** Web / desktop logins linked with a QR code. */
export function LinkedDevicesSection() {
  const [items, setItems] = useState<Device[] | null>(null);

  const load = () => api<{ sessions: Device[] }>('/auth/sessions').then((r) => setItems(r.sessions)).catch(() => setItems([]));
  useEffect(() => {
    void load();
  }, []);

  async function remove(d: Device) {
    if (!confirm(`Log out ${d.deviceName}?`)) return;
    await api(`/auth/sessions/${d.id}`, { method: 'DELETE' }).catch(() => {});
    void load();
  }

  return (
    <div className={card}>
      <h2 className="mb-1 text-lg font-bold">Linked devices</h2>
      <p className="mb-2 text-sm text-muted">Browsers and computers logged in with a QR code. To link one, open the web version, choose QR code, and scan it with Settings → Linked devices on your phone.</p>
      {items === null && <p className="text-sm text-muted">Loading…</p>}
      {items?.length === 0 && <p className="text-sm text-muted">No devices linked yet.</p>}
      {items?.map((d) => (
        <div key={d.id} className="flex items-center justify-between py-1.5">
          <div>
            <div className="text-sm font-medium">{d.deviceName}</div>
            <div className="text-xs text-muted">Linked {new Date(d.createdAt).toLocaleDateString()}</div>
          </div>
          <button onClick={() => void remove(d)} className="text-sm font-semibold text-red-500">Log out</button>
        </div>
      ))}
    </div>
  );
}

// -------------------------------------------------------------- Delete account
export function DeleteAccountSection() {
  const router = useRouter();
  const clear = useAuth((s) => s.clear);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await api('/users/me/delete', { method: 'POST', body: JSON.stringify({ confirm: 'DELETE' }) });
      disconnectSocket();
      useChatStore.getState().reset();
      clear();
      router.replace('/login');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the account');
      setBusy(false);
    }
  }

  return (
    <div className={card}>
      <h2 className="mb-1 text-lg font-bold text-red-500">Delete account</h2>
      <p className="mb-3 text-sm text-muted">Your name, picture, phone, email and statuses are erased and you are logged out everywhere. Old messages stay for the people you chatted with, shown as “Deleted account”. This cannot be undone.</p>
      {!open ? (
        <button onClick={() => setOpen(true)} className="h-11 rounded-xl border border-red-500 px-5 font-semibold text-red-500">Delete my account</button>
      ) : (
        <div className="space-y-3">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type DELETE to confirm" className={input} />
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div className="flex gap-2">
            <button disabled={busy || text.trim() !== 'DELETE'} onClick={() => void remove()} className="h-11 rounded-xl bg-red-500 px-5 font-semibold text-white disabled:opacity-50">{busy ? 'Deleting…' : 'Delete forever'}</button>
            <button onClick={() => setOpen(false)} className="px-3 text-sm text-muted">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
