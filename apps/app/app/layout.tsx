import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../styles.css';
import { Providers } from '../components/providers';
export const metadata: Metadata = { title: { default: 'WatchTube', template: '%s · WatchTube' }, description: 'Watch videos and manage your WatchTube channel.', icons: { icon: '/watchtube-favicon.svg' } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#000000' };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className="dark" data-theme="dark" suppressHydrationWarning><body><Providers>{children}</Providers></body></html>;
}
