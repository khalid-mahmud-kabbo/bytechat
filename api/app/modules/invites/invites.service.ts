import crypto from 'crypto';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/ApiError';
import { invalidateMembers } from '../../socket/emit';
import { assertMember, getChat } from '../chats/chats.service';

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(12), (b) => ALPHABET[b % ALPHABET.length]).join('');

export const inviteUrl = (code: string) => `${env.PUBLIC_URL.replace(/\/$/, '')}/join/${code}`;

async function assertCanInvite(chatId: string, userId: string) {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat || chat.type === 'DIRECT') throw new ApiError(400, 'Invite links are for groups, channels and communities');
  const m = await assertMember(chatId, userId);
  if (m.role === 'MEMBER') throw new ApiError(403, 'Only admins can share the invite link');
}

/** The current link of a group / channel / community (made the first time it is asked for). */
export async function getInvite(userId: string, chatId: string, reset = false) {
  await assertCanInvite(chatId, userId);
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { inviteCode: true } });
  let code = chat?.inviteCode ?? null;
  if (!code || reset) {
    code = newCode();
    await prisma.chat.update({ where: { id: chatId }, data: { inviteCode: code } });
  }
  return { code, url: inviteUrl(code) };
}

export async function revokeInvite(userId: string, chatId: string) {
  await assertCanInvite(chatId, userId);
  await prisma.chat.update({ where: { id: chatId }, data: { inviteCode: null } });
}

/** What the link leads to (public info only, also used by the web landing page). */
export async function previewInvite(code: string, userId?: string) {
  const chat = await prisma.chat.findUnique({
    where: { inviteCode: code },
    select: {
      id: true,
      type: true,
      name: true,
      description: true,
      avatarUrl: true,
      _count: { select: { members: { where: { leftAt: null } } } },
      ...(userId ? { members: { where: { userId, leftAt: null }, select: { id: true } } } : {}),
    },
  });
  if (!chat) throw new ApiError(404, 'This invite link is not valid or was reset');
  return {
    id: chat.id,
    type: chat.type,
    name: chat.name ?? '',
    description: chat.description,
    avatarUrl: chat.avatarUrl,
    memberCount: chat._count.members,
    joined: 'members' in chat ? (chat.members as { id: string }[]).length > 0 : false,
  };
}

export async function joinByInvite(userId: string, code: string) {
  const chat = await prisma.chat.findUnique({ where: { inviteCode: code }, select: { id: true } });
  if (!chat) throw new ApiError(404, 'This invite link is not valid or was reset');
  await prisma.chatMember.upsert({
    where: { chatId_userId: { chatId: chat.id, userId } },
    update: { leftAt: null, joinedAt: new Date(), lastReadAt: new Date() },
    create: { chatId: chat.id, userId, lastReadAt: new Date() },
  });
  invalidateMembers(chat.id);
  return getChat(chat.id, userId);
}
