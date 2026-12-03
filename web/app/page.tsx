'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChatPane } from '@/components/ChatPane';
import { Login } from '@/components/Login';
import { Sidebar } from '@/components/Sidebar';
import { get, getTokens, onTokensChange } from '@/lib/api';
import { openChat, start, stop, useStore } from '@/lib/store';
import type { User } from '@/lib/types';

const tokenSnapshot = () => getTokens()?.access ?? '';

export default function Home() {
  const access = useSyncExternalStore(onTokensChange, tokenSnapshot, () => '');
  const [ready, setReady] = useState(false);
  const [showChat, setShowChat] = useState(false); // phones: list or chat, not both
  const s = useStore();

  useEffect(() => setReady(true), []);

  // logged in: load who I am and open the live connection. Logged out: close everything.
  useEffect(() => {
    if (!ready) return;
    if (!access) { stop(); return; }
    let cancelled = false;
    get<{ user: User }>('/users/me').then((r) => { if (!cancelled) start(r.user); }).catch(() => {});
    return () => { cancelled = true; };
  }, [access, ready]);

  if (!ready) return null;
  if (!access) return <Login />;
  if (!s.me) return <div className="boot">Loading…</div>;

  return (
    <main className={`app ${showChat ? 'show-chat' : ''}`}>
      <Sidebar onOpen={() => setShowChat(true)} />
      <ChatPane onBack={() => { setShowChat(false); void openChat(null); }} />
    </main>
  );
}
