'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Megaphone, Plus, Search, UsersRound, X } from 'lucide-react';
import Avatar from '@/components/Avatar';
import { api } from '@/lib/api';
import { openChatById } from '@/lib/open-chat';

type Group = { id: string; name: string; avatarUrl: string | null; memberCount: number; joined: boolean };
type Community = { id: string; name: string; description: string | null; avatarUrl: string | null; isPublic: boolean; memberCount: number; myRole: 'OWNER' | 'ADMIN' | 'MEMBER'; groups: Group[] };
type Hit = { id: string; name: string; description: string | null; avatarUrl: string | null; memberCount: number; groupCount: number; joined: boolean };

const inputCls = 'h-11 w-full rounded-xl border border-line bg-app px-3 outline-none focus:border-brand';

/** Communities: one announcement chat plus groups people can join. */
export default function CommunitiesPage() {
  const router = useRouter();
  const [items, setItems] = useState<Community[] | null>(null);
  const [modal, setModal] = useState<'create' | 'find' | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setItems((await api<{ communities: Community[] }>('/communities')).communities);
    } catch {
      setItems((x) => x ?? []);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function open(id: string) {
    if (await openChatById(id)) router.push('/chats');
  }

  async function joinGroup(c: Community, g: Group) {
    try {
      await api(`/communities/${c.id}/groups/${g.id}/join`, { method: 'POST' });
      await open(g.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join');
    }
  }

  async function newGroup(c: Community) {
    const name = prompt('Group name');
    if (!name?.trim()) return;
    try {
      await api(`/communities/${c.id}/groups`, { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the group');
    }
  }

  async function leave(c: Community) {
    const owner = c.myRole === 'OWNER';
    if (!confirm(owner ? 'Delete this community? Its groups stay as normal groups.' : 'Leave this community?')) return;
    try {
      await api(owner ? `/communities/${c.id}` : `/communities/${c.id}/leave`, { method: 'DELETE' });
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-app p-6">
      <div className="mx-auto max-w-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">Communities</h1>
          <div className="flex gap-2">
            <button onClick={() => setModal('find')} className="flex items-center gap-1.5 rounded-xl border border-line bg-panel px-3 py-2 text-sm font-medium"><Search size={16} /> Find</button>
            <button onClick={() => setModal('create')} className="flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-sm font-medium text-white"><Plus size={16} /> New community</button>
          </div>
        </div>
        {error && <p className="mb-3 text-sm text-red-500" onClick={() => setError('')}>{error}</p>}
        {items === null && <p className="text-muted">Loading…</p>}
        {items?.length === 0 && (
          <div className="rounded-3xl bg-panel p-10 text-center">
            <UsersRound size={44} className="mx-auto mb-3 text-brand" />
            <h2 className="text-lg font-bold">Stay connected with a community</h2>
            <p className="mt-1 text-sm text-muted">Communities bring members together in topic-based groups, with one place for announcements.</p>
          </div>
        )}
        <div className="space-y-4">
          {items?.map((c) => (
            <div key={c.id} className="overflow-hidden rounded-3xl bg-panel shadow-sm">
              <div className="flex items-center gap-3 p-4">
                <Avatar name={c.name} src={c.avatarUrl} size={52} group />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-bold">{c.name}</div>
                  <div className="text-sm text-muted">{c.memberCount} members{c.description ? ` · ${c.description}` : ''}</div>
                </div>
                {c.myRole !== 'MEMBER' && <button onClick={() => void newGroup(c)} className="rounded-lg border border-line px-3 py-1.5 text-sm">New group</button>}
                <button onClick={() => void leave(c)} className="text-sm text-red-500">{c.myRole === 'OWNER' ? 'Delete' : 'Leave'}</button>
              </div>
              <button onClick={() => void open(c.id)} className="flex w-full items-center gap-3 border-t border-line px-4 py-3 text-left hover:bg-soft/50">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-brand text-white"><Megaphone size={17} /></span>
                <span className="font-medium">Announcements</span>
              </button>
              {c.groups.map((g) => (
                <div key={g.id} className="flex items-center gap-3 border-t border-line px-4 py-3">
                  <Avatar name={g.name} src={g.avatarUrl} size={36} group />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{g.name}</div>
                    <div className="text-xs text-muted">{g.memberCount} members</div>
                  </div>
                  {g.joined ? (
                    <button onClick={() => void open(g.id)} className="rounded-lg border border-line px-3 py-1.5 text-sm">Open</button>
                  ) : (
                    <button onClick={() => void joinGroup(c, g)} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white">Join</button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      {modal === 'create' && <CreateModal onClose={() => setModal(null)} onDone={() => { setModal(null); void load(); }} />}
      {modal === 'find' && <FindModal onClose={() => setModal(null)} onDone={() => { setModal(null); void load(); }} />}
    </div>
  );
}

function CreateModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!name.trim()) return setError('Give your community a name');
    setBusy(true);
    try {
      await api('/communities', { method: 'POST', body: JSON.stringify({ name: name.trim(), description: desc.trim() || null, isPublic }) });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create it');
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md space-y-3 rounded-3xl bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold">New community</h2><button onClick={onClose} aria-label="Close"><X size={20} /></button></div>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Community name" className={inputCls} />
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} rows={3} placeholder="Description (optional)" className="w-full resize-none rounded-xl border border-line bg-app p-3 outline-none focus:border-brand" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> Public: anyone can find and join (off = only people you add)</label>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <button disabled={busy} onClick={() => void create()} className="h-11 w-full rounded-xl bg-brand font-semibold text-white disabled:opacity-50">{busy ? 'Creating…' : 'Create community'}</button>
      </div>
    </div>
  );
}

function FindModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      api<{ communities: Hit[] }>(`/communities/discover?q=${encodeURIComponent(q.trim())}`).then((r) => setHits(r.communities)).catch(() => setHits([]));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  async function join(h: Hit) {
    setBusy(h.id);
    try {
      await api(`/communities/${h.id}/join`, { method: 'POST' });
      onDone();
    } catch {
      setBusy('');
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-3xl bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">Find communities</h2><button onClick={onClose} aria-label="Close"><X size={20} /></button></div>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search communities" className={`${inputCls} mb-2`} />
        <div className="min-h-[120px] flex-1 space-y-1 overflow-y-auto">
          {hits === null && <p className="p-4 text-center text-sm text-muted">Loading…</p>}
          {hits?.length === 0 && <p className="p-4 text-center text-sm text-muted">No public communities found</p>}
          {hits?.map((h) => (
            <div key={h.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-soft">
              <Avatar name={h.name} src={h.avatarUrl} size={42} group />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{h.name}</div>
                <div className="truncate text-xs text-muted">{h.memberCount} members · {h.groupCount} groups</div>
              </div>
              {h.joined ? <span className="text-xs text-muted">Joined</span> : <button disabled={busy === h.id} onClick={() => void join(h)} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">Join</button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
