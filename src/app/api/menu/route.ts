import { NextResponse } from 'next/server';
import { readMenuData } from '@/lib/menuStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  const data = await readMenuData();
  return NextResponse.json(data, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
