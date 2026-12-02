import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';

const tokenSchema = z.object({ token: z.string().min(20).max(4096) });

const router = Router();
router.use(requireAuth);

// The app sends its Firebase token after login (and whenever Google rotates it).
router.post('/fcm', validateBody(tokenSchema), async (req, res) => {
  const { token } = req.body;
  // the token belongs to the phone: if another account logged in on it before, it moves to this user
  await prisma.deviceToken.upsert({
    where: { token },
    update: { userId: req.userId! },
    create: { userId: req.userId!, token },
  });
  res.json({ ok: true });
});

router.post('/fcm/remove', validateBody(tokenSchema), async (req, res) => {
  await prisma.deviceToken.deleteMany({ where: { token: req.body.token, userId: req.userId! } });
  res.json({ ok: true });
});

export default router;
