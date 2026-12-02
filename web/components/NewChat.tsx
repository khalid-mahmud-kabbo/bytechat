'use client';
import { useEffect, useState } from 'react';
import { Avatar } from './Avatar';
import { get } from '@/lib/api';
import { openChat, startDirect } from '@/lib/store';
import type { User } from '@/lib/types';

export function NewChat({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) return setUsers([]);
    const t = setTimeout(async () => {
      try { setUsers((await get<{ users: User[] }>(`/users/search?q=${encodeURIComponent(q.trim())}`)).users); } catch { setUsers([]); }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  async function open(u: User) {
    if (busy) return;
    setBusy(true);
    try {
      await openChat(await startDirect(u.id));
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>New chat</h3>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, phone or email" />
        <div className="people">
          {users.map((u) => (
            <button key={u.id} onClick={() => void open(u)}>
              <Avatar url={u.avatarUrl} size={40} />
              <span><b>{u.name ?? u.email ?? u.phone}</b><small>{u.about}</small></span>
            </button>
          ))}
          {q.trim().length >= 2 && users.length === 0 && <p className="muted pad">No one found</p>}
        </div>
        <div className="actions"><button onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
