'use client';

import { useEffect, useState } from 'react';
import { Bell, ChevronRight, Clock, FileText, Link2, Lock, LogOut, MoreHorizontal, Pencil, Phone, Search, Trash2, UserPlus, Video, X } from 'lucide-react';
import Avatar from './Avatar';
import GroupEditModal from './GroupEditModal';
import NewChatModal from './NewChatModal';
import { api } from '@/lib/api';
import { startCall } from '@/lib/call-manager';
import { useAuth } from '@/lib/auth-store';
import { useChatStore } from '@/lib/chat-store';
import { durationLabel, formatSize, lastSeenText } from '@/lib/format';
import { isMuted, MUTE_FOREVER, setChatSettings, setDisappearing } from '@/lib/chat-actions';
import type { Chat, Message } from '@/lib/types';
import { contactOf, displayName, isBroadcast } from '@/lib/types';


export default function ContactInfo({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const meId = useAuth((s) => s.user?.id);
  const lastId = chat.lastMessage?.id;
  const [media, setMedia] = useState<Message[]>([]);
  const [docs, setDocs] = useState<Message[]>([]);
  const [blocked, setBlocked] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const isGroup = chat.type !== 'DIRECT'; // groups, channels and communities share this panel
  const broadcast = isBroadcast(chat);
  const canManage = isGroup && chat.myRole !== 'MEMBER';
  const [invite, setInvite] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [more, setMore] = useState(false);
  const muted = isMuted(chat);

  // refresh the shared media whenever the chat changes or a new message arrives
  useEffect(() => {
    let off = false;
    api<{ messages: Message[] }>(`/chats/${chat.id}/media?kind=media`).then((r) => !off && setMedia(r.messages)).catch(() => {});
    api<{ messages: Message[] }>(`/chats/${chat.id}/media?kind=docs`).then((r) => !off && setDocs(r.messages)).catch(() => {});
    return () => {
      off = true;
    };
  }, [chat.id, lastId]);

  useEffect(() => {
    if (!chat.peer) return;
    api<{ blockedByMe: boolean }>(`/users/${chat.peer.id}`).then((r) => setBlocked(r.blockedByMe)).catch(() => {});
  }, [chat.peer]);

  async function toggleBlock() {
    if (!chat.peer) return;
    await api(`/users/${chat.peer.id}/block`, { method: blocked ? 'DELETE' : 'POST' });
    setBlocked(!blocked);
  }

  async function leave() {
    if (!meId) return;
    if (broadcast) {
      const owner = chat.myRole === 'OWNER';
      const what = chat.type === 'CHANNEL' ? 'channel' : 'community';
      if (!confirm(owner ? `Delete this ${what}? It is removed for everyone.` : chat.type === 'CHANNEL' ? 'Unfollow this channel?' : 'Leave this community?')) return;
      const base = chat.type === 'CHANNEL' ? `/channels/${chat.id}` : `/communities/${chat.id}`;
      await api(owner ? base : chat.type === 'CHANNEL' ? `${base}/follow` : `${base}/leave`, { method: 'DELETE' }).catch((e) => setNote(e instanceof Error ? e.message : 'Failed'));
      useChatStore.getState().removeChat(chat.id);
      return;
    }
    if (!confirm('Leave this group?')) return;
    await api(`/chats/${chat.id}/members/${meId}`, { method: 'DELETE' });
    useChatStore.getState().removeChat(chat.id);
  }

  async function showInvite(reset = false) {
    try {
      const r = await api<{ url: string }>(`/chats/${chat.id}/invite${reset ? '/reset' : ''}`, { method: reset ? 'POST' : 'GET' });
      setInvite(r.url);
      if (!reset) await navigator.clipboard?.writeText(r.url).catch(() => {});
      setNote(reset ? 'New link created' : 'Link copied');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not get the link');
    }
  }

  async function changeTimer(value: string) {
    const err = await setDisappearing(chat.id, value === '0' ? null : Number(value));
    if (err) setNote(err);
  }

  async function removeMember(userId: string) {
    if (!confirm('Remove this member?')) return;
    await api(`/chats/${chat.id}/members/${userId}`, { method: 'DELETE' });
  }

  const tiles = [...media.map((m) => ({ kind: 'media' as const, m })), ...docs.map((m) => ({ kind: 'doc' as const, m }))];
  const shown = showAll ? tiles : tiles.slice(0, 6);
  const hidden = tiles.length - 6;

  const circle = 'grid h-12 w-12 place-items-center rounded-full border border-line bg-panel text-brand shadow-sm transition hover:bg-soft disabled:opacity-40';

  return (
    <aside className="hidden w-[340px] shrink-0 flex-col overflow-y-auto rounded-3xl bg-panel p-6 shadow-sm xl:flex">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-extrabold">{chat.type === 'CHANNEL' ? 'Channel Info' : chat.type === 'COMMUNITY' ? 'Community Info' : isGroup ? 'Group Info' : 'Contact Info'}</h2>
        <button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-soft">
          <X size={22} />
        </button>
      </div>

      <div className="mt-6 flex flex-col items-center text-center">
        <div className="rounded-full p-1 ring-4 ring-soft">
          <Avatar name={chat.title} src={chat.avatarUrl} size={132} online={!isGroup && chat.peer?.isOnline} group={chat.type === 'GROUP' && !chat.avatarUrl} broadcast={chat.type === 'CHANNEL'} />
        </div>
        <div className="mt-4 text-2xl font-extrabold leading-tight">{chat.title}</div>
        {isGroup ? (
          <div className="mt-1 text-sm text-muted">
            {broadcast ? `${chat.memberCount ?? 0} ${chat.type === 'CHANNEL' ? 'followers' : 'members'}` : `${chat.members.length} members`}
          </div>
        ) : (
          <>
            <div className="mt-1 text-[15px] text-muted">{contactOf(chat.peer)}</div>
            {!chat.peer?.isOnline && <div className="text-xs text-muted">{lastSeenText(chat.peer?.lastSeenAt ?? null)}</div>}
          </>
        )}
      </div>

      <div className="relative mt-5 flex justify-center gap-5">
        <button disabled={!chat.peer} onClick={() => chat.peer && void startCall(chat.peer, 'AUDIO')} className="flex flex-col items-center gap-1.5 text-xs font-medium disabled:opacity-40">
          <span className={circle}><Phone size={20} /></span>Audio
        </button>
        <button disabled={!chat.peer} onClick={() => chat.peer && void startCall(chat.peer, 'VIDEO')} className="flex flex-col items-center gap-1.5 text-xs font-medium disabled:opacity-40">
          <span className={circle}><Video size={20} /></span>Video
        </button>
        <button onClick={() => window.dispatchEvent(new Event('hn:chat-search'))} className="flex flex-col items-center gap-1.5 text-xs font-medium">
          <span className={circle}><Search size={20} /></span>Search
        </button>
        <button onClick={() => setMore((v) => !v)} className="flex flex-col items-center gap-1.5 text-xs font-medium">
          <span className={circle}><MoreHorizontal size={20} /></span>More
        </button>
        {more && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMore(false)} />
            <div className="absolute right-0 top-[72px] z-20 w-52 overflow-hidden rounded-2xl border border-line bg-panel py-1 text-sm shadow-xl">
              {!isGroup && contactOf(chat.peer) && (
                <button onClick={() => { void navigator.clipboard?.writeText(contactOf(chat.peer)); setNote('Copied'); setMore(false); }} className="block w-full px-4 py-2.5 text-left hover:bg-soft">
                  Copy {chat.peer?.phone ? 'number' : 'email'}
                </button>
              )}
              {!isGroup && (
                <button onClick={() => { setMore(false); void toggleBlock(); }} className="block w-full px-4 py-2.5 text-left text-red-500 hover:bg-soft">
                  {blocked ? 'Unblock' : 'Block'} {chat.title}
                </button>
              )}
              {isGroup && (
                <button onClick={() => { setMore(false); void leave(); }} className="block w-full px-4 py-2.5 text-left text-red-500 hover:bg-soft">
                  {broadcast ? (chat.myRole === 'OWNER' ? 'Delete' : chat.type === 'CHANNEL' ? 'Unfollow' : 'Leave') : 'Leave group'}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="mt-6 border-t border-line pt-4">
        <div className="flex items-center justify-between">
          <div className="font-bold">{isGroup ? 'Description' : 'About'}</div>
          {canManage && (
            <button onClick={() => setShowEdit(true)} aria-label="Edit" className="text-brand"><Pencil size={16} /></button>
          )}
        </div>
        <p className="mt-1 text-[15px]">{(isGroup ? chat.description : chat.peer?.about) || '—'}</p>
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <div className="flex items-center justify-between">
          <div className="font-bold">Media, Links and Docs</div>
          {tiles.length > 6 || showAll ? (
            <button onClick={() => setShowAll((v) => !v)} className="flex items-center text-sm font-medium text-brand">
              {showAll ? 'Show less' : 'See All'} <ChevronRight size={15} className={showAll ? 'rotate-90' : ''} />
            </button>
          ) : null}
        </div>
        {tiles.length === 0 && <p className="mt-2 text-sm text-muted">Nothing shared yet</p>}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {shown.map((t, i) => {
            const m = t.m;
            const last = !showAll && i === 5 && hidden > 0;
            return (
              <a key={m.id} href={m.media?.url} target="_blank" rel="noreferrer" className="relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-app">
                {t.kind === 'media' ? (
                  m.type === 'IMAGE' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.media?.url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <video src={m.media?.url} preload="metadata" className="h-full w-full object-cover" />
                  )
                ) : (
                  <span className="flex flex-col items-center gap-1 text-red-500">
                    <FileText size={26} />
                    <span className="text-[10px] font-bold uppercase">{(m.media?.fileName?.split('.').pop() ?? 'file').slice(0, 4)}</span>
                  </span>
                )}
                {last && <span className="absolute inset-0 grid place-items-center bg-black/55 text-lg font-bold text-white">+{hidden + 1}</span>}
              </a>
            );
          })}
        </div>
      </div>

      <div className="mt-5 space-y-1 border-t border-line pt-3 text-sm">
        <label className="flex cursor-pointer items-center justify-between rounded-xl px-1 py-2.5">
          <span className="flex items-center gap-3 font-medium"><Bell size={18} className="text-ink/80" /> Mute Notifications</span>
          <input
            type="checkbox"
            role="switch"
            checked={muted}
            onChange={() => void setChatSettings(chat.id, { mutedUntil: muted ? null : MUTE_FOREVER }).catch(() => {})}
            className="h-6 w-11 cursor-pointer appearance-none rounded-full bg-line transition checked:bg-brand relative before:absolute before:left-0.5 before:top-0.5 before:h-5 before:w-5 before:rounded-full before:bg-white before:shadow before:transition checked:before:translate-x-5"
          />
        </label>

        {(!isGroup || canManage) && (
          <label className="flex items-center justify-between rounded-xl px-1 py-2.5">
            <span className="flex items-center gap-3 font-medium"><Clock size={18} className="text-ink/80" /> Disappearing Messages</span>
            <select
              value={chat.disappearAfterSec ?? 0}
              onChange={(e) => void changeTimer(e.target.value)}
              className="cursor-pointer bg-transparent text-right text-sm font-medium text-ink outline-none"
            >
              {[0, 86400, 604800, 7776000].map((x) => <option key={x} value={x}>{durationLabel(x)}</option>)}
            </select>
          </label>
        )}

        <div className="flex items-start justify-between gap-3 rounded-xl px-1 py-2.5">
          <span className="flex items-center gap-3 font-medium"><Lock size={18} className="text-ink/80" /> Security</span>
          <span className="max-w-[150px] text-right text-xs text-muted">Chats and calls are sent over a secure connection</span>
        </div>
      </div>

      {canManage && (
        <div className="mt-3 border-t border-line pt-4">
          <div className="flex items-center gap-2 font-bold"><Link2 size={16} /> Invite link</div>
          {invite ? (
            <div className="mt-2 break-all rounded-xl bg-app p-2 text-xs">{invite}</div>
          ) : (
            <button onClick={() => void showInvite()} className="mt-2 text-sm font-medium text-brand">Copy invite link</button>
          )}
          {invite && (
            <button onClick={() => void showInvite(true)} className="mt-1 text-xs font-medium text-red-500">Reset link</button>
          )}
        </div>
      )}
      {note && <p className="mt-3 text-xs text-muted" onClick={() => setNote('')}>{note}</p>}

      {isGroup ? (
        <div className="mt-6">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{broadcast ? 'Admins' : 'Members'}</span>
            {canManage && !broadcast && (
              <button onClick={() => setShowAdd(true)} className="flex items-center gap-1 text-sm font-medium text-brand">
                <UserPlus size={16} /> Add
              </button>
            )}
          </div>
          <div className="mt-2 space-y-1">
            {chat.members.map((m) => (
              <div key={m.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-soft">
                <Avatar name={displayName(m)} src={m.avatarUrl} size={36} online={m.isOnline} />
                <span className="min-w-0 flex-1 truncate text-sm">{m.id === meId ? 'You' : (displayName(m))}</span>
                {m.role !== 'MEMBER' && <span className="rounded-full bg-soft px-2 py-0.5 text-[10px] font-semibold text-brand">{m.role.toLowerCase()}</span>}
                {canManage && m.id !== meId && m.role !== 'OWNER' && (
                  <button onClick={() => removeMember(m.id)} aria-label="Remove member" className="text-muted hover:text-red-500">
                    <X size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button onClick={leave} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-line py-2.5 text-sm font-medium text-red-500 hover:bg-soft">
            {broadcast && chat.myRole === 'OWNER' ? <Trash2 size={16} /> : <LogOut size={16} />}
            {broadcast ? (chat.myRole === 'OWNER' ? (chat.type === 'CHANNEL' ? 'Delete channel' : 'Delete community') : chat.type === 'CHANNEL' ? 'Unfollow channel' : 'Leave community') : 'Leave group'}
          </button>
        </div>
      ) : null}

      {showEdit && <GroupEditModal chat={chat} onClose={() => setShowEdit(false)} />}
      {showAdd && <NewChatModal mode="add" chatId={chat.id} excludeIds={chat.members.map((m) => m.id)} onClose={() => setShowAdd(false)} />}
    </aside>
  );
}
