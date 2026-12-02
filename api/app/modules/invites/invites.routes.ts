import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { emitToUsers } from '../../socket/emit';
import { joinByInvite, previewInvite } from './invites.service';

const router = Router();
router.use(requireAuth);

// GET /invites/:code -> what the link is for
router.get('/:code', async (req, res) => {
  res.json({ invite: await previewInvite(String(req.params.code), req.userId) });
});

// POST /invites/:code/join -> I join; returns the chat
router.post('/:code/join', async (req, res) => {
  const chat = await joinByInvite(req.userId!, String(req.params.code));
  emitToUsers([req.userId!], 'chat:updated', { chatId: chat.id });
  res.json({ chat });
});

export default router;
