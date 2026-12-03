'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// The app lives under /chats. Not logged in? The (main) layout sends the person to /login.
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/chats');
  }, [router]);
  return null;
}