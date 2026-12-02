'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type Preview = { url: string; title: string | null; description: string | null; imageUrl: string | null; siteName: string };
const cache = new Map<string, Promise<Preview | null>>();

const urlRe = /(https?:\/\/[^\s]+|www\.[^\s]+)/i;

/** First link in a text message (without trailing punctuation), or null. */
export function firstUrl(text: string | null | undefined): string | null {
  const m = text ? urlRe.exec(text) : null;
  if (!m) return null;
  const url = m[0].replace(/[.,;:!?)]+$/, '');
  return url.toLowerCase().startsWith('www.') ? `https://${url}` : url;
}

function load(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = api<{ preview: Preview | null }>(`/links/preview?url=${encodeURIComponent(url)}`).then((r) => r.preview).catch(() => null);
    cache.set(url, p);
  }
  return p;
}

/** The title / picture box above a message that contains a link. */
export default function LinkPreview({ url }: { url: string }) {
  const [p, setP] = useState<Preview | null>(null);
  useEffect(() => {
    let off = false;
    void load(url).then((r) => !off && setP(r));
    return () => {
      off = true;
    };
  }, [url]);
  if (!p) return null;
  return (
    <a href={p.url} target="_blank" rel="noreferrer noopener" className="mb-1.5 block w-64 max-w-full overflow-hidden rounded-xl bg-black/5 dark:bg-white/5">
      {p.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.imageUrl} alt="" className="h-32 w-full object-cover" />
      )}
      <span className="block px-3 py-2">
        {p.title && <span className="line-clamp-2 block text-sm font-semibold">{p.title}</span>}
        {p.description && <span className="line-clamp-2 block text-xs text-muted">{p.description}</span>}
        <span className="block truncate text-xs text-muted">{p.siteName}</span>
      </span>
    </a>
  );
}
