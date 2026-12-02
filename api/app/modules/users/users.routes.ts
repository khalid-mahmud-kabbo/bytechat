import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { deleteAccount } from './account.service';
import { prisma } from '../../lib/prisma';
import { lite, publicUser, userSelect } from '../../lib/serializers';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { ApiError } from '../../utils/ApiError';

const updateSchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  about: z.string().trim().max(140).optional(),
  avatarUrl: z.string().url().nullable().optional(),
  hideLastSeen: z.boolean().optional(),
  hideReadReceipts: z.boolean().optional(),
});

// user search can be abused to discover email addresses, so keep it tight
const searchLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });

const router = Router();
router.use(requireAuth);

router.get('/me', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!user) throw new ApiError(404, 'User not found');
  res.json({ user: publicUser(user) });
});

// permanently delete my account (the app asks the person to type DELETE first)
router.post('/me/delete', validateBody(z.object({ confirm: z.literal('DELETE') })), async (req, res) => {
  await deleteAccount(req.userId!);
  res.json({ ok: true });
});

router.patch('/me', validateBody(updateSchema), async (req, res) => {
  const user = await prisma.user.update({ where: { id: req.userId }, data: req.body });
  res.json({ user: publicUser(user) });
});

router.get('/search', searchLimiter, async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) {
    res.json({ users: [] });
    return;
  }
  // an email is only matched when it is typed in full, so nobody can browse everyone's address
  const exactEmail = q.includes('@') ? q.toLowerCase() : null;
  const digits = q.replace(/[^\d+]/g, '');
  const users = await prisma.user.findMany({
    where: {
      id: { not: req.userId },
      isBanned: false,
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        ...(exactEmail ? [{ email: exactEmail }] : []),
        ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : []),
      ],
    },
    select: userSelect,
    take: 20,
  });
  res.json({ users: users.map(lite) });
});

/** +8801XXXXXXXXX, 01XXXXXXXXX, 8801XXXXXXXXX, 008801... -> +8801XXXXXXXXX (other countries keep their own +code). */
function normalizePhone(raw: string): string | null {
  let d = raw.replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (d.startsWith('+')) return /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
  if (d.startsWith('880')) d = '+' + d;
  else if (/^01\d{9}$/.test(d)) d = '+88' + d;
  else return null;
  return /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
}

// Which of my phone contacts already use the app? (the app sends the numbers in its address book)
const matchLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false });
router.post('/match', matchLimiter, validateBody(z.object({ phones: z.array(z.string().max(40)).max(500) })), async (req, res) => {
  const phones = [...new Set((req.body.phones as string[]).map(normalizePhone).filter((p): p is string => !!p))];
  if (phones.length === 0) {
    res.json({ users: [] });
    return;
  }
  const users = await prisma.user.findMany({
    where: { phone: { in: phones }, id: { not: req.userId }, isBanned: false },
    select: userSelect,
    take: 500,
  });
  res.json({ users: users.map(lite) });
});

// people I blocked (must be declared before '/:id')
router.get('/blocked', async (req, res) => {
  const rows = await prisma.block.findMany({
    where: { blockerId: req.userId },
    orderBy: { createdAt: 'desc' },
    include: { blocked: { select: userSelect } },
  });
  res.json({ users: rows.map((r) => lite(r.blocked)) });
});

router.get('/:id', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: userSelect });
  if (!user) throw new ApiError(404, 'User not found');
  const block = await prisma.block.findUnique({
    where: { blockerId_blockedId: { blockerId: req.userId!, blockedId: user.id } },
  });
  res.json({ user: lite(user), blockedByMe: !!block });
});

router.post('/:id/block', async (req, res) => {
  if (req.params.id === req.userId) throw new ApiError(400, 'You cannot block yourself');
  await prisma.block.upsert({
    where: { blockerId_blockedId: { blockerId: req.userId!, blockedId: req.params.id } },
    update: {},
    create: { blockerId: req.userId!, blockedId: req.params.id },
  });
  res.json({ ok: true });
});

router.delete('/:id/block', async (req, res) => {
  await prisma.block.deleteMany({ where: { blockerId: req.userId!, blockedId: req.params.id } });
  res.json({ ok: true });
});

export default router;
