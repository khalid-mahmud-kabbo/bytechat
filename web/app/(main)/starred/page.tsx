'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Star } from 'lucide-react';
import { api } from '@/lib/api';
import { useChatStore } from '@/lib/chat-store';
import { formatListTime, messagePreview } from '@/lib/format';
import { openChatById } from '@/lib/open-chat';
import { useStarred } from '@/lib/starred-store';
import type { Message } from '@/lib/types';

/** Messages I starred, newest star first. */
export default function StarredPage() {
  const router = useRouter();
  const chats = useChatStore((s) => s.chats);
  const toggle = useStarred((s) => s.toggle);
  const [items, setItems] = useState<Message[] | null>(null);

  useEffect(() => {
    api<{ messages: Message[] }>('/chats/starred').then((r) => setItems(r.messages)).catch(() => setItems([]));
  }, []);

  async function open(m: Message) {
    if (await openChatById(m.chatId, m.id)) router.push('/chats');
  }

  async function unstar(m: Message) {
    await toggle(m.id);
    setItems((l) => (l ?? []).filter((x) => x.id !== m.id));
  }

  return (
    <div className="h-full overflow-y-auto bg-app p-6">
      <div className="mx-auto max-w-xl">
        <h1 className="mb-4 text-2xl font-bold">Starred messages</h1>
        {items === null && <p className="text-muted">Loading…</p>}
        {items?.length === 0 && <p className="rounded-2xl bg-panel p-6 text-muted">No starred messages yet. Hover a message and tap the star to keep it here.</p>}
        <div className="space-y-2">
          {items?.map((m) => (
            <div key={m.id} className="flex items-start gap-3 rounded-2xl bg-panel p-4">
              <button onClick={() => void open(m)} className="min-w-0 flex-1 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{chats.find((c) => c.id === m.chatId)?.title ?? 'Chat'}</span>
                  <span className="shrink-0 text-xs text-muted">{formatListTime(m.createdAt)}</span>
                </div>
                <div className="mt-1 line-clamp-3 text-sm text-muted">{messagePreview(m)}</div>
              </button>
              <button onClick={() => void unstar(m)} aria-label="Remove star" className="text-amber-400"><Star size={18} className="fill-current" /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
