import { create } from 'zustand';
import { api } from './api';

/** The messages I starred (a private bookmark). */
type StarredState = {
  ids: Set<string>;
  loaded: boolean;
  load: () => Promise<void>;
  toggle: (messageId: string) => Promise<string | null>;
};

export const useStarred = create<StarredState>()((set, get) => ({
  ids: new Set(),
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    try {
      const r = await api<{ ids: string[] }>('/chats/starred/ids');
      set({ ids: new Set(r.ids), loaded: true });
    } catch {
      /* try again next time */
    }
  },
  toggle: async (messageId) => {
    const was = get().ids.has(messageId);
    const next = new Set(get().ids);
    if (was) next.delete(messageId);
    else next.add(messageId);
    set({ ids: next });
    try {
      await api(`/chats/starred/${messageId}`, { method: was ? 'DELETE' : 'POST' });
      return null;
    } catch (e) {
      const back = new Set(get().ids);
      if (was) back.add(messageId);
      else back.delete(messageId);
      set({ ids: back });
      return e instanceof Error ? e.message : 'Could not change the star';
    }
  },
}));
