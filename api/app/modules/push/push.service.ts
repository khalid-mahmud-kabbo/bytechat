import webpush from 'web-push';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { fcmConfigured, sendFcmToUsers } from './fcm.service';

export const pushEnabled = !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
if (pushEnabled) webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);

export type PushPayload = {
  title: string;
  body: string;
  chatId?: string;
  tag?: string;
  kind: 'message' | 'missed_call';
  /**
   * Chat messages go to phones as DATA-ONLY pushes. The app then draws the notification itself,
   * which is what lets it add the "Reply" and "Mark as read" buttons.
   */
  messageData?: {
    messageId: string;
    senderName: string;
    chatTitle: string;
    isGroup: boolean;
    text: string;
  };
};

async function sendWebPush(userIds: string[], payload: PushPayload) {
  if (!pushEnabled) return;
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: userIds } } });
  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          TTL: 60 * 60 * 24,
        });
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // 404/410 = the browser unsubscribed -> forget it
        if (status === 404 || status === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        else console.error('[push]', status ?? err);
      }
    }),
  );
}

/** One call = browsers (Web Push) and phones (Firebase) both get the notification. */
export async function sendPushToUsers(userIds: string[], payload: PushPayload) {
  if (userIds.length === 0) return;
  await Promise.all([
    sendWebPush(userIds, payload),
    payload.kind === 'message' && payload.messageData
      ? sendFcmToUsers(userIds, {
          // no `notification` block on purpose (see messageData above)
          data: {
            type: 'message',
            chatId: payload.chatId ?? '',
            messageId: payload.messageData.messageId,
            senderName: payload.messageData.senderName,
            chatTitle: payload.messageData.chatTitle,
            isGroup: payload.messageData.isGroup ? '1' : '0',
            text: payload.messageData.text,
          },
          apnsAlert: { title: payload.title, body: payload.body },
          priority: 'high',
        })
      : sendFcmToUsers(userIds, {
          notification: { title: payload.title, body: payload.body },
          data: { type: payload.kind, chatId: payload.chatId ?? '' },
          collapseKey: payload.tag,
        }),
  ]);
}

const previewOf = (m: { type: string; text: string | null }) => {
  switch (m.type) {
    case 'IMAGE':
      return '📷 Photo';
    case 'VIDEO':
      return '🎥 Video';
    case 'VOICE':
      return '🎤 Voice message';
    case 'AUDIO':
      return '🎵 Audio';
    case 'DOCUMENT':
      return '📄 Document';
    case 'GIF':
      return '🎞 GIF';
    case 'LOCATION':
      return '📍 Location';
    case 'CONTACT':
      return '👤 Contact';
    case 'POLL':
      return `📊 ${(m.text ?? 'Poll').slice(0, 100)}`;
    default:
      return (m.text ?? '').slice(0, 120);
  }
};

/** Push for recipients that have no open connection (tab closed / app closed). Respects muted chats. */
export async function pushNewMessage(
  msg: { id: string; chatId: string; senderId: string; type: string; text: string | null; mentionIds?: string[] },
  offlineUserIds: string[],
) {
  if ((!pushEnabled && !fcmConfigured()) || offlineUserIds.length === 0) return;
  const members = await prisma.chatMember.findMany({
    where: {
      chatId: msg.chatId,
      userId: { in: offlineUserIds },
      leftAt: null,
      OR: [{ mutedUntil: null }, { mutedUntil: { lt: new Date() } }],
    },
    select: { userId: true },
  });
  if (members.length === 0) return;

  const [sender, chat] = await Promise.all([
    prisma.user.findUnique({ where: { id: msg.senderId }, select: { name: true, email: true, phone: true } }),
    prisma.chat.findUnique({ where: { id: msg.chatId }, select: { type: true, name: true } }),
  ]);
  const who = sender?.name ?? sender?.email ?? sender?.phone ?? 'New message';
  const group = chat?.type === 'GROUP';
  const broadcast = chat?.type === 'CHANNEL' || chat?.type === 'COMMUNITY'; // shown under the channel / community name
  const send = (userIds: string[], body: string, mentioned: boolean) =>
    sendPushToUsers(userIds, {
      title: group || broadcast ? (chat?.name ?? 'Group') : who,
      body,
      chatId: msg.chatId,
      tag: `chat:${msg.chatId}`,
      kind: 'message',
      messageData: {
        messageId: msg.id,
        senderName: broadcast ? (chat?.name ?? who) : who,
        chatTitle: group || broadcast ? (chat?.name ?? 'Group') : who,
        isGroup: group,
        text: mentioned ? `${who} mentioned you: ${previewOf(msg)}` : previewOf(msg),
      },
    });

  // people tagged with @ get their own wording
  const tagged = members.map((m) => m.userId).filter((id) => msg.mentionIds?.includes(id));
  const others = members.map((m) => m.userId).filter((id) => !tagged.includes(id));
  if (others.length > 0) await send(others, `${group ? `${who}: ` : ''}${previewOf(msg)}`, false);
  if (tagged.length > 0) await send(tagged, `${who} mentioned you: ${previewOf(msg)}`, true);
}
