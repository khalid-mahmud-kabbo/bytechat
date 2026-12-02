'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useEffect, useRef, useState } from 'react';
import { Bell, CircleDashed, ChevronDown, LogOut, MessageSquare, Moon, Phone, Search, Settings, Star, Sun, User, UsersRound, X } from 'lucide-react';
import Avatar from './Avatar';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useChatStore } from '@/lib/chat-store';
import { messagePreview } from '@/lib/format';
import { disconnectSocket } from '@/lib/socket';
import { displayName } from '@/lib/types';

const mobileNav = [
  { href: '/chats', label: 'Chats', icon: MessageSquare },
  { href: '/calls', label: 'Calls', icon: Phone },
  { href: '/communities', label: 'Communities', icon: UsersRound },
  { href: '/status', label: 'Status', icon: CircleDashed },
  { href: '/contacts', label: 'Contacts', icon: User },
  { href: '/starred', label: 'Starred', icon: Star },
  { href: '/settings', label: 'Settings', icon: Settings },
];

/** Search box, dark mode, notifications and the account menu across the top of the app. */
export default function TopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const { user, refreshToken, clear } = useAuth();
  const chats = useChatStore((s) => s.chats);
  const query = useChatStore((s) => s.query);
  const setQuery = useChatStore((s) => s.setQuery);
  const meId = user?.id;

  const [mounted, setMounted] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dark = mounted && theme === 'dark';

  useEffect(() => setMounted(true), []);

  // Ctrl + K (or Cmd + K) jumps to the search box
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const unreadChats = chats.filter((c) => c.unread > 0 && !c.archivedAt && c.type !== 'COMMUNITY');
  const totalUnread = unreadChats.reduce((n, c) => n + c.unread, 0);

  function onSearch(value: string) {
    setQuery(value);
    if (value && !pathname.startsWith('/chats')) router.push('/chats');
  }

  function openChat(id: string) {
    useChatStore.getState().setActive(id);
    setBell(false);
    router.push('/chats');
  }

  async function logout() {
    try {
      if (refreshToken) await api('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
    } catch {}
    disconnectSocket();
    useChatStore.getState().reset();
    clear();
    router.replace('/login');
  }

  return (
    <header className="relative z-30 flex h-[72px] shrink-0 items-center gap-3 px-3 md:gap-5 md:px-6">
      <label className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full bg-panel px-5 text-muted shadow-sm ring-1 ring-line/60 focus-within:ring-2 focus-within:ring-brand/50 md:max-w-3xl">
        <Search size={19} className="shrink-0" />
        <input
          ref={input}
          value={query}
          onChange={(e) => onSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && (setQuery(''), input.current?.blur())}
          placeholder="Search chats, contacts... (Ctrl + K)"
          className="w-full min-w-0 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
        />
        {query && (
          <button onClick={() => setQuery('')} aria-label="Clear search" className="shrink-0 rounded-full p-1 hover:bg-soft">
            <X size={15} />
          </button>
        )}
      </label>

      <div className="ml-auto flex shrink-0 items-center gap-1 md:gap-3">
        <button
          onClick={() => setTheme(dark ? 'light' : 'dark')}
          aria-label="Toggle dark mode"
          className="grid h-10 w-10 place-items-center rounded-full text-ink/80 transition hover:bg-panel"
        >
          {dark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
        <span className="hidden h-6 w-px bg-line md:block" />

        <div className="relative">
          <button
            onClick={() => { setBell((v) => !v); setMenu(false); }}
            aria-label="Notifications"
            className="relative grid h-10 w-10 place-items-center rounded-full text-ink/80 transition hover:bg-panel"
          >
            <Bell size={20} />
            {totalUnread > 0 && (
              <span className="absolute right-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-[var(--bg)]">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>
          {bell && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setBell(false)} />
              <div className="absolute right-0 top-12 z-20 w-80 overflow-hidden rounded-3xl border border-line bg-panel shadow-2xl">
                <div className="border-b border-line px-5 py-3 font-semibold">Unread messages</div>
                <div className="max-h-96 overflow-y-auto">
                  {unreadChats.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted">You are all caught up 🎉</p>}
                  {unreadChats.slice(0, 8).map((c) => (
                    <button key={c.id} onClick={() => openChat(c.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-soft/60">
                      <Avatar name={c.title} src={c.avatarUrl} size={40} group={c.type === 'GROUP' && !c.avatarUrl} broadcast={c.type === 'CHANNEL'} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{c.title}</span>
                        <span className="block truncate text-xs text-muted">{messagePreview(c.lastMessage, meId, c.type === 'GROUP')}</span>
                      </span>
                      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-xs font-semibold text-white">{c.unread}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="relative">
          <button
            onClick={() => { setMenu((v) => !v); setBell(false); }}
            className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 transition hover:bg-panel"
            aria-label="Account menu"
          >
            <Avatar name={displayName(user)} src={user?.avatarUrl} size={40} online />
            <span className="hidden max-w-[140px] truncate text-sm font-semibold md:block">{displayName(user)}</span>
            <ChevronDown size={16} className="hidden text-muted md:block" />
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
              <div className="absolute right-0 top-12 z-20 w-56 overflow-hidden rounded-3xl border border-line bg-panel py-2 text-sm shadow-2xl">
                <div className="md:hidden">
                  {mobileNav.map(({ href, label, icon: Icon }) => (
                    <Link key={href} href={href} onClick={() => setMenu(false)} className="flex items-center gap-3 px-5 py-2.5 hover:bg-soft/60">
                      <Icon size={17} /> {label}
                    </Link>
                  ))}
                  <div className="my-1 border-t border-line" />
                </div>
                <Link href="/settings" onClick={() => setMenu(false)} className="flex items-center gap-3 px-5 py-2.5 hover:bg-soft/60">
                  <Settings size={17} /> Profile &amp; settings
                </Link>
                <button onClick={() => void logout()} className="flex w-full items-center gap-3 px-5 py-2.5 text-red-500 hover:bg-soft/60">
                  <LogOut size={17} /> Log out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
