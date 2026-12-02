'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CircleDashed, Heart, MessageSquare, Phone, Settings, Star, User, UsersRound } from 'lucide-react';
import DownloadApp from './DownloadApp';
import MonumentArt from './MonumentArt';
import { useChatStore } from '@/lib/chat-store';

const nav = [
  { href: '/chats', label: 'Chats', icon: MessageSquare },
  { href: '/calls', label: 'Calls', icon: Phone },
  { href: '/communities', label: 'Communities', icon: UsersRound },
  { href: '/status', label: 'Status', icon: CircleDashed },
  { href: '/contacts', label: 'Contacts', icon: User },
  { href: '/starred', label: 'Starred', icon: Star },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();
  const totalUnread = useChatStore((s) => s.chats.filter((c) => !c.archivedAt && c.type !== 'COMMUNITY').reduce((n, c) => n + c.unread, 0));

  return (
    <aside className="relative hidden w-[184px] shrink-0 flex-col overflow-hidden bg-gradient-to-b from-[#0e7a43] via-[#0a5e35] to-[#063a22] px-3.5 pb-4 text-white md:flex">
      {/* soft light behind the logo */}
      <div className="pointer-events-none absolute -top-16 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-white/10 blur-2xl" />

      <div className="relative px-1 pb-5 pt-5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-bubble.png" alt="Hey Now BD" className="mx-auto h-[104px] w-[104px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.35)]" />
      </div>

      <nav className="relative flex flex-col gap-1.5">
        {nav.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
          const badge = href === '/chats' ? totalUnread : 0;
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 text-[15px] font-medium transition ${
                active ? 'bg-white/20 shadow-inner ring-1 ring-white/15' : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Icon size={20} strokeWidth={active ? 2.4 : 2} />
              <span className="flex-1">{label}</span>
              {badge > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white px-1.5 text-xs font-bold text-brand-dark">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="relative mt-auto">
        <MonumentArt className="mx-auto -mb-3 w-full max-w-[170px]" />
        <div className="space-y-3">
          <DownloadApp variant="glass" />
          <div className="rounded-2xl border border-white/30 bg-black/10 px-3 py-2.5 text-center text-sm font-medium backdrop-blur-sm">
            Made for Bangladesh <Heart size={14} className="ml-0.5 inline fill-red-500 text-red-500" />
          </div>
          <div className="text-center text-xs text-white/75">
            Hey Now BD
            <br />v1.0.0
          </div>
        </div>
      </div>
    </aside>
  );
}
