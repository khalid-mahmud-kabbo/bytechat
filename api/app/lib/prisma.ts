import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { env } from '../config/env';

// The default pool closes idle connections after 10 s, so almost every request after a short pause
// paid a new TLS + login round trip to the (remote) database - often a full second.
const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: 10 * 60_000,
  connectionTimeoutMillis: 15_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
});
export const prisma = new PrismaClient({ adapter });

/**
 * Open a few connections at start-up and ping the database now and then, so requests never wait
 * for a cold connection (serverless Postgres such as Neon also goes to sleep when idle).
 */
export async function warmDatabase() {
  await Promise.allSettled(Array.from({ length: 3 }, () => prisma.$queryRaw`SELECT 1`));
  if (env.DB_KEEPALIVE_SECONDS > 0) {
    setInterval(() => {
      prisma.$queryRaw`SELECT 1`.catch(() => {});
    }, env.DB_KEEPALIVE_SECONDS * 1000).unref();
  }
}
