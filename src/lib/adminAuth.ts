import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE_NAME = 'adipozhi_admin_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AdminSession {
  username: string;
  exp: number;
}

function getExpectedUsername(): string | null {
  return process.env.ADMIN_USERNAME?.trim() || null;
}

function getExpectedPassword(): string | null {
  return process.env.ADMIN_PASSWORD || null;
}

function getSigningSecret(): string {
  if (process.env.ADMIN_SESSION_SECRET) {
    return process.env.ADMIN_SESSION_SECRET;
  }
  return crypto
    .createHash('sha256')
    .update(
      `adipozhi-admin-session-key:${getExpectedUsername() ?? ''}:${getExpectedPassword() ?? ''}`
    )
    .digest('hex');
}

function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function isAdminAuthConfigured(): boolean {
  return Boolean(getExpectedUsername() && getExpectedPassword());
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUser = getExpectedUsername();
  const expectedPass = getExpectedPassword();
  if (!expectedUser || !expectedPass) return false;

  const validUser = timingSafeEqualString(
    username.trim().toLowerCase(),
    expectedUser.toLowerCase()
  );
  const validPass = timingSafeEqualString(password, expectedPass);
  return validUser && validPass;
}

export function createSessionToken(username: string): string {
  const payload: AdminSession = {
    username,
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | undefined): AdminSession | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;

  const expectedSignature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<AdminSession>;
    if (
      typeof parsed.username !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return { username: parsed.username, exp: parsed.exp };
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function getSessionCookieOptions(request: Request) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: isHttpsRequest(request),
  };
}
