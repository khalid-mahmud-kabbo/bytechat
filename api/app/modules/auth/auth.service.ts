import crypto from 'crypto';
import { prisma } from '../../lib/prisma';
import { env } from '../../config/env';
import { ApiError } from '../../utils/ApiError';
import { generateOtp, hashOtp, safeEqual, sendOtpEmail, sendOtpSms } from '../../lib/otp';
import { signAccessToken } from '../../lib/jwt';
import { publicUser } from '../../lib/serializers';

const OTP_TTL_MIN = 5;
const OTP_TTL_MS = OTP_TTL_MIN * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_OTP_PER_HOUR = 5;

type Meta = { userAgent?: string; ip?: string };

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const invalidOtp = () => new ApiError(400, 'Invalid or expired code', 'OTP_INVALID');

async function issueTokens(userId: string, meta: Meta, extra: { linked?: boolean; deviceName?: string | null } = {}) {
  const refreshToken = crypto.randomBytes(48).toString('hex');
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
      userAgent: meta.userAgent?.slice(0, 255),
      ip: meta.ip,
      linked: extra.linked ?? false,
      deviceName: extra.deviceName ?? null,
    },
  });
  return { accessToken: signAccessToken(userId), refreshToken };
}

/** A person logs in with a phone number OR an email address. */
export type Ident = { phone?: string; email?: string };

const keyOf = (i: Ident) => (i.email ?? i.phone)!; // what is hashed together with the code
const whereOf = (i: Ident) => (i.email ? { email: i.email } : { phone: i.phone });

async function sendCode(ident: Ident) {
  const recent = await prisma.otpCode.count({
    where: { ...whereOf(ident), createdAt: { gte: new Date(Date.now() - 3_600_000) } },
  });
  if (recent >= MAX_OTP_PER_HOUR) {
    throw new ApiError(429, 'Too many code requests. Try again later.', 'OTP_RATE_LIMIT');
  }
  const code = generateOtp();
  const row = await prisma.otpCode.create({
    data: { ...whereOf(ident), codeHash: hashOtp(keyOf(ident), code), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
  });

  let delivered = false;
  try {
    delivered = ident.email ? await sendOtpEmail(ident.email, code, OTP_TTL_MIN) : await sendOtpSms(ident.phone!, code);
  } catch (e) {
    console.error('[otp send]', (e as Error).message);
    await prisma.otpCode.delete({ where: { id: row.id } }).catch(() => {});
    throw new ApiError(502, ident.email ? 'Could not send the email. Please try again.' : 'Could not send the SMS. Please try again.', 'OTP_SEND_FAILED');
  }
  // test mode only: no SMTP / SMS gateway configured and SHOW_OTP_IN_BROWSER=true
  return env.SHOW_OTP_IN_BROWSER && !delivered ? { devOtp: code } : {};
}

/** Checks the code and uses it up. Throws when wrong, expired or already used. */
async function consumeCode(ident: Ident, code: string) {
  const record = await prisma.otpCode.findFirst({
    where: { ...whereOf(ident), consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!record || record.attempts >= MAX_ATTEMPTS) throw invalidOtp();

  if (!safeEqual(record.codeHash, hashOtp(keyOf(ident), code))) {
    await prisma.otpCode.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
    throw invalidOtp();
  }

  // consume atomically so one code can never be used twice
  const consumed = await prisma.otpCode.updateMany({
    where: { id: record.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (consumed.count === 0) throw invalidOtp();
}

export const requestOtp = (ident: Ident) => sendCode(ident);

export async function verifyOtp(ident: Ident, code: string, meta: Meta) {
  await consumeCode(ident, code);

  const user = await prisma.user.upsert({
    where: ident.email ? { email: ident.email } : { phone: ident.phone },
    update: {},
    create: ident.email ? { email: ident.email } : { phone: ident.phone },
  });
  if (user.isBanned) throw new ApiError(403, 'Account suspended', 'BANNED');

  const tokens = await issueTokens(user.id, meta);
  return { user: publicUser(user), isNewUser: !user.name, ...tokens };
}

// ---- add the other login method to the account that is already logged in ----

async function assertFree(userId: string, ident: Ident) {
  const owner = await prisma.user.findUnique({
    where: ident.email ? { email: ident.email } : { phone: ident.phone },
    select: { id: true },
  });
  if (owner && owner.id !== userId) {
    throw new ApiError(409, ident.email ? 'This email is already used by another account' : 'This phone number is already used by another account', 'IDENTITY_TAKEN');
  }
}

export async function requestLinkOtp(userId: string, ident: Ident) {
  await assertFree(userId, ident);
  return sendCode(ident);
}

export async function verifyLinkOtp(userId: string, ident: Ident, code: string) {
  await assertFree(userId, ident);
  await consumeCode(ident, code);
  const user = await prisma.user.update({
    where: { id: userId },
    data: ident.email ? { email: ident.email } : { phone: ident.phone },
  });
  return { user: publicUser(user) };
}

export async function refresh(token: string, meta: Meta) {
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!row) throw new ApiError(401, 'Invalid refresh token', 'REFRESH_INVALID');

  if (row.revokedAt) {
    // a rotated token was reused -> assume theft, kill every session of this user
    await prisma.refreshToken.updateMany({
      where: { userId: row.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new ApiError(401, 'Invalid refresh token', 'REFRESH_INVALID');
  }
  if (row.expiresAt < new Date() || row.user.isBanned) {
    throw new ApiError(401, 'Invalid refresh token', 'REFRESH_INVALID');
  }

  const rotated = await prisma.refreshToken.updateMany({
    where: { id: row.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (rotated.count === 0) throw new ApiError(401, 'Invalid refresh token', 'REFRESH_INVALID');

  return issueTokens(row.userId, meta, { linked: row.linked, deviceName: row.deviceName }); // a linked device stays linked
}

export async function logout(token: string) {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: sha256(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

// ============================================================ linked devices (web client)

const LINK_TTL_MS = 2 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newLinkCode = () => Array.from(crypto.randomBytes(8), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');

/** The web page asks for a QR code. Nothing is secret yet: the phone has to approve it. */
export async function startDeviceLink(meta: Meta, deviceName?: string) {
  // tidy up old requests now and then
  await prisma.linkRequest.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 3_600_000) } } });
  const row = await prisma.linkRequest.create({
    data: {
      token: crypto.randomBytes(32).toString('base64url'),
      code: newLinkCode(),
      deviceName: deviceName?.trim().slice(0, 60) || null,
      userAgent: meta.userAgent?.slice(0, 255),
      ip: meta.ip,
      expiresAt: new Date(Date.now() + LINK_TTL_MS),
    },
  });
  return { token: row.token, code: row.code, expiresAt: row.expiresAt };
}

/** The web page asks "did the phone approve?". Once approved, it receives its own login (only once). */
export async function pollDeviceLink(token: string, meta: Meta) {
  const row = await prisma.linkRequest.findUnique({ where: { token } });
  if (!row || row.claimedAt || row.expiresAt < new Date()) return { status: 'expired' as const };
  if (!row.approvedAt || !row.userId) return { status: 'pending' as const };

  // claim it atomically so the QR code can only ever be used once
  const claimed = await prisma.linkRequest.updateMany({ where: { id: row.id, claimedAt: null }, data: { claimedAt: new Date() } });
  if (claimed.count === 0) return { status: 'expired' as const };

  const user = await prisma.user.findUnique({ where: { id: row.userId } });
  if (!user || user.isBanned) return { status: 'expired' as const };
  const tokens = await issueTokens(user.id, meta, { linked: true, deviceName: row.deviceName ?? 'Web browser' });
  return { status: 'approved' as const, user: publicUser(user), ...tokens };
}

/** The phone (already logged in) approves a QR code or typed code. */
export async function approveDeviceLink(userId: string, input: { token?: string; code?: string }) {
  const key = input.token ? { token: input.token } : { code: (input.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '') };
  const row = await prisma.linkRequest.findUnique({ where: key });
  if (!row || row.claimedAt || row.expiresAt < new Date()) {
    throw new ApiError(404, 'This code expired. Refresh the page on your computer and try again.', 'LINK_EXPIRED');
  }
  await prisma.linkRequest.update({ where: { id: row.id }, data: { userId, approvedAt: new Date() } });
  return { deviceName: row.deviceName ?? 'Web browser' };
}

export async function listSessions(userId: string) {
  const rows = await prisma.refreshToken.findMany({
    where: { userId, linked: true, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, deviceName: true, createdAt: true, ip: true },
  });
  return rows.map((r) => ({ id: r.id, deviceName: r.deviceName ?? 'Web browser', createdAt: r.createdAt, ip: r.ip }));
}

/** Log a linked device out. The row is deleted (not "revoked"): reusing a revoked token would look like theft. */
export async function removeSession(userId: string, id: string) {
  await prisma.refreshToken.deleteMany({ where: { id, userId, linked: true } });
}
