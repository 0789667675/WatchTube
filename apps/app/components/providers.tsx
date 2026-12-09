'use client';
import { Suspense, type ReactNode } from 'react';
import { AuthProvider } from '../../web/src/auth/AuthProvider';
import { ThemeProvider } from '../../web/src/components/theme/ThemeProvider';
export function Providers({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p role="status" className="p-6">Loading WatchTube…</p>}><ThemeProvider><AuthProvider>{children}</AuthProvider></ThemeProvider></Suspense>;
}
