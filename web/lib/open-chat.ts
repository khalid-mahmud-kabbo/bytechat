import { api } from './api';
import { useChatStore } from './chat-store';
import type { Chat } from './types';

/** Make a chat the open one (loading it first if the list does not have it yet). Returns false if it cannot be opened. */
export async function openChatById(id: string, jumpTo?: string): Promise<boolean> {
  const store = useChatStore.getState();
  if (!store.chats.some((c) => c.id === id)) {
    try {
      store.upsertChat((await api<{ chat: Chat }>(`/chats/${id}`)).chat);
    } catch {
      return false;
    }
  }
  if (jumpTo) useChatStore.getState().setJump({ chatId: id, messageId: jumpTo });
  useChatStore.getState().setActive(id);
  return true;
}
