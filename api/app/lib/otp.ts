import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { env } from '../config/env';

export const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

/** `id` is the phone number (+8801...) or the email address (lowercase). */
export const hashOtp = (id: string, code: string) =>
  crypto.createHmac('sha256', env.OTP_SECRET).update(`${id}:${code}`).digest('hex');

export const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Sends the code by SMS (Twilio). Returns false when no gateway is configured (test mode: code is logged). */
export async function sendOtpSms(phone: string, code: string): Promise<boolean> {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = env;
  if (sid && token && from) {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: phone, From: from, Body: `Your Hey Now BD code is ${code}` }),
    });
    if (!res.ok) throw new Error(`SMS failed (${res.status})`);
    return true;
  }
  console.log(`[OTP - no SMS gateway] ${phone} -> ${code}`);
  return false;
}

export const smtpConfigured = () => !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);

let transport: nodemailer.Transporter | undefined;
const getTransport = () =>
  (transport ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  }));

/** Emails the login code. Returns false when SMTP is not configured (test mode: code is logged). */
export async function sendOtpEmail(email: string, code: string, ttlMinutes: number): Promise<boolean> {
  if (!smtpConfigured()) {
    console.log(`[OTP - no SMTP configured] ${email} -> ${code}`);
    return false;
  }
  const from = env.SMTP_FROM ?? `Hey Now BD <${env.SMTP_USER}>`;
  await getTransport().sendMail({
    from,
    to: email,
    subject: `${code} is your Hey Now BD code`,
    text: `Your Hey Now BD login code is ${code}. It expires in ${ttlMinutes} minutes. If you did not ask for it, you can ignore this email.`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:420px;margin:auto;padding:24px;border:1px solid #e9edef;border-radius:16px">
        <h2 style="margin:0 0 4px;color:#0a6e47">Hey Now BD</h2>
        <p style="color:#667781;margin:0 0 20px">Chat &middot; Call &middot; Share &middot; Together</p>
        <p style="margin:0 0 8px;color:#111b21">Your login code is</p>
        <p style="font-size:34px;letter-spacing:8px;font-weight:700;margin:0 0 16px;color:#12a868">${code}</p>
        <p style="color:#667781;font-size:13px;margin:0">It expires in ${ttlMinutes} minutes. If you did not ask for it, you can ignore this email.</p>
      </div>`,
  });
  return true;
}
