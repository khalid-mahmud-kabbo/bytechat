import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/ApiError';
import { messageInclude, serializeMessage } from '../../lib/serializers';
import { assertMember } from '../chats/chats.service';
import { emitStatuses, emitToChat, emitToUsers, getMemberIds, isOnline } from '../../socket/emit';
import { pushNewMessage } from '../push/push.service';

const sendSchema = z.object({
  chatId: z.string().min(1),
  clientId: z.string().min(8).max(64),
  type: z.enum(['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'VOICE', 'DOCUMENT', 'LOCATION', 'CONTACT', 'POLL', 'GIF']).default('TEXT'),
  text: z.string().max(4000).optional(),
  mediaId: z.string().optional(),
  replyToId: z.string().optional(),
  mentionIds: z.array(z.string()).max(20).optional(), // people tagged with @ (groups)
  poll: z
    .object({
      question: z.string().trim().min(1).max(200),
      options: z.array(z.string().trim().min(1).max(100)).min(2).max(12),
      multiple: z.boolean().default(false),
    })
    .optional(),
});

type SendType = 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'VOICE' | 'DOCUMENT' | 'LOCATION' | 'CONTACT' | 'POLL' | 'GIF';

// a GIF is only a link to Giphy: it must really point there (nobody can use this to show other content)
const gifSchema = z.object({
  url: z.string().url().max(500).refine((u) => /^https:\/\/[a-z0-9.-]*giphy\.com\//i.test(u), 'GIFs must come from Giphy'),
  previewUrl: z.string().url().max(500).refine((u) => /^https:\/\/[a-z0-9.-]*giphy\.com\//i.test(u)).optional(),
  w: z.number().int().min(1).max(5000).optional(),
  h: z.number().int().min(1).max(5000).optional(),
});

const locationSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const contactSchema = z.object({ name: z.string().trim().min(1).max(100), phone: z.string().trim().min(3).max(40) });

export async function sendMessage(userId: string, raw: unknown) {
  const input = sendSchema.parse(raw);
  const member = await assertMember(input.chatId, userId);

  // same clientId again (offline resend / retry) -> return the original, never duplicate
  const existing = await prisma.message.findUnique({
    where: { senderId_clientId: { senderId: userId, clientId: input.clientId } },
    include: messageInclude,
  });
  if (existing) return serializeMessage(existing);

  const chat = await prisma.chat.findUniqueOrThrow({ where: { id: input.chatId }, select: { type: true, disappearAfterSec: true } });
  const broadcast = chat.type === 'CHANNEL' || chat.type === 'COMMUNITY';
  // channel followers and community members can only read the announcements
  if (broadcast && member.role === 'MEMBER') throw new ApiError(403, 'Only admins can post here');
  const memberIds = await getMemberIds(input.chatId);
  const recipients = memberIds.filter((id) => id !== userId);

  if (chat.type === 'DIRECT' && recipients[0]) {
    const other = recipients[0];
    const blocked = await prisma.block.findFirst({
      where: { OR: [{ blockerId: userId, blockedId: other }, { blockerId: other, blockedId: userId }] },
    });
    if (blocked) throw new ApiError(403, 'You cannot message this user');
  }

  let type: SendType = input.type;
  let text = input.text?.trim() || null;
  if (type === 'TEXT') {
    if (!input.text?.trim()) throw new ApiError(400, 'Message is empty');
  } else if (type === 'GIF') {
    try {
      gifSchema.parse(JSON.parse(input.text ?? ''));
    } catch {
      throw new ApiError(400, 'Invalid GIF');
    }
  } else if (type === 'LOCATION' || type === 'CONTACT') {
    // the position / contact card travels as small JSON in `text`
    try {
      (type === 'LOCATION' ? locationSchema : contactSchema).parse(JSON.parse(input.text ?? ''));
    } catch {
      throw new ApiError(400, type === 'LOCATION' ? 'Invalid location' : 'Invalid contact');
    }
  } else if (type === 'POLL') {
    if (!input.poll) throw new ApiError(400, 'poll is required');
    text = input.poll.question; // previews, notifications and search use the question
  } else {
    if (!input.mediaId) throw new ApiError(400, 'mediaId is required');
    const media = await prisma.media.findUnique({
      where: { id: input.mediaId },
      include: { message: { select: { id: true } } },
    });
    if (!media || media.uploaderId !== userId) throw new ApiError(400, 'Invalid media');
    if (media.message) throw new ApiError(400, 'Media already used');
    // the server decides the type from the real mime type
    if (media.mimeType.startsWith('image/')) type = 'IMAGE';
    else if (media.mimeType.startsWith('video/')) type = 'VIDEO';
    else if (media.mimeType.startsWith('audio/')) type = input.type === 'VOICE' ? 'VOICE' : 'AUDIO';
    else type = 'DOCUMENT';
  }

  if (input.replyToId) {
    const target = await prisma.message.findFirst({
      where: { id: input.replyToId, chatId: input.chatId },
      select: { id: true },
    });
    if (!target) throw new ApiError(400, 'Invalid reply target');
  }

  // only people really in this chat can be mentioned
  const mentionIds =
    chat.type === 'DIRECT' ? [] : [...new Set(input.mentionIds ?? [])].filter((id) => id !== userId && memberIds.includes(id));
  const expiresAt = chat.disappearAfterSec ? new Date(Date.now() + chat.disappearAfterSec * 1000) : null;
  const noMedia = type === 'TEXT' || type === 'LOCATION' || type === 'CONTACT' || type === 'POLL' || type === 'GIF';

  const created = await prisma.$transaction(async (tx) => {
    const m = await tx.message.create({
      data: {
        chatId: input.chatId,
        senderId: userId,
        type,
        text,
        mediaId: noMedia ? null : (input.mediaId ?? null),
        replyToId: input.replyToId ?? null,
        clientId: input.clientId,
        mentionIds,
        expiresAt,
        ...(type === 'POLL' && input.poll
          ? {
              poll: {
                create: {
                  question: input.poll.question,
                  multiple: input.poll.multiple,
                  options: { create: input.poll.options.map((t, i) => ({ text: t, position: i })) },
                },
              },
            }
          : {}),
        // no per-person receipts for broadcasts (could be thousands of followers)
        ...(broadcast ? {} : { receipts: { create: recipients.map((id) => ({ userId: id })) } }),
      },
      select: { id: true, createdAt: true },
    });
    await tx.chat.update({ where: { id: input.chatId }, data: { lastMessageId: m.id, lastMessageAt: m.createdAt } });
    return m;
  });

  // recipients that are connected right now get it "delivered" immediately
  const online: string[] = [];
  if (!broadcast) for (const id of recipients) if (await isOnline(id)) online.push(id);
  if (online.length > 0) {
    await prisma.messageReceipt.updateMany({
      where: { messageId: created.id, userId: { in: online } },
      data: { deliveredAt: new Date() },
    });
  }

  // an archived chat comes back to the main list when a new message arrives (unless it is muted)
  await prisma.chatMember.updateMany({
    where: {
      chatId: input.chatId,
      userId: { in: recipients },
      archivedAt: { not: null },
      OR: [{ mutedUntil: null }, { mutedUntil: { lt: new Date() } }],
    },
    data: { archivedAt: null },
  });

  const full = await prisma.message.findUniqueOrThrow({ where: { id: created.id }, include: messageInclude });
  const payload = serializeMessage(full);
  emitToUsers(memberIds, 'message:new', payload); // includes the sender's other devices

  // people with no open connection (browser closed) get a push notification
  void pushNewMessage(
    { id: created.id, chatId: input.chatId, senderId: userId, type, text, mentionIds },
    recipients.filter((id) => !online.includes(id)),
  ).catch((e) => console.error('[push]', e));
  return payload;
}

/** The user opened the chat: everything incoming becomes read. */
export async function markRead(userId: string, chatId: string) {
  await assertMember(chatId, userId);
  const now = new Date();

  // with "read receipts" turned off the sender still sees delivered, but never read
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { hideReadReceipts: true } });
  const hideRead = !!me?.hideReadReceipts;

  const pending = await prisma.messageReceipt.findMany({
    where: hideRead ? { userId, deliveredAt: null, message: { chatId } } : { userId, readAt: null, message: { chatId } },
    select: { messageId: true },
  });
  if (pending.length > 0) {
    const ids = pending.map((p) => p.messageId);
    await prisma.messageReceipt.updateMany({
      where: { userId, messageId: { in: ids }, deliveredAt: null },
      data: { deliveredAt: now },
    });
    if (!hideRead) {
      await prisma.messageReceipt.updateMany({
        where: { userId, messageId: { in: ids } },
        data: { readAt: now },
      });
    }
    await emitStatuses(ids);
  }

  await prisma.chatMember.update({
    where: { chatId_userId: { chatId, userId } },
    data: { lastReadAt: now },
  });
  emitToUsers([userId], 'chat:read', { chatId }); // keeps the user's other devices in sync
}

/** The user just connected: mark everything sent to them while offline as delivered. */
export async function markDeliveredForUser(userId: string) {
  const pending = await prisma.messageReceipt.findMany({
    where: { userId, deliveredAt: null },
    select: { messageId: true },
    take: 500,
  });
  if (pending.length === 0) return;
  const ids = pending.map((p) => p.messageId);
  await prisma.messageReceipt.updateMany({
    where: { userId, messageId: { in: ids } },
    data: { deliveredAt: new Date() },
  });
  await emitStatuses(ids);
}

async function loadOwnMessage(userId: string, messageId: string) {
  const m = await prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, chatId: true, senderId: true, type: true, deletedAt: true },
  });
  if (!m) throw new ApiError(404, 'Message not found');
  if (m.senderId !== userId) throw new ApiError(403, 'You can only change your own messages');
  return m;
}

export async function deleteMessage(userId: string, raw: unknown) {
  const { messageId } = z.object({ messageId: z.string() }).parse(raw);
  const m = await loadOwnMessage(userId, messageId);
  const updated = await prisma.message.update({
    where: { id: m.id },
    data: { deletedAt: new Date(), text: null },
    include: messageInclude,
  });
  const payload = serializeMessage(updated);
  await emitToChat(m.chatId, 'message:updated', payload);
  return payload;
}

export async function editMessage(userId: string, raw: unknown) {
  const { messageId, text } = z.object({ messageId: z.string(), text: z.string().trim().min(1).max(4000) }).parse(raw);
  const m = await loadOwnMessage(userId, messageId);
  if (m.type !== 'TEXT' || m.deletedAt) throw new ApiError(400, 'This message cannot be edited');
  const updated = await prisma.message.update({
    where: { id: m.id },
    data: { text, editedAt: new Date() },
    include: messageInclude,
  });
  const payload = serializeMessage(updated);
  await emitToChat(m.chatId, 'message:updated', payload);
  return payload;
}

export async function reactToMessage(userId: string, raw: unknown) {
  const { messageId, emoji } = z.object({ messageId: z.string(), emoji: z.string().min(1).max(16) }).parse(raw);
  const m = await prisma.message.findUnique({ where: { id: messageId }, select: { id: true, chatId: true, deletedAt: true } });
  if (!m || m.deletedAt) throw new ApiError(404, 'Message not found');
  await assertMember(m.chatId, userId);

  const key = { messageId_userId: { messageId, userId } };
  const current = await prisma.reaction.findUnique({ where: key });
  if (current && current.emoji === emoji) await prisma.reaction.delete({ where: key }); // tap again = remove
  else if (current) await prisma.reaction.update({ where: key, data: { emoji } });
  else await prisma.reaction.create({ data: { messageId, userId, emoji } });

  const updated = await prisma.message.findUniqueOrThrow({ where: { id: messageId }, include: messageInclude });
  const payload = serializeMessage(updated);
  await emitToChat(m.chatId, 'message:updated', payload);
  return payload;
}

/** Forward one message to up to 10 chats. Media is copied as a new row that points at the same file. */
export async function forwardMessage(userId: string, raw: unknown) {
  const { messageId, chatIds } = z
    .object({ messageId: z.string(), chatIds: z.array(z.string()).min(1).max(10) })
    .parse(raw);

  const src = await prisma.message.findUnique({ where: { id: messageId }, include: { media: true } });
  if (!src || src.deletedAt) throw new ApiError(404, 'Message not found');
  await assertMember(src.chatId, userId);

  let sent = 0;
  let failed = 0;
  for (const chatId of new Set(chatIds)) {
    let mediaId: string | undefined;
    try {
      if (src.media) {
        const m = await prisma.media.create({
          data: {
            uploaderId: userId,
            key: src.media.key,
            url: src.media.url,
            thumbnailUrl: src.media.thumbnailUrl,
            mimeType: src.media.mimeType,
            size: src.media.size,
            fileName: src.media.fileName,
            width: src.media.width,
            height: src.media.height,
            durationMs: src.media.durationMs,
            waveform: src.media.waveform,
          },
        });
        mediaId = m.id;
      }
      await sendMessage(userId, {
        chatId,
        clientId: crypto.randomUUID(),
        type: src.type === 'SYSTEM' ? 'TEXT' : src.type,
        text: src.text ?? undefined,
        mediaId,
      });
      sent++;
    } catch {
      failed++;
      if (mediaId) await prisma.media.delete({ where: { id: mediaId } }).catch(() => {});
    }
  }
  return { sent, failed };
}

/** Vote in a poll. Sending the list again replaces my earlier choice; an empty list removes my vote. */
export async function votePoll(userId: string, messageId: string, optionIds: string[]) {
  const m = await prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, chatId: true, deletedAt: true, poll: { select: { id: true, multiple: true, options: { select: { id: true } } } } },
  });
  if (!m || m.deletedAt || !m.poll) throw new ApiError(404, 'Poll not found');
  await assertMember(m.chatId, userId);
  const valid = new Set(m.poll.options.map((o) => o.id));
  const picked = [...new Set(optionIds)];
  if (picked.some((id) => !valid.has(id))) throw new ApiError(400, 'Invalid option');
  if (!m.poll.multiple && picked.length > 1) throw new ApiError(400, 'Pick one option');

  await prisma.$transaction([
    prisma.pollVote.deleteMany({ where: { userId, optionId: { in: [...valid] } } }),
    prisma.pollVote.createMany({ data: picked.map((optionId) => ({ optionId, userId })) }),
  ]);
  const updated = await prisma.message.findUniqueOrThrow({ where: { id: messageId }, include: messageInclude });
  const payload = serializeMessage(updated);
  await emitToChat(m.chatId, 'message:updated', payload);
  return payload;
}
