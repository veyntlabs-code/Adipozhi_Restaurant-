import 'server-only';
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import type { MenuItem, PriceVariant } from '@/data/restaurantData';
import {
  ADMIN_COOKIE_NAME,
  createSessionToken,
  getAdminSession,
  getSessionCookieOptions,
  isAdminAuthConfigured,
  isHttpsRequest,
  verifyAdminCredentials,
} from '@/lib/adminAuth';
import {
  listAvailableImages,
  MenuCategory,
  readMenuData,
  resetMenuData,
  UPLOADS_DIR,
  writeMenuData,
} from '@/lib/menuStore';

export const MAX_IMAGE_BYTES = 1 * 1024 * 1024; // 1 MB

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
};

async function requireAdminSession() {
  const session = await getAdminSession();
  if (!session) {
    return {
      session: null,
      unauthorized: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }
  return { session, unauthorized: null };
}

function sanitizeVariant(raw: unknown): PriceVariant | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  const label = typeof v.label === 'string' ? v.label.trim() : '';
  if (!label) return null;
  if (typeof v.price === 'number' && Number.isFinite(v.price) && v.price >= 0) {
    return { label, price: v.price };
  }
  if (typeof v.price === 'string' && v.price.trim()) {
    const numeric = Number(v.price);
    return {
      label,
      price: Number.isFinite(numeric) && numeric >= 0 ? numeric : v.price.trim(),
    };
  }
  return null;
}

function sanitizeMenuItem(raw: unknown, validCategories: Set<string>): MenuItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  const category = typeof obj.category === 'string' ? obj.category.trim() : '';
  if (!id || !name || !category || !validCategories.has(category)) return null;

  const isSeasonalPrice = Boolean(obj.isSeasonalPrice);
  const parsedPrice = typeof obj.price === 'number' ? obj.price : Number(obj.price ?? 0);
  const price =
    isSeasonalPrice || !Number.isFinite(parsedPrice) || parsedPrice < 0
      ? 0
      : Math.round(parsedPrice * 100) / 100;

  const priceVariants = Array.isArray(obj.priceVariants)
    ? obj.priceVariants.map(sanitizeVariant).filter((v): v is PriceVariant => v !== null)
    : undefined;

  const item: MenuItem = {
    id,
    name,
    category,
    price,
    description: typeof obj.description === 'string' ? obj.description.trim() : '',
    isVeg: Boolean(obj.isVeg),
  };

  if (typeof obj.priceDisplay === 'string' && obj.priceDisplay.trim()) {
    item.priceDisplay = obj.priceDisplay.trim();
  }
  if (priceVariants && priceVariants.length > 0) {
    item.priceVariants = priceVariants;
  }
  if (typeof obj.image === 'string' && obj.image.trim()) {
    item.image = obj.image.trim();
  }
  if (Array.isArray(obj.tags)) {
    const cleanTags = obj.tags
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.trim())
      .filter(Boolean);
    if (cleanTags.length > 0) {
      item.tags = cleanTags;
    }
  }
  if (typeof obj.portion === 'string' && obj.portion.trim()) {
    item.portion = obj.portion.trim();
  }
  if (typeof obj.specialOffer === 'string' && obj.specialOffer.trim()) {
    item.specialOffer = obj.specialOffer.trim();
  }
  if (obj.isParcelOnly) {
    item.isParcelOnly = true;
  }
  if (isSeasonalPrice) {
    item.isSeasonalPrice = true;
    item.priceDisplay = item.priceDisplay || 'Seasonal Price';
  }
  if (obj.subCategory === 'Veg' || obj.subCategory === 'Non-Veg') {
    item.subCategory = obj.subCategory;
  }

  return item;
}

function detectImageTypeByMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;

  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return 'image/gif';
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') {
      return 'image/avif';
    }
  }

  return null;
}

/** Return the public menu categories and items without caching. */
export async function handlePublicMenuGet() {
  const data = await readMenuData();
  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** Serve a previously uploaded image file by validated basename. */
export async function handleUploadGet(filename: string) {
  if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes('..')) {
    return new Response('Invalid filename', { status: 400 });
  }

  const ext = path.extname(filename).toLowerCase();
  const contentType = EXT_TO_MIME[ext];
  if (!contentType) {
    return new Response('Unsupported file type', { status: 400 });
  }

  const filePath = path.join(UPLOADS_DIR, path.basename(filename));
  try {
    const data = await fs.readFile(filePath);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(data.length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

/** Report the current admin authentication status. */
export async function handleAdminSessionGet() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }
  return NextResponse.json({
    authenticated: true,
    username: session.username,
  });
}

/** List uploaded and bundled menu images for authenticated admins. */
export async function handleAdminImagesGet() {
  const { unauthorized } = await requireAdminSession();
  if (unauthorized) return unauthorized;

  const images = await listAvailableImages();
  return NextResponse.json(images, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** Read full menu data for authenticated admins. */
export async function handleAdminMenuGet() {
  const { unauthorized } = await requireAdminSession();
  if (unauthorized) return unauthorized;

  const data = await readMenuData();
  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** Authenticate an admin user and set the signed session cookie. */
export async function handleAdminLoginPost(request: Request) {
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

/** Clear the admin session cookie. */
export async function handleAdminLogoutPost(request: Request) {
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

/** Save sanitized categories and menu items for authenticated admins. */
export async function handleAdminMenuPut(request: Request) {
  const { unauthorized } = await requireAdminSession();
  if (unauthorized) return unauthorized;

  try {
    const body = (await request.json()) as {
      categories?: unknown;
      items?: unknown;
    };

    if (!Array.isArray(body.categories) || !Array.isArray(body.items)) {
      return NextResponse.json(
        { error: 'Both categories and items arrays are required.' },
        { status: 400 }
      );
    }

    const categories: MenuCategory[] = [];
    const seenCatIds = new Set<string>();
    for (const rawCat of body.categories) {
      if (!rawCat || typeof rawCat !== 'object') continue;
      const cat = rawCat as Record<string, unknown>;
      const id = typeof cat.id === 'string' ? cat.id.trim() : '';
      const name = typeof cat.name === 'string' ? cat.name.trim() : '';
      if (!id || id === 'all' || !name || seenCatIds.has(id)) continue;
      seenCatIds.add(id);
      categories.push({ id, name });
    }

    if (categories.length === 0) {
      return NextResponse.json(
        { error: 'At least one menu category is required.' },
        { status: 400 }
      );
    }

    const items: MenuItem[] = [];
    const seenItemIds = new Set<string>();
    for (const rawItem of body.items) {
      const clean = sanitizeMenuItem(rawItem, seenCatIds);
      if (!clean) {
        return NextResponse.json(
          { error: 'One or more menu items contain invalid fields or unknown categories.' },
          { status: 400 }
        );
      }
      if (seenItemIds.has(clean.id)) {
        return NextResponse.json(
          { error: `Duplicate item id detected: ${clean.id}` },
          { status: 400 }
        );
      }
      seenItemIds.add(clean.id);
      items.push(clean);
    }

    const saved = await writeMenuData({ categories, items });
    revalidatePath('/menus/regular');
    revalidatePath('/');
    return NextResponse.json(saved);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM') {
      return NextResponse.json(
        {
          error:
            'Storage directory is read-only in this deployment environment. Menu edits require a writable Node.js filesystem.',
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: 'Failed to save menu changes.' },
      { status: 500 }
    );
  }
}

/** Handle admin menu actions such as resetting to bundled defaults. */
export async function handleAdminMenuPost(request: Request) {
  const { unauthorized } = await requireAdminSession();
  if (unauthorized) return unauthorized;

  try {
    const body = (await request.json()) as { action?: string };
    if (body.action !== 'reset') {
      return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
    }
    const reset = await resetMenuData();
    revalidatePath('/menus/regular');
    revalidatePath('/');
    return NextResponse.json(reset);
  } catch {
    return NextResponse.json(
      { error: 'Failed to reset menu.' },
      { status: 500 }
    );
  }
}

/** Validate and persist an uploaded dish image (1 MB max) for authenticated admins. */
export async function handleAdminUploadPost(request: Request) {
  const { unauthorized } = await requireAdminSession();
  if (unauthorized) return unauthorized;

  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Please select an image file to upload.' },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: 'Uploaded image file is empty.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(2);
      return NextResponse.json(
        { error: `Image exceeds the 1 MB limit (${mb} MB uploaded).` },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Image exceeds the 1 MB limit.' },
        { status: 413 }
      );
    }

    const detectedMime = detectImageTypeByMagicBytes(buffer);
    if (!detectedMime || !MIME_TO_EXT[detectedMime]) {
      return NextResponse.json(
        { error: 'Unsupported file format. Allowed formats: JPG, PNG, WebP, GIF, AVIF.' },
        { status: 400 }
      );
    }

    const rawBase = path.basename(file.name, path.extname(file.name));
    const safeBase =
      rawBase
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'dish';

    const uniqueSuffix = crypto.randomBytes(4).toString('hex');
    const filename = `${Date.now()}-${uniqueSuffix}-${safeBase}${MIME_TO_EXT[detectedMime]}`;

    await fs.mkdir(UPLOADS_DIR, { recursive: true });
    await fs.writeFile(path.join(UPLOADS_DIR, filename), buffer);

    return NextResponse.json({
      url: `/api/uploads/${filename}`,
      filename,
      size: buffer.length,
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM') {
      return NextResponse.json(
        {
          error:
            'Upload directory is read-only in this deployment environment.',
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: 'Failed to upload image.' },
      { status: 500 }
    );
  }
}
