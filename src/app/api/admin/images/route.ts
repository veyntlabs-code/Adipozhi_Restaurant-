import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/adminAuth';
import { listAvailableImages } from '@/lib/menuStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const images = await listAvailableImages();
  return NextResponse.json(images, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
