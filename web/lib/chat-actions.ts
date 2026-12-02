import { api } from './api';
import { useAuth } from './auth-store';
import { useChatStore } from './chat-store';
import { getSocket } from './socket';
import type { Chat, MediaInfo, Message } from './types';

type SendPayload = {
  chatId: string;
  clientId: string;
  type: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'VOICE' | 'DOCUMENT' | 'LOCATION' | 'CONTACT' | 'POLL' | 'GIF';
  text?: string;
  mediaId?: string;
  replyToId?: string;
  mentionIds?: string[];
  poll?: { question: string; options: string[]; multiple: boolean };
};
type SendAck = { ok: true; data: Message } | { ok: false; error: string };

// clientId -> function that (re)tries the whole send. Same clientId = server never duplicates.
const jobs = new Map<string, () => void>();

function emitSend(payload: SendPayload) {
  getSocket()
    .timeout(20_000)
    .emit('message:send', payload, (err: Error | null, res?: SendAck) => {
      const store = useChatStore.getState();
      if (err || !res || !res.ok) {
        store.patchPending(payload.chatId, payload.clientId, { pending: false, failed: true });
        return;
      }
      jobs.delete(payload.clientId);
      store.addMessage(res.data, { incrementUnread: false });
    });
}

function optimistic(chatId: string, over: Partial<Message> & { clientId: string; type: Message['type'] }, replyTo?: Message | null): Message {
  const me = useAuth.getState().user!;
  return {
    id: over.clientId,
    chatId,
    senderId: me.id,
    text: null,
    media: null,
    reactions: [],
    status: 'sent',
    editedAt: null,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    pending: true,
    replyTo: replyTo ? { id: replyTo.id, senderId: replyTo.senderId, type: replyTo.type, text: replyTo.text } : null,
    ...over,
  };
}

export function sendText(chatId: string, text: string, replyTo?: Message | null, mentionIds: string[] = []) {
  const clientId = crypto.randomUUID();
  useChatStore.getState().addMessage(optimistic(chatId, { clientId, type: 'TEXT', text, mentionIds }, replyTo), { incrementUnread: false });
  const run = () => emitSend({ chatId, clientId, type: 'TEXT', text, replyToId: replyTo?.id, ...(mentionIds.length ? { mentionIds } : {}) });
  jobs.set(clientId, run);
  run();
}

/** GIF (text = JSON of the Giphy link), LOCATION ({lat,lng}), CONTACT ({name,phone}) and POLL messages. */
export function sendSpecial(
  chatId: string,
  type: 'GIF' | 'LOCATION' | 'CONTACT' | 'POLL',
  data: { text?: string; poll?: { question: string; options: string[]; multiple: boolean } },
  replyTo?: Message | null,
) {
  const clientId = crypto.randomUUID();
  const text = type === 'POLL' ? data.poll!.question : data.text;
  useChatStore.getState().addMessage(optimistic(chatId, { clientId, type, text }, replyTo), { incrementUnread: false });
  const run = () =>
    emitSend({ chatId, clientId, type, ...(type === 'POLL' ? { poll: data.poll } : { text: data.text }), replyToId: replyTo?.id });
  jobs.set(clientId, run);
  run();
}

/** Vote in a poll. An empty list takes my vote back. Returns an error message or null. */
export async function votePoll(messageId: string, optionIds: string[]): Promise<string | null> {
  try {
    const r = await api<{ message: Message }>(`/chats/messages/${messageId}/vote`, { method: 'POST', body: JSON.stringify({ optionIds }) });
    useChatStore.getState().updateMessage(r.message);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Could not vote';
  }
}

export async function pinMessage(chatId: string, messageId: string | null): Promise<string | null> {
  try {
    if (messageId) await api(`/chats/${chatId}/pin`, { method: 'POST', body: JSON.stringify({ messageId }) });
    else await api(`/chats/${chatId}/pin`, { method: 'DELETE' });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Could not pin';
  }
}

export async function setDisappearing(chatId: string, seconds: number | null): Promise<string | null> {
  try {
    await api(`/chats/${chatId}/disappearing`, { method: 'PATCH', body: JSON.stringify({ seconds }) });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Could not change this';
  }
}

export type MediaMeta = {
  fileName: string;
  voice?: boolean;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
};

export function sendMedia(chatId: string, file: Blob, meta: MediaMeta, replyTo?: Message | null) {
  const clientId = crypto.randomUUID();
  const mime = file.type || 'application/octet-stream';
  const localMedia: MediaInfo = {
    id: clientId,
    url: URL.createObjectURL(file), // preview while uploading
    thumbnailUrl: null,
    mimeType: mime,
    size: file.size,
    fileName: meta.fileName,
    width: meta.width ?? null,
    height: meta.height ?? null,
    durationMs: meta.durationMs ?? null,
    waveform: meta.waveform ?? [],
  };
  const type: Message['type'] = meta.voice
    ? 'VOICE'
    : mime.startsWith('image/')
      ? 'IMAGE'
      : mime.startsWith('video/')
        ? 'VIDEO'
        : mime.startsWith('audio/')
          ? 'AUDIO'
          : 'DOCUMENT';

  useChatStore.getState().addMessage(optimistic(chatId, { clientId, type, media: localMedia }, replyTo), { incrementUnread: false });

  let mediaId: string | null = null; // upload only once, even if the send is retried
  const run = async () => {
    useChatStore.getState().patchPending(chatId, clientId, { pending: true, failed: false });
    try {
      if (!mediaId) {
        const form = new FormData();
        form.append('file', file, meta.fileName);
        if (meta.width) form.append('width', String(meta.width));
        if (meta.height) form.append('height', String(meta.height));
        if (meta.durationMs) form.append('durationMs', String(meta.durationMs));
        if (meta.waveform) form.append('waveform', JSON.stringify(meta.waveform));
        const res = await api<{ media: { id: string } }>('/media', { method: 'POST', body: form });
        mediaId = res.media.id;
      }
      emitSend({ chatId, clientId, type: meta.voice ? 'VOICE' : 'DOCUMENT', mediaId, replyToId: replyTo?.id });
    } catch {
      useChatStore.getState().patchPending(chatId, clientId, { pending: false, failed: true });
    }
  };
  jobs.set(clientId, () => void run());
  void run();
}

export function retrySend(clientId: string) {
  const store = useChatStore.getState();
  const msg = Object.values(store.messages).flat().find((m) => m.clientId === clientId);
  if (msg) store.patchPending(msg.chatId, clientId, { pending: true, failed: false });
  jobs.get(clientId)?.();
}

export const deleteMessage = (messageId: string) => getSocket().emit('message:delete', { messageId });
export const editMessage = (messageId: string, text: string) => getSocket().emit('message:edit', { messageId, text });
export const reactToMessage = (messageId: string, emoji: string) => getSocket().emit('message:react', { messageId, emoji });
export const sendTyping = (chatId: string, isTyping: boolean) => getSocket().emit('typing', { chatId, isTyping });
export const markChatRead = (chatId: string) => {
  useChatStore.getState().clearUnread(chatId);
  getSocket().emit('chat:read', { chatId });
};

export function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!file.type.startsWith('image/')) return resolve(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

export type ChatSettingsPatch = { pinned?: boolean; mutedUntil?: string | null; archived?: boolean };

/** pin / mute / archive, then refresh the main chat list */
export async function setChatSettings(chatId: string, patch: ChatSettingsPatch) {
  await api(`/chats/${chatId}/settings`, { method: 'PATCH', body: JSON.stringify(patch) });
  const { chats } = await api<{ chats: Chat[] }>('/chats');
  useChatStore.getState().setChats(chats);
}

export const MUTE_FOREVER = '2100-01-01T00:00:00.000Z';
export const muteFor = (ms: number) => new Date(Date.now() + ms).toISOString();
export const isMuted = (c: { mutedUntil: string | null }) => !!c.mutedUntil && new Date(c.mutedUntil) > new Date();
