// usage (from the api folder):  npx tsx scripts/make-admin.ts you@example.com
// The person must have logged in at least once so the account exists.
import { prisma } from '../app/lib/prisma';

async function main() {
  const id = process.argv[2];
  if (!id) throw new Error('Usage: npx tsx scripts/make-admin.ts you@example.com');
  const where = id.includes('@') ? { email: id.toLowerCase() } : { phone: id };
  const user = await prisma.user.update({ where, data: { role: 'ADMIN' }, select: { id: true, email: true, phone: true, role: true } });
  console.log('Now admin:', user);
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
