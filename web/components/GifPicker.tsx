'use client';

import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { api } from '@/lib/api';

export type Gif = { id: string; url: string; previewUrl: string; width: number; height: number };

/** Search GIFs (through your server, which keeps the Giphy key) and pick one. */
export default function GifPicker({ onPick, onClose }: { onPick: (g: Gif) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [gifs, setGifs] = useState<Gif[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(async () => {
      setError('');
      try {
        const path = q.trim() ? `/gifs/search?q=${encodeURIComponent(q.trim())}` : '/gifs/trending';
        setGifs((await api<{ gifs: Gif[] }>(path)).gifs);
      } catch (e) {
        setGifs([]);
        setError(e instanceof Error ? e.message : 'Could not load GIFs');
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="absolute bottom-full left-4 right-4 z-30 mb-2 flex max-h-80 flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-xl">
      <div className="flex items-center gap-2 border-b border-line p-2">
        <Search size={16} className="ml-2 text-muted" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search GIFs"
          className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
        />
        <button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-soft">
          <X size={16} />
        </button>
      </div>
      {error && <p className="p-3 text-sm text-red-500">{error}</p>}
      <div className="grid flex-1 grid-cols-3 gap-1.5 overflow-y-auto p-2 sm:grid-cols-4">
        {gifs === null && <p className="col-span-full p-3 text-sm text-muted">Loading…</p>}
        {gifs?.map((g) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={g.id} src={g.previewUrl} alt="" onClick={() => onPick(g)} className="aspect-square w-full cursor-pointer rounded-lg object-cover hover:opacity-80" />
        ))}
      </div>
    </div>
  );
}
