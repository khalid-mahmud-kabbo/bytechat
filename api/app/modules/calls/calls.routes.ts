import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { endCall, iceServers, listCalls } from './calls.service';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  res.json({ calls: await listCalls(req.userId!) });
});

router.get('/ice', (req, res) => {
  res.json({ iceServers: iceServers(req.userId) });
});

// Decline / hang up over plain HTTP. Used when the phone was closed: the user taps "Decline"
// on the incoming-call screen before the app has had time to open its socket connection.
router.post('/:id/end', async (req, res) => {
  await endCall(req.userId!, { callId: req.params.id });
  res.json({ ok: true });
});

export default router;
