import { prisma } from '../../lib/prisma';
import { invalidateMembers } from '../../socket/emit';

/**
 * Delete my account. Required by app stores.
 * - Login details, picture, about, sessions, push tokens, statuses and stars are wiped.
 * - Old messages stay for the people I talked to, but show "Deleted account".
 * - Groups I own go to another member; channels / communities go to another admin, or are removed
 *   when nobody else is left. Private (1-to-1) chats stay with the other person.
 */
export async function deleteAccount(userId: string) {
  const memberships = await prisma.chatMember.findMany({
    where: { userId, leftAt: null },
    include: { chat: { select: { id: true, type: true } } },
  });

  const touched: string[] = [];
  for (const m of memberships) {
    const { id: chatId, type } = m.chat;
    if (type === 'DIRECT') continue;
    touched.push(chatId);

    if (m.role === 'OWNER') {
      const others = { chatId, leftAt: null, userId: { not: userId } } as const;
      const admin = await prisma.chatMember.findFirst({ where: { ...others, role: 'ADMIN' }, orderBy: { joinedAt: 'asc' } });
      const next = admin ?? (type === 'GROUP' ? await prisma.chatMember.findFirst({ where: others, orderBy: { joinedAt: 'asc' } }) : null);
      if (next) {
        await prisma.chatMember.update({ where: { chatId_userId: { chatId, userId: next.userId } }, data: { role: 'OWNER' } });
      } else {
        // nobody can take over: remove it (a community's groups stay as normal groups)
        await prisma.chat.updateMany({ where: { communityId: chatId }, data: { communityId: null } });
        await prisma.chat.delete({ where: { id: chatId } });
        continue;
      }
    }
    await prisma.chatMember.update({ where: { chatId_userId: { chatId, userId } }, data: { leftAt: new Date() } });
  }

  await prisma.$transaction([
    prisma.refreshToken.deleteMany({ where: { userId } }),
    prisma.deviceToken.deleteMany({ where: { userId } }),
    prisma.pushSubscription.deleteMany({ where: { userId } }),
    prisma.story.deleteMany({ where: { userId } }),
    prisma.starredMessage.deleteMany({ where: { userId } }),
    prisma.block.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } }),
    prisma.user.update({
      where: { id: userId },
      data: {
        phone: null, // frees the number / email so they can sign up again later
        email: null,
        name: 'Deleted account',
        about: '',
        avatarUrl: null,
        isOnline: false,
        lastSeenAt: null,
        deletedAt: new Date(),
        isBanned: true, // old sessions can never come back
      },
    }),
  ]);

  for (const id of touched) invalidateMembers(id);
}
