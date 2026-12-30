import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getAdminSession } from '@/lib/adminAuth';
import {
  MenuCategory,
  readMenuData,
  resetMenuData,
  writeMenuData,
} from '@/lib/menuStore';
import type { MenuItem, PriceVariant } from '@/data/restaurantData';

export const dynamic = 'force-dynamic';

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

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const data = await readMenuData();
  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function PUT(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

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

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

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
