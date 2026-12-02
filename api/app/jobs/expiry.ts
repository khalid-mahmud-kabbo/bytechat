import { prisma } from '../lib/prisma';
import { emitToChat } from '../socket/emit';

/** Disappearing messages: every 30 seconds, remove the messages whose time is up. */
async function removeExpired() {
  const rows = await prisma.message.findMany({
    where: { expiresAt: { lte: new Date() } },
    select: { id: true, chatId: true },
    take: 1000,
  });
  if (rows.length === 0) return;

  const byChat = new Map<string, string[]>();
  for (const r of rows) byChat.set(r.chatId, [...(byChat.get(r.chatId) ?? []), r.id]);

  for (const [chatId, ids] of byChat) {
    await prisma.message.deleteMany({ where: { id: { in: ids } } });
    // the chat list shows the newest message that is left
    const last = await prisma.message.findFirst({
      where: { chatId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true },
    });
    await prisma.chat.update({
      where: { id: chatId },
      data: { lastMessageId: last?.id ?? null, lastMessageAt: last?.createdAt ?? null },
    });
    await prisma.chat.updateMany({ where: { id: chatId, pinnedMessageId: { in: ids } }, data: { pinnedMessageId: null } });
    await emitToChat(chatId, 'message:expired', { chatId, ids });
  }
}

export function startExpiryJob() {
  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    removeExpired()
      .catch((e) => console.error('[expiry]', e.message))
      .finally(() => (running = false));
  }, 30_000).unref();
}
