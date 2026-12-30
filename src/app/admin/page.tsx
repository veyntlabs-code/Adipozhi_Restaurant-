import type { Metadata } from 'next';
import { getAdminSession } from '@/lib/adminAuth';
import { readMenuData } from '@/lib/menuStore';
import { AdminClient } from '@/components/admin/AdminClient';

export const metadata: Metadata = {
  title: 'Menu Admin | Adipozhi Family Restaurant',
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await getAdminSession();
  const initialMenu = session ? await readMenuData() : null;

  return (
    <AdminClient
      initialAuthenticated={Boolean(session)}
      initialUsername={session?.username ?? ''}
      initialMenu={initialMenu}
    />
  );
}
