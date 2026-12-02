'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { DownloadBanner } from '@/components/DownloadApp';
import CallOverlay from '@/components/CallOverlay';
import RealtimeBridge from '@/components/RealtimeBridge';
import Sidebar from '@/components/Sidebar';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/lib/auth-store';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const token = useAuth((s) => s.accessToken);
  const user = useAuth((s) => s.user);
  const [ready, setReady] = useState(false);

  useEffect(() => setReady(true), []);

  useEffect(() => {
    if (!ready) return;
    if (!token) router.replace(pathname.startsWith('/join/') ? `/login?next=${encodeURIComponent(pathname)}` : '/login');
    else if (user && !user.name) router.replace('/setup'); // first login: pick a name first
  }, [ready, token, user, router, pathname]);

  if (!ready || !token || !user?.name) return null;

  return (
    <div className="flex h-dvh overflow-hidden">
      <RealtimeBridge />
      <CallOverlay />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <DownloadBanner />
        <TopBar />
        <main className="min-h-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
