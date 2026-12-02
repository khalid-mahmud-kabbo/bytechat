import { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/ApiError';
import { lite, messageInclude, serializeMessage, userSelect } from '../../lib/serializers';
import { invalidateMembers } from '../../socket/emit';

/** Messages that have not disappeared yet. */
export const notExpired = () => ({ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] });

export async function assertMember(chatId: string, userId: string) {
  const m = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId } } });
  if (!m || m.leftAt) throw new ApiError(403, 'You are not a member of this chat');
  return m;
}

async function assertAdmin(chatId: string, userId: string) {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat || chat.type === 'DIRECT') throw new ApiError(400, 'This is not a group, channel or community');
  const m = await assertMember(chatId, userId);
  if (m.role === 'MEMBER') throw new ApiError(403, 'Only admins can do this');
  return m;
}

/** Chat list (or one chat) shaped for the UI: title, peer, members, unread, last message. */
export async function listChats(userId: string, onlyChatId?: string, archived = false) {
  const memberships = await prisma.chatMember.findMany({
    where: {
      userId,
      leftAt: null,
      ...(onlyChatId ? { chatId: onlyChatId } : { archivedAt: archived ? { not: null } : null }),
    },
    include: {
      chat: {
        include: {
          // channels / communities can have thousands of followers: send only the admins and me
          members: {
            where: {
              leftAt: null,
              OR: [{ chat: { type: { in: ['DIRECT', 'GROUP'] } } }, { role: { in: ['OWNER', 'ADMIN'] } }, { userId }],
            },
            include: { user: { select: userSelect } },
          },
          _count: { select: { members: { where: { leftAt: null } } } },
          lastMessage: { include: messageInclude },
        },
      },
    },
  });

  // an empty direct chat created by somebody else must stay hidden until they write
  const visible = memberships.filter(
    (m) => !(m.chat.type === 'DIRECT' && !m.chat.lastMessageId && m.chat.createdById !== userId),
  );

  // pinned messages for all chats in one query
  const pinIds = visible.map((m) => m.chat.pinnedMessageId).filter((x): x is string => !!x);
  const pinned = pinIds.length
    ? await prisma.message.findMany({ where: { id: { in: pinIds }, deletedAt: null }, include: messageInclude })
    : [];
  const pinnedById = new Map(pinned.map((p) => [p.id, serializeMessage(p)]));

  // unread = incoming messages newer than my lastReadAt. One grouped query for every chat
  // (it used to be one COUNT per chat, each waiting for a database connection).
  const unreadByChat = new Map<string, number>();
  if (visible.length > 0) {
    const rows = await prisma.$queryRaw<{ chatId: string; unread: number }[]>(Prisma.sql`
      SELECT cm."chatId" AS "chatId", COUNT(m."id")::int AS "unread"
      FROM "ChatMember" cm
      JOIN "Message" m
        ON m."chatId" = cm."chatId"
       AND m."senderId" <> cm."userId"
       AND m."createdAt" > cm."lastReadAt"
       AND m."deletedAt" IS NULL
      WHERE cm."userId" = ${userId}
        AND cm."leftAt" IS NULL
        AND cm."chatId" IN (${Prisma.join(visible.map((m) => m.chatId))})
      GROUP BY cm."chatId"`);
    for (const r of rows) unreadByChat.set(r.chatId, r.unread);
  }

  const items = visible.map((m) => {
    const chat = m.chat;
    const direct = chat.type === 'DIRECT';
    const peer = direct ? (chat.members.find((x) => x.userId !== userId)?.user ?? null) : null;
    return {
      id: chat.id,
      type: chat.type,
      title: direct ? (peer?.name ?? peer?.email ?? peer?.phone ?? 'Unknown') : (chat.name ?? 'Group'),
      memberCount: chat._count.members,
      disappearAfterSec: chat.disappearAfterSec,
      isPublic: chat.isPublic,
      communityId: chat.communityId,
      pinnedMessage: chat.pinnedMessageId ? (pinnedById.get(chat.pinnedMessageId) ?? null) : null,
      avatarUrl: direct ? (peer?.avatarUrl ?? null) : chat.avatarUrl,
      description: chat.description,
      peer: peer ? lite(peer) : null,
      members: chat.members.map((x) => ({ ...lite(x.user), role: x.role })),
      myRole: m.role,
      pinnedAt: m.pinnedAt,
      mutedUntil: m.mutedUntil,
      archivedAt: m.archivedAt,
      unread: unreadByChat.get(chat.id) ?? 0,
      lastMessage: chat.lastMessage ? serializeMessage(chat.lastMessage) : null,
      lastMessageAt: chat.lastMessageAt ?? chat.createdAt,
      createdAt: chat.createdAt,
    };
  });

  items.sort((a, b) => {
    if (!!a.pinnedAt !== !!b.pinnedAt) return a.pinnedAt ? -1 : 1;
    return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
  });
  return items;
}

export async function getChat(chatId: string, userId: string) {
  const [chat] = await listChats(userId, chatId);
  if (!chat) throw new ApiError(404, 'Chat not found');
  return chat;
}

export async function getOrCreateDirect(userId: string, otherId: string) {
  if (userId === otherId) throw new ApiError(400, 'You cannot chat with yourself');
  const other = await prisma.user.findUnique({ where: { id: otherId }, select: { id: true, isBanned: true } });
  if (!other || other.isBanned) throw new ApiError(404, 'User not found');

  const blocked = await prisma.block.findFirst({
    where: { OR: [{ blockerId: userId, blockedId: otherId }, { blockerId: otherId, blockedId: userId }] },
  });
  if (blocked) throw new ApiError(403, 'You cannot message this user');

  // one chat per pair, guaranteed by the unique directKey
  const directKey = [userId, otherId].sort().join(':');
  const chat = await prisma.chat.upsert({
    where: { directKey },
    update: {},
    create: {
      type: 'DIRECT',
      directKey,
      createdById: userId,
      members: { create: [{ userId }, { userId: otherId }] },
    },
    select: { id: true },
  });
  return getChat(chat.id, userId);
}

export async function createGroup(userId: string, name: string, memberIds: string[]) {
  const ids = Array.from(new Set(memberIds.filter((id) => id !== userId)));
  if (ids.length < 1) throw new ApiError(400, 'Add at least one member');
  const users = await prisma.user.findMany({ where: { id: { in: ids }, isBanned: false }, select: { id: true } });
  if (users.length !== ids.length) throw new ApiError(400, 'Some users were not found');

  const chat = await prisma.chat.create({
    data: {
      type: 'GROUP',
      name,
      createdById: userId,
      members: { create: [{ userId, role: 'OWNER' }, ...ids.map((id) => ({ userId: id }))] },
    },
    select: { id: true },
  });
  return getChat(chat.id, userId);
}

export async function updateGroup(
  userId: string,
  chatId: string,
  data: { name?: string; description?: string | null; avatarUrl?: string | null },
) {
  await assertAdmin(chatId, userId);
  await prisma.chat.update({ where: { id: chatId }, data });
  return getChat(chatId, userId);
}

export async function addMembers(userId: string, chatId: string, userIds: string[]) {
  await assertAdmin(chatId, userId);
  const users = await prisma.user.findMany({ where: { id: { in: userIds }, isBanned: false }, select: { id: true } });
  for (const u of users) {
    const existing = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId: u.id } } });
    if (existing && !existing.leftAt) continue; // already in: keep their role
    await prisma.chatMember.upsert({
      where: { chatId_userId: { chatId, userId: u.id } },
      update: { leftAt: null, joinedAt: new Date(), lastReadAt: new Date(), role: 'MEMBER' },
      create: { chatId, userId: u.id },
    });
  }
  invalidateMembers(chatId);
  return getChat(chatId, userId);
}

export async function removeMember(actorId: string, chatId: string, targetId: string) {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat || chat.type === 'DIRECT') throw new ApiError(400, 'This is not a group, channel or community');
  const actor = await assertMember(chatId, actorId);
  const target = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId: targetId } } });
  if (!target || target.leftAt) throw new ApiError(404, 'Member not found');

  if (chat.type !== 'GROUP' && target.role === 'OWNER') {
    throw new ApiError(400, 'The owner cannot leave. Delete it instead.');
  }

  if (actorId !== targetId) {
    // removing somebody else
    if (actor.role === 'MEMBER') throw new ApiError(403, 'Only group admins can remove members');
    if (target.role === 'OWNER') throw new ApiError(403, 'The owner cannot be removed');
    if (actor.role === 'ADMIN' && target.role === 'ADMIN') throw new ApiError(403, 'Only the owner can remove an admin');
  }

  await prisma.chatMember.update({
    where: { chatId_userId: { chatId, userId: targetId } },
    data: { leftAt: new Date() },
  });

  if (target.role === 'OWNER') {
    // the owner left: promote an admin, otherwise the longest-standing member
    const rest = await prisma.chatMember.findMany({ where: { chatId, leftAt: null }, orderBy: { joinedAt: 'asc' } });
    const next = rest.find((m) => m.role === 'ADMIN') ?? rest[0];
    if (next) await prisma.chatMember.update({ where: { id: next.id }, data: { role: 'OWNER' } });
  }
  invalidateMembers(chatId);
}

export async function updateMySettings(
  userId: string,
  chatId: string,
  data: { pinned?: boolean; mutedUntil?: Date | null; archived?: boolean },
) {
  await assertMember(chatId, userId);
  await prisma.chatMember.update({
    where: { chatId_userId: { chatId, userId } },
    data: {
      ...(data.pinned !== undefined ? { pinnedAt: data.pinned ? new Date() : null } : {}),
      ...(data.mutedUntil !== undefined ? { mutedUntil: data.mutedUntil } : {}),
      ...(data.archived !== undefined ? { archivedAt: data.archived ? new Date() : null } : {}),
    },
  });
  return getChat(chatId, userId);
}

export async function getMessages(chatId: string, userId: string, before: string | undefined, limit: number) {
  await assertMember(chatId, userId);
  let beforeDate: Date | undefined;
  if (before) {
    beforeDate = new Date(before);
    if (Number.isNaN(beforeDate.getTime())) throw new ApiError(400, 'Invalid cursor');
  }
  const rows = await prisma.message.findMany({
    where: { chatId, ...notExpired(), ...(beforeDate ? { createdAt: { lt: beforeDate } } : {}) },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: messageInclude,
  });
  return { messages: rows.reverse().map(serializeMessage), hasMore: rows.length === limit };
}

/** "Media, Links & Docs" panel */
export async function getSharedMedia(chatId: string, userId: string, kind: 'media' | 'docs') {
  await assertMember(chatId, userId);
  const rows = await prisma.message.findMany({
    where: {
      chatId,
      deletedAt: null,
      ...notExpired(),
      type: kind === 'media' ? { in: ['IMAGE', 'VIDEO'] } : 'DOCUMENT',
    },
    orderBy: { createdAt: 'desc' },
    take: 60,
    include: messageInclude,
  });
  return rows.map(serializeMessage);
}

/** Search the text messages of ONE chat I belong to. */
export async function searchInChat(chatId: string, userId: string, q: string) {
  await assertMember(chatId, userId);
  return prisma.message.findMany({
    where: { chatId, deletedAt: null, ...notExpired(), type: 'TEXT', text: { contains: q, mode: 'insensitive' } },
    orderBy: { createdAt: 'desc' },
    take: 40,
    select: { id: true, senderId: true, text: true, createdAt: true },
  });
}

/** Search the text messages of EVERY chat I belong to. */
export async function searchAllMessages(userId: string, q: string) {
  const rows = await prisma.message.findMany({
    where: {
      deletedAt: null,
      ...notExpired(),
      type: 'TEXT',
      text: { contains: q, mode: 'insensitive' },
      chat: { members: { some: { userId, leftAt: null } } },
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
    select: {
      id: true,
      chatId: true,
      senderId: true,
      text: true,
      createdAt: true,
      chat: {
        select: {
          type: true,
          name: true,
          members: { where: { leftAt: null }, select: { userId: true, user: { select: { name: true, email: true, phone: true } } } },
        },
      },
    },
  });
  return rows.map((r) => {
    const peer = r.chat.members.find((m) => m.userId !== userId)?.user;
    return {
      id: r.id,
      chatId: r.chatId,
      senderId: r.senderId,
      text: r.text,
      createdAt: r.createdAt,
      chatTitle: r.chat.type === 'DIRECT' ? (peer?.name ?? peer?.email ?? peer?.phone ?? 'Chat') : (r.chat.name ?? 'Group'),
    };
  });
}

/** Admins: search the people in a group / channel / community (channel followers are not in the chat list). */
export async function listMembers(actorId: string, chatId: string, q: string) {
  await assertAdmin(chatId, actorId);
  const term = q.trim();
  const rows = await prisma.chatMember.findMany({
    where: {
      chatId,
      leftAt: null,
      userId: { not: actorId },
      ...(term
        ? {
            user: {
              OR: [
                { name: { contains: term, mode: 'insensitive' } },
                { email: { contains: term, mode: 'insensitive' } },
                { phone: { contains: term } },
              ],
            },
          }
        : {}),
    },
    include: { user: { select: userSelect } },
    orderBy: { joinedAt: 'desc' },
    take: 40,
  });
  return rows.map((r) => ({ role: r.role, user: lite(r.user) }));
}

/** The owner promotes a member to admin, or makes an admin a normal member again. */
export async function setMemberRole(actorId: string, chatId: string, targetId: string, role: 'ADMIN' | 'MEMBER') {
  const actor = await assertMember(chatId, actorId);
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat || chat.type === 'DIRECT') throw new ApiError(400, 'This is not a group, channel or community');
  if (actor.role !== 'OWNER') throw new ApiError(403, 'Only the owner can change admins');
  const target = await prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId: targetId } } });
  if (!target || target.leftAt) throw new ApiError(404, 'That person is not in this chat');
  if (target.role === 'OWNER') throw new ApiError(400, 'The owner cannot be changed');
  await prisma.chatMember.update({ where: { chatId_userId: { chatId, userId: targetId } }, data: { role } });
  invalidateMembers(chatId);
}

// ------------------------------------------------------------ pinned message

/** Pin a message at the top of the chat. Private chats and groups: any member. Channels / communities: admins. */
export async function pinMessage(userId: string, chatId: string, messageId: string) {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat) throw new ApiError(404, 'Chat not found');
  const m = await assertMember(chatId, userId);
  if ((chat.type === 'CHANNEL' || chat.type === 'COMMUNITY') && m.role === 'MEMBER') {
    throw new ApiError(403, 'Only admins can pin here');
  }
  const msg = await prisma.message.findFirst({ where: { id: messageId, chatId, deletedAt: null }, select: { id: true } });
  if (!msg) throw new ApiError(404, 'Message not found');
  await prisma.chat.update({ where: { id: chatId }, data: { pinnedMessageId: messageId } });
}

export async function unpinMessage(userId: string, chatId: string) {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat) throw new ApiError(404, 'Chat not found');
  const m = await assertMember(chatId, userId);
  if ((chat.type === 'CHANNEL' || chat.type === 'COMMUNITY') && m.role === 'MEMBER') {
    throw new ApiError(403, 'Only admins can unpin here');
  }
  await prisma.chat.update({ where: { id: chatId }, data: { pinnedMessageId: null } });
}

// ------------------------------------------------------------- message info

/** For my own message: who it was delivered to / read by (groups and private chats). */
export async function messageInfo(userId: string, messageId: string) {
  const msg = await prisma.message.findUnique({
    where: { id: messageId },
    select: { senderId: true, chatId: true, createdAt: true, chat: { select: { type: true } } },
  });
  if (!msg) throw new ApiError(404, 'Message not found');
  if (msg.senderId !== userId) throw new ApiError(403, 'You can only see info of your own messages');
  if (msg.chat.type === 'CHANNEL' || msg.chat.type === 'COMMUNITY') {
    throw new ApiError(400, 'Message info is not kept for channels');
  }
  const receipts = await prisma.messageReceipt.findMany({
    where: { messageId },
    include: { user: { select: userSelect } },
  });
  const readBy = receipts.filter((r) => r.readAt).sort((a, b) => a.readAt!.getTime() - b.readAt!.getTime());
  const deliveredOnly = receipts.filter((r) => !r.readAt && r.deliveredAt);
  const waiting = receipts.filter((r) => !r.readAt && !r.deliveredAt);
  return {
    sentAt: msg.createdAt,
    readBy: readBy.map((r) => ({ user: lite(r.user), at: r.readAt })),
    deliveredTo: deliveredOnly.map((r) => ({ user: lite(r.user), at: r.deliveredAt })),
    waiting: waiting.map((r) => lite(r.user)),
  };
}

// ------------------------------------------------------ disappearing messages

const DISAPPEAR_CHOICES = [86400, 604800, 7776000]; // 24 hours, 7 days, 90 days

/** Turn disappearing messages on / off. Private chats: either person. Groups, channels, communities: admins. */
export async function setDisappearing(userId: string, chatId: string, seconds: number | null) {
  if (seconds !== null && !DISAPPEAR_CHOICES.includes(seconds)) throw new ApiError(400, 'Choose 24 hours, 7 days or 90 days');
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat) throw new ApiError(404, 'Chat not found');
  const m = await assertMember(chatId, userId);
  if (chat.type !== 'DIRECT' && m.role === 'MEMBER') throw new ApiError(403, 'Only admins can change this');
  await prisma.chat.update({ where: { id: chatId }, data: { disappearAfterSec: seconds } });
}
