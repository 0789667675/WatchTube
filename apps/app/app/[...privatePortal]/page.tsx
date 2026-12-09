import { notFound } from 'next/navigation';
import { resolvePrivatePortal } from '@/server/private-portals';
import { PrivatePortal } from '@/components/private-portal';
export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ privatePortal: string[] }> }) {
  const { privatePortal } = await params;
  const kind = resolvePrivatePortal(`/${privatePortal.join('/')}`);
  if (!kind) notFound();
  return <PrivatePortal kind={kind} />;
}
