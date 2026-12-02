'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';

// Set these in .env.local (see .env.example). Anything left empty is hidden.
const ANDROID = process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? '/hey-now-bd.apk';
const PLAY = process.env.NEXT_PUBLIC_PLAY_STORE_URL ?? '';
const IOS = process.env.NEXT_PUBLIC_IOS_APP_URL ?? '';

type Option = { label: string; href: string; download?: boolean };
const options = (): Option[] => [
  ...(PLAY ? [{ label: 'Google Play', href: PLAY }] : []),
  ...(ANDROID ? [{ label: 'Android (APK)', href: ANDROID, download: true }] : []),
  ...(IOS ? [{ label: 'iPhone (App Store)', href: IOS }] : []),
];

/**
 * "Download App" button. With one download available it is a plain link; with several it opens a small menu.
 * variant "light" = on white cards, "glass" = on the green sidebar.
 */
export default function DownloadApp({ variant = 'light', className = '' }: { variant?: 'light' | 'glass'; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = options();

  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (list.length === 0) return null;

  const style =
    variant === 'glass'
      ? 'bg-white/15 text-white hover:bg-white/25'
      : 'bg-brand text-white hover:bg-brand-dark';
  const base = `flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${style} ${className}`;

  if (list.length === 1) {
    const o = list[0];
    return (
      <a href={o.href} {...(o.download ? { download: true } : { target: '_blank', rel: 'noreferrer' })} className={base}>
        <Download size={17} /> Download App
      </a>
    );
  }

  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((v) => !v)} className={base}>
        <Download size={17} /> Download App
      </button>
      {open && (
        <div className="absolute bottom-full left-0 z-30 mb-2 w-full min-w-48 overflow-hidden rounded-2xl border border-line bg-panel py-1 text-sm text-ink shadow-xl">
          {list.map((o) => (
            <a key={o.label} href={o.href} {...(o.download ? { download: true } : { target: '_blank', rel: 'noreferrer' })} onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-2.5 hover:bg-soft">
              <Smartphone size={15} /> {o.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/** A slim banner for phones opening the website: "Get the app". Can be dismissed. */
export function DownloadBanner() {
  const [show, setShow] = useState(false);
  const list = options();

  useEffect(() => {
    const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    setShow(phone && !localStorage.getItem('hn_dl_banner_off'));
  }, []);

  if (!show || list.length === 0) return null;
  const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const best = (isIos ? list.find((o) => o.label.startsWith('iPhone')) : list.find((o) => !o.label.startsWith('iPhone'))) ?? list[0];
  return (
    <div className="flex items-center gap-3 bg-brand px-4 py-2 text-sm text-white md:hidden">
      <Smartphone size={18} />
      <span className="flex-1">Get the Hey Now BD app</span>
      <a href={best.href} {...(best.download ? { download: true } : { target: '_blank', rel: 'noreferrer' })} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-dark">
        Download
      </a>
      <button
        aria-label="Dismiss"
        onClick={() => {
          localStorage.setItem('hn_dl_banner_off', '1');
          setShow(false);
        }}
        className="text-white/80"
      >
        ✕
      </button>
    </div>
  );
}
