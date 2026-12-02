import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { getLinkPreview } from './links.service';

const router = Router();
router.use(requireAuth);
router.use(rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false }));

// GET /links/preview?url=https://example.com/page  ->  { preview: {title, description, imageUrl, siteName} | null }
router.get('/preview', async (req, res) => {
  const url = String(req.query.url ?? '').trim();
  if (!url || url.length > 2000) throw new ApiError(400, 'url is required');
  res.json({ preview: await getLinkPreview(url) });
});

export default router;
