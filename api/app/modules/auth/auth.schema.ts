import { z } from 'zod';

const phone = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, 'Use international format, e.g. +8801XXXXXXXXX');
const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);
const code = z.string().regex(/^\d{6}$/, 'Code must be 6 digits');

const eitherOne = (d: { phone?: string; email?: string }) => !!d.phone !== !!d.email;
const eitherMsg = { message: 'Send either a phone number or an email address' };

// log in with a phone number OR an email address
export const requestOtpSchema = z.object({ phone: phone.optional(), email: email.optional() }).refine(eitherOne, eitherMsg);
export const verifyOtpSchema = z
  .object({ phone: phone.optional(), email: email.optional(), code })
  .refine(eitherOne, eitherMsg);
export const refreshSchema = z.object({ refreshToken: z.string().min(20) });

export const deviceStartSchema = z.object({ deviceName: z.string().trim().max(60).optional() });
export const deviceApproveSchema = z
  .object({ token: z.string().min(20).max(100).optional(), code: z.string().trim().min(6).max(12).optional() })
  .refine((d) => !!d.token !== !!d.code, { message: 'Send a token or a code' });
