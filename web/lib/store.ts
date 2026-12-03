'use client';
import { useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import { ApiError, SOCKET_URL, api, get, getTokens, post } from './api';
import type { Chat, Message, User } from './types';
import { preview } from './types';

type State = {
  me: User | null;
  chats: Chat[];
  messages: Record<string, Message[]>;
  hasMore: Record<string, boolean>;
  typing: Record<string, Record<string, number>>; // chatId -> userId -> expires (ms)
  activeId: string | null;
  connected: boolean;
  loaded: boolean;
};

let state: State = { me: null, chats: [], messages: {}, hasMore: {}, typing: {}, activeId: null, connected: false, loaded: false };
const subs = new Set<() => void>();
const set = (patch: Partial<State> | ((s: State) => Partial<State>)) => {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  subs.forEach((f) => f());
};
export const getState = () => state;
export const useStore = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), getState, getState);

let socket: Socket | null = null;
const rid = () => 'w' + Math.random().toString(36).slice(2) + Date.now().toString(36);

// ----------------------------------------------------------------------- helpers
const byRecent = (a: Chat, b: Chat) => {
  if (!!a.pinnedAt !== !!b.pinnedAt) return a.pinnedAt ? -1 : 1;
  return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
};

function upsertChat(c: Chat) {
  set((s) => {
    const rest = s.chats.filter((x) => x.id !== c.id);
    return { chats: [...rest, c].sort(byRecent) };
  });
}

function patchChat(id: string, fn: (c: Chat) => Chat) {
  set((s) => ({ chats: s.chats.map((c) => (c.id === id ? fn(c) : c)).sort(byRecent) }));
}

function putMessage(m: Message) {
  set((s) => {
    const list = s.messages[m.chatId];
    if (!list) return {};
    const i = list.findIndex((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId));
    const next = i >= 0 ? list.map((x, j) => (j === i ? { ...m } : x)) : [...list, m];
    next.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    return { messages: { ...s.messages, [m.chatId]: next } };
  });
}

function notify(chat: Chat | undefined, m: Message) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && state.activeId === m.chatId) return;
  const n = new Notification(chat?.title ?? 'New message', { body: preview(m), tag: m.chatId });
  n.onclick = () => {
    window.focus();
    void openChat(m.chatId);
    n.close();
  };
}

// ----------------------------------------------------------------------- loading
export async function loadChats() {
  const r = await get<{ chats: Chat[] }>('/chats');
  set({ chats: r.chats.sort(byRecent), loaded: true });
}

export async function loadChat(id: string) {
  try {
    const r = await get<{ chat: Chat }>(`/chats/${id}`);
    const old = state.chats.find((c) => c.id === id);
    // the single-chat endpoint knows my unread count too
    upsertChat({ ...r.chat, unread: state.activeId === id ? 0 : (r.chat.unread ?? old?.unread ?? 0) });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) set((s) => ({ chats: s.chats.filter((c) => c.id !== id) }));
  }
}

async function loadMessages(id: string, before?: string) {
  const r = await get<{ messages: Message[]; hasMore: boolean }>(`/chats/${id}/messages?limit=40${before ? `&before=${encodeURIComponent(before)}` : ''}`);
  set((s) => {
    const old = s.messages[id] ?? [];
    const merged = before ? [...r.messages, ...old] : [...r.messages, ...old.filter((o) => o.pending || o.failed)];
    const seen = new Set<string>();
    const list = merged.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
    return { messages: { ...s.messages, [id]: list }, hasMore: { ...s.hasMore, [id]: r.hasMore } };
  });
}

export async function loadOlder(id: string) {
  const first = state.messages[id]?.find((m) => !m.pending);
  if (first) await loadMessages(id, first.createdAt);
}

export async function openChat(id: string | null) {
  set({ activeId: id });
  if (!id) return;
  if (!state.messages[id]) await loadMessages(id);
  markRead(id);
}

export function markRead(id: string) {
  const c = state.chats.find((x) => x.id === id);
  if (!c || c.unread === 0) return;
  patchChat(id, (x) => ({ ...x, unread: 0 }));
  socket?.emit('chat:read', { chatId: id });
}

// ----------------------------------------------------------------------- sending
function emitSend(payload: Record<string, unknown>, clientId: string) {
  const chatId = payload.chatId as string;
  const fail = () => set((s) => ({ messages: { ...s.messages, [chatId]: (s.messages[chatId] ?? []).map((m) => (m.clientId === clientId ? { ...m, pending: false, failed: true } : m)) } }));
  if (!socket?.connected) return fail();
  socket.timeout(15000).emit('message:send', payload, (err: unknown, res?: { ok: boolean; data?: Message }) => {
    if (err || !res?.ok || !res.data) return fail();
    putMessage(res.data);
    patchChat(chatId, (c) => ({ ...c, lastMessage: res.data!, lastMessageAt: res.data!.createdAt }));
  });
}

function addLocal(chatId: string, partial: Partial<Message> & { type: string }): { clientId: string } {
  const clientId = rid();
  const m: Message = {
    id: clientId, clientId, chatId, senderId: state.me!.id, text: null, media: null, replyTo: null, reactions: [],
    createdAt: new Date().toISOString(), pending: true, ...partial,
  };
  set((s) => ({ messages: { ...s.messages, [chatId]: [...(s.messages[chatId] ?? []), m] } }));
  patchChat(chatId, (c) => ({ ...c, lastMessage: m, lastMessageAt: m.createdAt }));
  return { clientId };
}

type Reply = Pick<Message, 'id' | 'senderId' | 'type' | 'text'> | null;
const replyRef = (r: Reply) => (r ? { id: r.id, senderId: r.senderId, type: r.type, text: r.text } : null);

export function sendText(chatId: string, text: string, replyTo: Reply = null, mentionIds: string[] = []) {
  const { clientId } = addLocal(chatId, { type: 'TEXT', text, replyTo: replyRef(replyTo) });
  emitSend({ chatId, clientId, type: 'TEXT', text, ...(replyTo ? { replyToId: replyTo.id } : {}), ...(mentionIds.length ? { mentionIds } : {}) }, clientId);
}

export function sendGif(chatId: string, gif: { url: string; previewUrl: string; width: number; height: number }) {
  const text = JSON.stringify({ url: gif.url, previewUrl: gif.previewUrl, w: gif.width, h: gif.height });
  const { clientId } = addLocal(chatId, { type: 'GIF', text });
  emitSend({ chatId, clientId, type: 'GIF', text }, clientId);
}

export function sendPoll(chatId: string, poll: { question: string; options: string[]; multiple: boolean }) {
  const { clientId } = addLocal(chatId, { type: 'POLL', text: poll.question });
  emitSend({ chatId, clientId, type: 'POLL', poll }, clientId);
}

export async function sendFile(chatId: string, file: File, replyTo: Reply = null): Promise<string | null> {
  const kind = file.type.startsWith('image/') ? 'IMAGE' : file.type.startsWith('video/') ? 'VIDEO' : file.type.startsWith('audio/') ? 'AUDIO' : 'DOCUMENT';
  const { clientId } = addLocal(chatId, { type: kind, replyTo: replyRef(replyTo), media: { id: clientId0(), url: URL.createObjectURL(file), thumbnailUrl: null, mimeType: file.type, size: file.size, fileName: file.name, width: null, height: null, durationMs: null } });
  try {
    const form = new FormData();
    form.append('file', file, file.name);
    const r = await api<{ media: { id: string } }>('POST', '/media', undefined, form);
    emitSend({ chatId, clientId, type: kind, mediaId: r.media.id, ...(replyTo ? { replyToId: replyTo.id } : {}) }, clientId);
    return null;
  } catch (e) {
    set((s) => ({ messages: { ...s.messages, [chatId]: (s.messages[chatId] ?? []).map((m) => (m.clientId === clientId ? { ...m, pending: false, failed: true } : m)) } }));
    return e instanceof ApiError ? e.message : 'Upload failed';
  }
}
const clientId0 = () => 'local-media';

export function retry(m: Message) {
  if (!m.failed || m.type !== 'TEXT') return;
  set((s) => ({ messages: { ...s.messages, [m.chatId]: (s.messages[m.chatId] ?? []).filter((x) => x.id !== m.id) } }));
  sendText(m.chatId, m.text ?? '', m.replyTo as Reply);
}

export function react(messageId: string, emoji: string) {
  socket?.emit('message:react', { messageId, emoji });
}

export async function vote(messageId: string, optionIds: string[]): Promise<string | null> {
  try {
    const r = await post<{ message: Message }>(`/chats/messages/${messageId}/vote`, { optionIds });
    putMessage(r.message);
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.message : 'Could not vote';
  }
}

export function deleteForEveryone(messageId: string) {
  socket?.emit('message:delete', { messageId });
}

let typingTimer: ReturnType<typeof setTimeout> | undefined;
let typingOn = false;
export function typing(chatId: string) {
  if (!typingOn) {
    typingOn = true;
    socket?.emit('typing', { chatId, isTyping: true });
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    typingOn = false;
    socket?.emit('typing', { chatId, isTyping: false });
  }, 3000);
}

export async function startDirect(userId: string): Promise<string> {
  const r = await post<{ chat: Chat }>('/chats/direct', { userId });
  upsertChat(r.chat);
  return r.chat.id;
}

// ----------------------------------------------------------------------- realtime
export function start(me: User) {
  if (socket) return;
  set({ me });
  socket = io(SOCKET_URL, {
    auth: (cb) => cb({ token: getTokens()?.access ?? '' }),
    transports: ['websocket', 'polling'],
  });

  socket.on('connect', async () => {
    set({ connected: true });
    try {
      await loadChats();
      if (state.activeId) await loadMessages(state.activeId);
    } catch { /* retried on the next connect */ }
  });
  socket.on('disconnect', () => set({ connected: false }));

  socket.on('message:new', (m: Message) => {
    const known = state.chats.find((c) => c.id === m.chatId);
    putMessage(m);
    const mine = m.senderId === state.me?.id;
    if (!known) {
      void loadChat(m.chatId);
    } else {
      const here = state.activeId === m.chatId && document.visibilityState === 'visible';
      patchChat(m.chatId, (c) => ({ ...c, lastMessage: m, lastMessageAt: m.createdAt, unread: mine || here ? c.unread : c.unread + 1 }));
    }
    if (!mine) {
      if (state.activeId === m.chatId && document.visibilityState === 'visible') {
        patchChat(m.chatId, (c) => ({ ...c, unread: 0 }));
        socket?.emit('chat:read', { chatId: m.chatId });
      } else {
        notify(known, m);
      }
    }
  });
  socket.on('message:updated', (m: Message) => {
    putMessage(m);
    patchChat(m.chatId, (c) => ({ ...c, lastMessage: c.lastMessage?.id === m.id ? m : c.lastMessage, pinnedMessage: c.pinnedMessage?.id === m.id ? m : c.pinnedMessage }));
  });
  socket.on('message:status', (d: { updates: { id: string; chatId: string; status: Message['status'] }[] }) => {
    set((s) => {
      const messages = { ...s.messages };
      for (const u of d.updates) {
        if (messages[u.chatId]) messages[u.chatId] = messages[u.chatId].map((m) => (m.id === u.id ? { ...m, status: u.status } : m));
      }
      return { messages };
    });
  });
  socket.on('message:expired', (d: { chatId: string; ids: string[] }) => {
    const gone = new Set(d.ids);
    set((s) => ({ messages: { ...s.messages, [d.chatId]: (s.messages[d.chatId] ?? []).filter((m) => !gone.has(m.id)) } }));
    void loadChat(d.chatId);
  });
  socket.on('chat:updated', (d: { chatId: string }) => void loadChat(d.chatId));
  socket.on('chat:read', (d: { chatId: string }) => patchChat(d.chatId, (c) => ({ ...c, unread: 0 })));
  socket.on('typing', (d: { chatId: string; userId: string; isTyping: boolean }) => {
    set((s) => {
      const forChat = { ...(s.typing[d.chatId] ?? {}) };
      if (d.isTyping) forChat[d.userId] = Date.now() + 5000;
      else delete forChat[d.userId];
      return { typing: { ...s.typing, [d.chatId]: forChat } };
    });
  });
  socket.on('presence:update', (d: { userId: string; isOnline: boolean; lastSeenAt: string | null }) => {
    set((s) => ({
      chats: s.chats.map((c) => (c.peer?.id === d.userId ? { ...c, peer: { ...c.peer, isOnline: d.isOnline, lastSeenAt: d.lastSeenAt } } : c)),
    }));
  });
  socket.on('connect_error', () => set({ connected: false }));
}

export function stop() {
  socket?.disconnect();
  socket = null;
  state = { me: null, chats: [], messages: {}, hasMore: {}, typing: {}, activeId: null, connected: false, loaded: false };
  subs.forEach((f) => f());
}
