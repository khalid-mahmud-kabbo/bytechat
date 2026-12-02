'use client';

import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import Avatar from './Avatar';
import { api } from '@/lib/api';
import { useChatStore } from '@/lib/chat-store';
import type { Chat } from '@/lib/types';

type Hit = { id: string; name: string; description: string | null; avatarUrl: string | null; memberCount: number; joined: boolean };

/** Find public channels to follow, or create your own. */
export default function ChannelsModal({ start, onClose }: { start: 'find' | 'create'; onClose: () => void }) {
  const [tab, setTab] = useState(start);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (tab !== 'find') return;
    const t = setTimeout(() => {
      api<{ channels: Hit[] }>(`/channels/discover?q=${encodeURIComponent(q.trim())}`).then((r) => setHits(r.channels)).catch(() => setHits([]));
    }, 300);
    return () => clearTimeout(t);
  }, [q, tab]);

  function open(chat: Chat) {
    useChatStore.getState().upsertChat(chat);
    useChatStore.getState().setActive(chat.id);
    onClose();
  }

  async function follow(h: Hit) {
    setBusy(true);
    try {
      open((await api<{ chat: Chat }>(`/channels/${h.id}/follow`, { method: 'POST' })).chat);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not follow');
      setBusy(false);
    }
  }

  async function create() {
    if (!name.trim()) return setError('Give your channel a name');
    setBusy(true);
    try {
      const r = await api<{ chat: Chat }>('/channels', { method: 'POST', body: JSON.stringify({ name: name.trim(), description: desc.trim() || null, isPublic }) });
      open(r.chat);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the channel');
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-3xl bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{tab === 'find' ? 'Find channels' : 'New channel'}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-soft"><X size={20} /></button>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-app p-1 text-sm font-medium">
          {(['find', 'create'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg py-2 ${tab === t ? 'bg-panel shadow-sm' : 'text-muted'}`}>{t === 'find' ? 'Find' : 'Create'}</button>
          ))}
        </div>

        {tab === 'find' ? (
          <>
            <label className="mb-2 flex h-11 items-center gap-2 rounded-xl bg-app px-3 text-muted">
              <Search size={18} />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search channels" className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted" />
            </label>
            <div className="min-h-[120px] flex-1 space-y-1 overflow-y-auto">
              {hits === null && <p className="p-4 text-center text-sm text-muted">Loading…</p>}
              {hits?.length === 0 && <p className="p-4 text-center text-sm text-muted">No channels found</p>}
              {hits?.map((h) => (
                <div key={h.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-soft">
                  <Avatar name={h.name} src={h.avatarUrl} size={42} broadcast />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{h.name}</div>
                    <div className="truncate text-xs text-muted">{h.memberCount} followers{h.description ? ` · ${h.description}` : ''}</div>
                  </div>
                  {h.joined ? (
                    <button onClick={() => { useChatStore.getState().setActive(h.id); onClose(); }} className="rounded-lg border border-line px-3 py-1.5 text-sm">Open</button>
                  ) : (
                    <button disabled={busy} onClick={() => void follow(h)} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">Follow</button>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Channel name" className="h-11 w-full rounded-xl border border-line bg-app px-3 outline-none focus:border-brand" />
            <textarea value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} rows={3} placeholder="Description (optional)" className="w-full resize-none rounded-xl border border-line bg-app p-3 outline-none focus:border-brand" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> Public: anyone can find and follow it</label>
            <button disabled={busy} onClick={() => void create()} className="h-11 w-full rounded-xl bg-brand font-semibold text-white disabled:opacity-50">{busy ? 'Creating…' : 'Create channel'}</button>
          </div>
        )}
        {error && <p className="mt-2 text-sm text-red-500">{error}</p>}
      </div>
    </div>
  );
}
