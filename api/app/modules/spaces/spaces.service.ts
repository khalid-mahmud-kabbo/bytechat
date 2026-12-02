import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/ApiError';
import { invalidateMembers } from '../../socket/emit';
import { assertMember, getChat } from '../chats/chats.service';

const activeMembers = { where: { leftAt: null } } as const;

// ============================================================ Channels

export async function createChannel(
  userId: string,
  data: { name: string; description?: string | null; avatarUrl?: string | null; isPublic: boolean },
) {
  const chat = await prisma.chat.create({
    data: {
      type: 'CHANNEL',
      name: data.name,
      description: data.description ?? null,
      avatarUrl: data.avatarUrl ?? null,
      isPublic: data.isPublic,
      createdById: userId,
      members: { create: [{ userId, role: 'OWNER' }] },
    },
    select: { id: true },
  });
  return getChat(chat.id, userId);
}

const discoverShape = (c: {
  id: string;
  name: string | null;
  description: string | null;
  avatarUrl: string | null;
  _count: { members: number; groups?: number };
  members: { id: string }[];
}) => ({
  id: c.id,
  name: c.name ?? '',
  description: c.description,
  avatarUrl: c.avatarUrl,
  memberCount: c._count.members,
  groupCount: c._count.groups ?? 0,
  joined: c.members.length > 0,
});

/** Public channels / communities anyone can find. `joined` tells the app whether I am already in. */
export async function discover(userId: string, kind: 'CHANNEL' | 'COMMUNITY', q: string) {
  const rows = await prisma.chat.findMany({
    where: {
      type: kind,
      isPublic: true,
      ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] } : {}),
    },
    include: {
      _count: { select: { members: activeMembers, groups: true } },
      members: { where: { userId, leftAt: null }, select: { id: true } },
    },
    orderBy: [{ members: { _count: 'desc' } }, { createdAt: 'desc' }],
    take: 40,
  });
  return rows.map(discoverShape);
}

/** Follow a channel / join a public community. */
export async function joinPublic(userId: string, chatId: string, kind: 'CHANNEL' | 'COMMUNITY') {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true, isPublic: true } });
  if (!chat || chat.type !== kind) throw new ApiError(404, kind === 'CHANNEL' ? 'Channel not found' : 'Community not found');
  if (!chat.isPublic) throw new ApiError(403, 'This is private. Ask an admin to add you.');
  await prisma.chatMember.upsert({
    where: { chatId_userId: { chatId, userId } },
    update: { leftAt: null, joinedAt: new Date(), lastReadAt: new Date() },
    create: { chatId, userId, lastReadAt: new Date() },
  });
  invalidateMembers(chatId);
  return getChat(chatId, userId);
}

export async function deleteSpace(userId: string, chatId: string, kind: 'CHANNEL' | 'COMMUNITY') {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat || chat.type !== kind) throw new ApiError(404, 'Not found');
  const m = await assertMember(chatId, userId);
  if (m.role !== 'OWNER') throw new ApiError(403, 'Only the owner can delete this');
  // groups of a deleted community stay as normal groups
  await prisma.chat.updateMany({ where: { communityId: chatId }, data: { communityId: null } });
  await prisma.chat.delete({ where: { id: chatId } });
  invalidateMembers(chatId);
}

// ============================================================ Communities

async function communityOrThrow(communityId: string) {
  const c = await prisma.chat.findUnique({ where: { id: communityId }, select: { id: true, type: true } });
  if (!c || c.type !== 'COMMUNITY') throw new ApiError(404, 'Community not found');
  return c;
}

async function assertCommunityAdmin(communityId: string, userId: string) {
  await communityOrThrow(communityId);
  const m = await assertMember(communityId, userId);
  if (m.role === 'MEMBER') throw new ApiError(403, 'Only community admins can do this');
}

export async function createCommunity(
  userId: string,
  data: { name: string; description?: string | null; avatarUrl?: string | null; isPublic: boolean },
) {
  const chat = await prisma.chat.create({
    data: {
      type: 'COMMUNITY',
      name: data.name,
      description: data.description ?? null,
      avatarUrl: data.avatarUrl ?? null,
      isPublic: data.isPublic,
      createdById: userId,
      members: { create: [{ userId, role: 'OWNER' }] },
    },
    select: { id: true },
  });
  return communityShape(chat.id, userId);
}

/** One community with its groups, and which of them I have joined. */
export async function communityShape(communityId: string, userId: string) {
  const c = await prisma.chat.findUnique({
    where: { id: communityId },
    include: {
      _count: { select: { members: activeMembers } },
      members: { where: { userId, leftAt: null }, select: { role: true, lastReadAt: true } },
      groups: {
        where: { type: 'GROUP' },
        orderBy: { createdAt: 'asc' },
        include: {
          _count: { select: { members: activeMembers } },
          members: { where: { userId, leftAt: null }, select: { id: true } },
        },
      },
    },
  });
  if (!c || c.type !== 'COMMUNITY') throw new ApiError(404, 'Community not found');
  const me = c.members[0];
  if (!me) throw new ApiError(403, 'You are not a member of this community');

  const unread = await prisma.message.count({
    where: { chatId: c.id, senderId: { not: userId }, createdAt: { gt: me.lastReadAt }, deletedAt: null },
  });
  return {
    id: c.id,
    name: c.name ?? 'Community',
    description: c.description,
    avatarUrl: c.avatarUrl,
    isPublic: c.isPublic,
    memberCount: c._count.members,
    myRole: me.role,
    announcementUnread: unread,
    lastMessageAt: c.lastMessageAt ?? c.createdAt,
    groups: c.groups.map((g) => ({
      id: g.id,
      name: g.name ?? 'Group',
      avatarUrl: g.avatarUrl,
      memberCount: g._count.members,
      joined: g.members.length > 0,
    })),
  };
}

export async function listMyCommunities(userId: string) {
  const rows = await prisma.chatMember.findMany({
    where: { userId, leftAt: null, chat: { type: 'COMMUNITY' } },
    select: { chatId: true },
  });
  const list = await Promise.all(rows.map((r) => communityShape(r.chatId, userId)));
  return list.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
}

/** Admin: make a brand-new group inside the community (the admin becomes its owner). */
export async function createCommunityGroup(userId: string, communityId: string, name: string) {
  await assertCommunityAdmin(communityId, userId);
  await prisma.chat.create({
    data: {
      type: 'GROUP',
      name,
      createdById: userId,
      communityId,
      members: { create: [{ userId, role: 'OWNER' }] },
    },
  });
  return communityShape(communityId, userId);
}

/** Admin: move one of my existing groups into the community. */
export async function linkGroup(userId: string, communityId: string, groupId: string) {
  await assertCommunityAdmin(communityId, userId);
  const group = await prisma.chat.findUnique({ where: { id: groupId }, select: { type: true } });
  if (!group || group.type !== 'GROUP') throw new ApiError(400, 'Only groups can be added to a community');
  const gm = await assertMember(groupId, userId);
  if (gm.role === 'MEMBER') throw new ApiError(403, 'You must be an admin of that group');
  await prisma.chat.update({ where: { id: groupId }, data: { communityId } });
  return communityShape(communityId, userId);
}

export async function unlinkGroup(userId: string, communityId: string, groupId: string) {
  await assertCommunityAdmin(communityId, userId);
  await prisma.chat.updateMany({ where: { id: groupId, communityId }, data: { communityId: null } });
  return communityShape(communityId, userId);
}

/** A community member joins one of its groups. */
export async function joinCommunityGroup(userId: string, communityId: string, groupId: string) {
  await communityOrThrow(communityId);
  await assertMember(communityId, userId);
  const group = await prisma.chat.findFirst({ where: { id: groupId, communityId, type: 'GROUP' }, select: { id: true } });
  if (!group) throw new ApiError(404, 'Group not found in this community');
  await prisma.chatMember.upsert({
    where: { chatId_userId: { chatId: groupId, userId } },
    update: { leftAt: null, joinedAt: new Date(), lastReadAt: new Date() },
    create: { chatId: groupId, userId, lastReadAt: new Date() },
  });
  invalidateMembers(groupId);
  return communityShape(communityId, userId);
}
