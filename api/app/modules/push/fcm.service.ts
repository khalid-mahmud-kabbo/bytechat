import fs from 'fs';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';

let firebase: App | null | undefined; // undefined = not tried yet

function getFirebase(): App | null {
  if (firebase !== undefined) return firebase;
  const path = env.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (!path) {
    firebase = null;
    return null;
  }
  try {
    firebase = getApps()[0] ?? initializeApp({ credential: cert(JSON.parse(fs.readFileSync(path, 'utf8'))) });
    console.log('[fcm] Firebase push is ready');
  } catch (e) {
    console.error('[fcm] cannot load the service account file:', (e as Error).message);
    firebase = null;
  }
  return firebase;
}

export const fcmConfigured = () => getFirebase() !== null;

export async function hasFcmTokens(userId: string): Promise<boolean> {
  if (!getFirebase()) return false;
  return (await prisma.deviceToken.count({ where: { userId } })) > 0;
}

export type FcmMessage = {
  /** with a notification the phone shows it by itself, even when the app is closed */
  notification?: { title: string; body: string };
  /** values must be strings */
  data: Record<string, string>;
  priority?: 'high' | 'normal';
  ttlSeconds?: number;
  collapseKey?: string;
  /** iPhones cannot build a notification from data alone, so they get this alert (Android ignores it) */
  apnsAlert?: { title: string; body: string };
};

export async function sendFcmToUsers(userIds: string[], msg: FcmMessage) {
  const fb = getFirebase();
  if (!fb || userIds.length === 0) return;

  const rows = await prisma.deviceToken.findMany({ where: { userId: { in: userIds } }, select: { id: true, token: true } });
  if (rows.length === 0) return;

  try {
    const res = await getMessaging(fb).sendEachForMulticast({
      tokens: rows.map((r) => r.token),
      ...(msg.notification ? { notification: msg.notification } : {}),
      data: msg.data,
      ...(msg.apnsAlert
        ? {
            apns: {
              headers: { 'apns-priority': '10' },
              payload: {
                aps: {
                  alert: msg.apnsAlert,
                  sound: 'default',
                  ...(msg.data.chatId ? { 'thread-id': msg.data.chatId } : {}),
                },
              },
            },
          }
        : {}),
      android: {
        priority: msg.priority ?? 'high',
        ttl: (msg.ttlSeconds ?? 3600) * 1000,
        ...(msg.collapseKey ? { collapseKey: msg.collapseKey } : {}),
        // the "messages" channel is created by MainActivity.kt (high importance = pop-up banner)
        ...(msg.notification
          ? { notification: { channelId: 'messages', ...(msg.collapseKey ? { tag: msg.collapseKey } : {}) } }
          : {}),
      },
    });

    // forget tokens that Google says are dead (app uninstalled, logged out ...)
    const dead: string[] = [];
    res.responses.forEach((r, i) => {
      if (r.success) return;
      const code = r.error?.code;
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
        dead.push(rows[i].id);
      } else {
        console.error('[fcm]', code, r.error?.message);
      }
    });
    if (dead.length > 0) await prisma.deviceToken.deleteMany({ where: { id: { in: dead } } });
  } catch (e) {
    console.error('[fcm] send failed:', (e as Error).message);
  }
}
