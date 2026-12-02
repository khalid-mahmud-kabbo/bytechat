import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { requireAuth } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';

const router = Router();
router.use(requireAuth);
router.use(rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false }));

type Gif = { id: string; url: string; previewUrl: string; width: number; height: number };

// Giphy keeps the key on the server; the app only talks to us.
const cache = new Map<string, { at: number; value: { gifs: Gif[]; next: number | null } }>();

type GiphyImage = { url?: string; width?: string; height?: string };
type GiphyItem = { id: string; images?: Record<string, GiphyImage | undefined> };

async function giphy(path: 'search' | 'trending', q: string, offset: number) {
  if (!env.GIPHY_API_KEY) throw new ApiError(503, 'GIF search is not set up on this server', 'GIF_OFF');
  const key = `${path}|${q}|${offset}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.value;

  const url = new URL(`https://api.giphy.com/v1/gifs/${path}`);
  url.searchParams.set('api_key', env.GIPHY_API_KEY);
  url.searchParams.set('limit', '24');
  url.searchParams.set('offset', String(offset));
  url.searchParams.set('rating', 'pg-13');
  if (path === 'search') url.searchParams.set('q', q);

  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new ApiError(502, 'GIF service is not available right now', 'GIF_FAILED');
  const body = (await res.json()) as { data?: GiphyItem[]; pagination?: { total_count?: number; count?: number; offset?: number } };

  const gifs: Gif[] = [];
  for (const g of body.data ?? []) {
    const full = g.images?.downsized ?? g.images?.fixed_height; // downsized = small enough for mobile data
    const preview = g.images?.fixed_width_small ?? g.images?.fixed_height_small ?? full;
    if (!full?.url || !preview?.url) continue;
    gifs.push({ id: g.id, url: full.url, previewUrl: preview.url, width: Number(full.width) || 200, height: Number(full.height) || 200 });
  }
  const total = body.pagination?.total_count ?? 0;
  const next = offset + gifs.length < total && gifs.length > 0 ? offset + 24 : null;
  const value = { gifs, next };
  if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), value });
  return value;
}

// GET /gifs/trending?offset=0     GET /gifs/search?q=hello&offset=0
router.get('/trending', async (req, res) => {
  res.json(await giphy('trending', '', Math.max(0, Number(req.query.offset) || 0)));
});
router.get('/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 80);
  if (!q) throw new ApiError(400, 'q is required');
  res.json(await giphy('search', q, Math.max(0, Number(req.query.offset) || 0)));
});

export default router;
