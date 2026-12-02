import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  OTP_SECRET: z.string().min(16),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  CLIENT_ORIGINS: z.string().default('http://localhost:3000'),
  PUBLIC_URL: z.string().default('http://localhost:4000'),

  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_PUBLIC_URL: z.string().optional(),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@example.com'),

  // phone (login codes by SMS). Leave empty for test mode.
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  // email (login codes). Any SMTP provider works: Gmail app password, Brevo, Resend, SES, Zoho ...
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'), // true for port 465
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(), // e.g. Hey Now BD <no-reply@yourdomain.com>
  SHOW_OTP_IN_BROWSER: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),

  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),

  TURN_URLS: z.string().optional(),
  TURN_USERNAME: z.string().optional(),
  TURN_CREDENTIAL: z.string().optional(),
  // better than a fixed username/password: the same secret as coturn's `static-auth-secret`;
  // the server then gives every call short-lived credentials
  TURN_SECRET: z.string().optional(),
  // address of your web version (e.g. https://chat.yourdomain.com). Invite pages then offer "Open in the browser".
  WEB_APP_URL: z.string().optional(),
  // GIF search (free key from https://developers.giphy.com). Empty = GIF search is off.
  GIPHY_API_KEY: z.string().optional(),
  // database connection pool
  DB_POOL_MAX: z.coerce.number().default(10),
  DB_KEEPALIVE_SECONDS: z.coerce.number().default(240), // 0 = off
});

export const env = schema.parse(process.env);
export const clientOrigins = env.CLIENT_ORIGINS.split(',').map((s) => s.trim());
