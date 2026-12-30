import { NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, isHttpsRequest } from '@/lib/adminAuth';

export async function POST(request: Request) {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    secure: isHttpsRequest(request),
  });
  return response;
}
