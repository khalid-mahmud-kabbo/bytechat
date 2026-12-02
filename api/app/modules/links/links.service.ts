import dns from 'dns/promises';
import net from 'net';
import { ApiError } from '../../utils/ApiError';

export type LinkPreview = {
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string;
};

const MAX_BYTES = 512 * 1024;
const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: LinkPreview | null }>();

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v === '::1' || v === '::') return true;
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb');
}

/** Refuse anything that is not a public web address (stops the server being used to reach internal services). */
async function assertPublic(u: URL) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new ApiError(400, 'Only http and https links');
  if (u.username || u.password) throw new ApiError(400, 'Invalid link');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) throw new ApiError(400, 'Link not allowed');
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

function metaContent(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const k = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const a = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, 'i').exec(html);
    const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, 'i').exec(html);
    const v = (a ?? b)?.[1];
    if (v && decode(v)) return decode(v);
  }
  return null;
}

async function readLimited(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
  }
  reader.cancel().catch(() => {});
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchHtml(start: URL): Promise<{ html: string; finalUrl: URL } | null> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(4000),
      headers: { 'user-agent': 'HeyNowBDLinkPreview/1.0 (+chat)', accept: 'text/html,application/xhtml+xml' },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location')!, url);
      continue;
    }
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) return null;
    return { html: await readLimited(res), finalUrl: url };
  }
  return null;
}

export async function getLinkPreview(raw: string): Promise<LinkPreview | null> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new ApiError(400, 'Invalid link');
  }
  const key = u.toString();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  let value: LinkPreview | null = null;
  try {
    const page = await fetchHtml(u);
    if (page) {
      const { html, finalUrl } = page;
      const titleTag = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1];
      const title = metaContent(html, ['og:title', 'twitter:title']) ?? (titleTag ? decode(titleTag) : null);
      const description = metaContent(html, ['og:description', 'twitter:description', 'description']);
      let imageUrl = metaContent(html, ['og:image', 'twitter:image']);
      if (imageUrl) {
        try {
          const abs = new URL(imageUrl, finalUrl);
          imageUrl = abs.protocol === 'http:' || abs.protocol === 'https:' ? abs.toString() : null;
        } catch {
          imageUrl = null;
        }
      }
      const siteName = metaContent(html, ['og:site_name']) ?? finalUrl.hostname.replace(/^www\./, '');
      if (title || description || imageUrl) {
        value = { url: key, title: title?.slice(0, 200) ?? null, description: description?.slice(0, 300) ?? null, imageUrl, siteName };
      }
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    value = null; // timeouts, DNS errors, bad pages: simply no preview
  }

  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), value });
  return value;
}
