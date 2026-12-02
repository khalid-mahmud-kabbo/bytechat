'use client';

import { useEffect, useState } from 'react';
import Avatar from './Avatar';
import { api } from '@/lib/api';
import type { Chat } from '@/lib/types';

type Invite = { id: string; type: 'GROUP' | 'CHANNEL' | 'COMMUNITY'; name: string; description: string | null; avatarUrl: string | null; memberCount: number; joined: boolean };

/** What an invite link leads to, with a Join button. */
export default function InviteJoin({ code, onJoined }: { code: string; onJoined: (chat: Chat) => void }) {
  const [inv, setInv] = useState<Invite | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setInv(null);
    setError('');
    api<{ invite: Invite }>(`/invites/${code}`).then((r) => setInv(r.invite)).catch((e) => setError(e instanceof Error ? e.message : 'Invalid link'));
  }, [code]);

  async function join() {
    setBusy(true);
    try {
      const r = await api<{ chat: Chat }>(`/invites/${code}/join`, { method: 'POST' });
      onJoined(r.chat);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join');
      setBusy(false);
    }
  }

  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (!inv) return <p className="text-sm text-muted">Loading…</p>;
  const kind = inv.type === 'CHANNEL' ? 'channel' : inv.type === 'COMMUNITY' ? 'community' : 'group';
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-app p-5 text-center">
      <Avatar name={inv.name} src={inv.avatarUrl} size={80} group={inv.type === 'GROUP'} broadcast={inv.type === 'CHANNEL'} />
      <div className="text-lg font-bold">{inv.name}</div>
      <div className="text-sm text-muted">{kind[0].toUpperCase() + kind.slice(1)} · {inv.memberCount} {inv.type === 'CHANNEL' ? 'followers' : 'members'}</div>
      {inv.description && <p className="text-sm">{inv.description}</p>}
      <button disabled={busy} onClick={() => void join()} className="mt-2 h-11 w-full rounded-xl bg-brand font-semibold text-white disabled:opacity-50">
        {inv.joined ? `Open ${kind}` : busy ? 'Joining…' : `Join ${kind}`}
      </button>
    </div>
  );
}
