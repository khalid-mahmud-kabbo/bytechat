import { messageInclude, serializeMessage } from '../../lib/serializers';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/ApiError';
import { assertMember } from './chats.service';

/** Star a message (a private bookmark: nobody else sees it). */
export async function starMessage(userId: string, messageId: string) {
  const msg = await prisma.message.findUnique({ where: { id: messageId }, select: { chatId: true, deletedAt: true } });
  if (!msg || msg.deletedAt) throw new ApiError(404, 'Message not found');
  await assertMember(msg.chatId, userId);
  await prisma.starredMessage.upsert({
    where: { userId_messageId: { userId, messageId } },
    update: {},
    create: { userId, messageId },
  });
}

export async function unstarMessage(userId: string, messageId: string) {
  await prisma.starredMessage.deleteMany({ where: { userId, messageId } });
}

export async function starredIds(userId: string) {
  const rows = await prisma.starredMessage.findMany({ where: { userId }, select: { messageId: true } });
  return rows.map((r) => r.messageId);
}

/** My starred messages, newest star first. Only from chats I am still in. */
export async function listStarred(userId: string) {
  const rows = await prisma.starredMessage.findMany({
    where: {
      userId,
      message: { deletedAt: null, chat: { members: { some: { userId, leftAt: null } } } },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { message: { include: messageInclude } },
  });
  return rows.map((r) => serializeMessage(r.message));
}
