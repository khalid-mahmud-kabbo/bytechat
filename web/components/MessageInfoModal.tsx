'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import Avatar from './Avatar';
import { api } from '@/lib/api';
import { formatListTime, formatTime } from '@/lib/format';
import { displayName, type LiteUser } from '@/lib/types';

type Row = { user: LiteUser; at: string | null };
type Info = { sentAt: string; readBy: Row[]; deliveredTo: Row[]; waiting: LiteUser[] };

/** Who read / received my message (own messages in private chats and groups). */
export default function MessageInfoModal({ messageId, onClose }: { messageId: string; onClose: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Info>(`/chats/message-info/${messageId}`).then(setInfo).catch((e) => setError(e instanceof Error ? e.message : 'Could not load'));
  }, [messageId]);

  const section = (title: string, rows: Row[]) =>
    rows.length === 0 ? null : (
      <div>
        <p className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{title}</p>
        {rows.map((r) => (
          <div key={r.user.id} className="flex items-center gap-3 py-1.5">
            <Avatar name={displayName(r.user)} src={r.user.avatarUrl} size={34} />
            <span className="flex-1 truncate text-sm">{displayName(r.user)}</span>
            {r.at && <span className="text-xs text-muted">{formatListTime(r.at)} {formatTime(r.at)}</span>}
          </div>
        ))}
      </div>
    );

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div className="max-h-[80dvh] w-full max-w-sm overflow-y-auto rounded-3xl bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Message info</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-soft"><X size={20} /></button>
        </div>
        {error && <p className="mt-3 text-sm text-red-500">{error}</p>}
        {!info && !error && <p className="mt-3 text-sm text-muted">Loading…</p>}
        {info && (
          <>
            {section('Read by', info.readBy)}
            {section('Delivered to', info.deliveredTo)}
            {info.waiting.length > 0 && section('Not delivered yet', info.waiting.map((u) => ({ user: u, at: null })))}
            {info.readBy.length + info.deliveredTo.length + info.waiting.length === 0 && <p className="mt-3 text-sm text-muted">No details yet.</p>}
          </>
        )}
      </div>
    </div>
  );
}
