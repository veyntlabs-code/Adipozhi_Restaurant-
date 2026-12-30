import 'server-only';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  MENU_CATEGORIES,
  MENU_ITEMS,
  MenuItem,
} from '@/data/restaurantData';

export interface MenuCategory {
  id: string;
  name: string;
}

export interface MenuData {
  categories: MenuCategory[];
  items: MenuItem[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const MENU_STORE_PATH = path.join(DATA_DIR, 'menu-store.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const PUBLIC_IMAGE_ROOTS = [
  'adipoo rest',
  'Chettinadu Masalas',
  'menu 16-21',
  'nwwwww',
  path.join('images', 'food'),
];

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);

function cloneDefaults(): MenuData {
  return {
    categories: MENU_CATEGORIES.map((c) => ({ ...c })),
    items: MENU_ITEMS.map((item) => ({
      ...item,
      tags: item.tags ? [...item.tags] : undefined,
      priceVariants: item.priceVariants
        ? item.priceVariants.map((v) => ({ ...v }))
        : undefined,
    })),
  };
}

function normalizeCategories(categories: MenuCategory[]): MenuCategory[] {
  const nonAll = categories
    .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && c.id !== 'all')
    .map((c) => ({
      id: c.id.trim(),
      name: c.name.trim(),
    }))
    .filter((c) => c.id.length > 0 && c.name.length > 0);

  return [
    { id: 'all', name: `All Dishes (${nonAll.length} Categories)` },
    ...nonAll,
  ];
}

export async function readMenuData(): Promise<MenuData> {
  try {
    const raw = await fs.readFile(MENU_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<MenuData>;
    if (Array.isArray(parsed.categories) && Array.isArray(parsed.items)) {
      return {
        categories: normalizeCategories(parsed.categories),
        items: parsed.items,
      };
    }
  } catch {
    // Store file does not exist yet or cannot be read; fall back to bundled defaults.
  }
  return cloneDefaults();
}

export async function writeMenuData(data: MenuData): Promise<MenuData> {
  const normalized: MenuData = {
    categories: normalizeCategories(data.categories),
    items: data.items,
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempPath = `${MENU_STORE_PATH}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(normalized, null, 2), 'utf8');
  await fs.rename(tempPath, MENU_STORE_PATH);
  return normalized;
}

export async function resetMenuData(): Promise<MenuData> {
  const defaults = cloneDefaults();
  return writeMenuData(defaults);
}

async function walkImages(absDir: string, urlPrefix: string, results: string[]) {
  try {
    const entries = await fs.readdir(absDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(absDir, entry.name);
      const nextUrl = `${urlPrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        await walkImages(fullPath, nextUrl, results);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (ALLOWED_IMAGE_EXTS.has(ext)) {
          results.push(nextUrl);
        }
      }
    }
  } catch {
    // Directory may not exist yet; skip safely.
  }
}

export async function listAvailableImages(): Promise<{
  uploaded: string[];
  library: string[];
}> {
  const uploaded: string[] = [];
  const library: string[] = [];

  await walkImages(UPLOADS_DIR, '/api/uploads', uploaded);

  const publicRoot = path.join(process.cwd(), 'public');
  for (const relDir of PUBLIC_IMAGE_ROOTS) {
    const urlPrefix = '/' + relDir.split(path.sep).join('/');
    await walkImages(path.join(publicRoot, relDir), urlPrefix, library);
  }

  uploaded.sort().reverse();
  library.sort();
  return { uploaded, library };
}
