'use client';

import { useParams, useRouter } from 'next/navigation';
import InviteJoin from '@/components/InviteJoin';
import { useChatStore } from '@/lib/chat-store';

/** Opened from a shared invite link: shows the group / channel / community and a Join button. */
export default function JoinPage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();

  return (
    <div className="grid h-full place-items-center overflow-y-auto bg-app p-6">
      <div className="w-full max-w-sm rounded-3xl bg-panel p-6 shadow-sm">
        <h1 className="mb-4 text-center text-lg font-bold">Invite link</h1>
        <InviteJoin
          code={code}
          onJoined={(chat) => {
            useChatStore.getState().upsertChat(chat);
            useChatStore.getState().setActive(chat.id);
            router.replace('/chats');
          }}
        />
      </div>
    </div>
  );
}
