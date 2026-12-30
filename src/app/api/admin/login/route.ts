import { NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  createSessionToken,
  getSessionCookieOptions,
  isAdminAuthConfigured,
  verifyAdminCredentials,
} from '@/lib/adminAuth';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      username?: unknown;
      password?: unknown;
    };
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username.trim() || !password) {
      return NextResponse.json(
        { error: 'Username and password are required.' },
        { status: 400 }
      );
    }

    if (!isAdminAuthConfigured()) {
      return NextResponse.json(
        { error: 'Admin credentials are not configured on the server.' },
        { status: 500 }
      );
    }

    if (!verifyAdminCredentials(username, password)) {
      return NextResponse.json(
        { error: 'Invalid admin ID or password.' },
        { status: 401 }
      );
    }

    const cleanUsername = username.trim();
    const token = createSessionToken(cleanUsername);
    const response = NextResponse.json({
      ok: true,
      username: cleanUsername,
    });
    response.cookies.set(ADMIN_COOKIE_NAME, token, getSessionCookieOptions(request));
    return response;
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body.' },
      { status: 400 }
    );
  }
}
