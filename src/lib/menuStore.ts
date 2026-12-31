import 'server-only';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { BUNDLED_LIBRARY_IMAGES } from '@/data/libraryImages';
import {
  MENU_CATEGORIES,
  MENU_ITEMS,
  MenuItem,
} from '@/data/restaurantData';
import { execRedisTcpPipeline } from '@/lib/redisTcp';

export interface MenuCategory {
  id: string;
  name: string;
}

export interface MenuData {
  categories: MenuCategory[];
  items: MenuItem[];
}

export interface StoredImageAsset {
  buffer: Buffer;
  contentType: string;
}

export class StorageConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageConfigurationError';
  }
}

type RedisBackend =
  | { kind: 'rest'; url: string; token: string }
  | { kind: 'tcp'; url: string };

interface RedisCommandResponse<T = unknown> {
  result?: T;
  error?: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const MENU_STORE_PATH = path.join(DATA_DIR, 'menu-store.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const MENU_REDIS_KEY = 'adipozhi:menu:v1';
const UPLOAD_KEY_PREFIX = 'adipozhi:upload:';
const UPLOADS_INDEX_KEY = 'adipozhi:uploads:index';

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);
const VALID_BUNDLED_IMAGES = new Set<string>(BUNDLED_LIBRARY_IMAGES);
const DEFAULT_IMAGE_BY_ID = new Map<string, string>(
  MENU_ITEMS.filter((item) => item.image).map((item) => [item.id, item.image!])
);

const LEGACY_IMAGE_UPDATES: Record<string, { from: string[]; to: string }> = {
  'biriyani-tandoori': {
    from: ['/adipoo rest/Biryani/Steaming Country Chicken Biryani Feast.png'],
    to: '/menu card/tandoori-briyani.jpg',
  },
  'biriyani-grill': {
    from: ['/adipoo rest/Biryani/Dum Biryani Top Down.jpg'],
    to: '/menu card/grill-briyani.jpg',
  },
  'spc-555-chicken': {
    from: ['/adipoo rest/NON-VEG STARTERS - CHICKEN/Adipozhi Nattukozhi Chukka Feast.png'],
    to: '/menu card/555-chicken.jpg',
  },
  'spc-adipozhi-special-tikka': {
    from: ['/images/food/food10.jpg'],
    to: '/menu card/adipozhi-special-tikka.jpg',
  },
  'spc-poricha-kozhi': {
    from: ['/adipoo rest/ARABIAN STARTERS/Smoky Tandoori Chicken Feast.png'],
    to: '/menu card/adipozhi-special-poricha-kozhi.jpg',
  },
  'sha-roll': {
    from: [
      '/menu 16-21/SHAWARMA/Adipozhi Roll Shawarma Feast.jpg',
      '/menu 16-21/PAROTTA VARIETIES/Adipozhi Stuffed Chicken Parotta Feast.png',
    ],
    to: '/menu card/roll-shawarma.jpg',
  },
  'sha-plate': {
    from: ['/menu 16-21/PAROTTA VARIETIES/Golden Stuffed Flatbread with Curry.png'],
    to: '/menu card/plate-shawarma.jpg',
  },
  'juc-ginger-lemon': {
    from: ['/menu 16-21/MOJITO/Mint Lemonade Amid Roses.png'],
    to: '/menu card/ginger-lemon.jpg',
  },
  'juc-pineapple-lemon': {
    from: ['/menu 16-21/FRESH JUICE/Refreshing Pineapple Juice with Mint.png'],
    to: '/menu card/pineapple-lemon.jpg',
  },
  'ice-black-current': {
    from: ['/menu 16-21/ICE CREAMS/Vanilla Rose Dessert Showcase.png'],
    to: '/menu card/blackcurrant.webp',
  },
};

function migrateLegacyItemImages(items: MenuItem[]): MenuItem[] {
  return items.map((item) => {
    if (!item || typeof item.image !== 'string') return item;

    const legacy = LEGACY_IMAGE_UPDATES[item.id];
    if (legacy && legacy.from.includes(item.image)) {
      return { ...item, image: legacy.to };
    }

    const isBundledLocalPath =
      item.image.startsWith('/') && !item.image.startsWith('/api/uploads/');
    if (isBundledLocalPath && !VALID_BUNDLED_IMAGES.has(item.image)) {
      const fallback = DEFAULT_IMAGE_BY_ID.get(item.id);
      if (fallback) {
        return { ...item, image: fallback };
      }
    }

    return item;
  });
}
const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

const READONLY_ENV_MESSAGE =
  'Persistent storage is not configured for this Vercel deployment. Set REDIS_URL (or UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN) in Vercel Project Settings -> Environment Variables and redeploy.';

function getRedisBackend(): RedisBackend | null {
  const restCandidates: Array<[string | undefined, string | undefined]> = [
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
    [process.env.STORAGE_REST_API_URL, process.env.STORAGE_REST_API_TOKEN],
  ];

  for (const [rawUrl, rawToken] of restCandidates) {
    const url = (rawUrl ?? '').trim().replace(/\/+$/, '');
    const token = (rawToken ?? '').trim();
    if (url && token) {
      return { kind: 'rest', url, token };
    }
  }

  const tcpUrl = (process.env.REDIS_URL || process.env.KV_URL || '').trim();
  if (tcpUrl.startsWith('redis://') || tcpUrl.startsWith('rediss://')) {
    return { kind: 'tcp', url: tcpUrl };
  }

  return null;
}

export function isRedisConfigured(): boolean {
  return getRedisBackend() !== null;
}

async function runRedisCommand<T = unknown>(
  command: Array<string | number>
): Promise<T | null> {
  const backend = getRedisBackend();
  if (!backend) return null;

  if (backend.kind === 'tcp') {
    const [reply] = await execRedisTcpPipeline(backend.url, [command]);
    return (reply as T) ?? null;
  }

  const res = await fetch(backend.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${backend.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    cache: 'no-store',
  });

  const payload = (await res.json()) as RedisCommandResponse<T>;
  if (!res.ok || payload.error) {
    throw new Error(payload.error || `Redis REST request failed (${res.status}).`);
  }
  return payload.result ?? null;
}

async function runRedisPipeline(
  commands: Array<Array<string | number>>
): Promise<void> {
  const backend = getRedisBackend();
  if (!backend) return;

  if (backend.kind === 'tcp') {
    await execRedisTcpPipeline(backend.url, commands);
    return;
  }

  const res = await fetch(`${backend.url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${backend.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
    cache: 'no-store',
  });

  const results = (await res.json()) as Array<RedisCommandResponse>;
  if (!res.ok) {
    throw new Error(`Redis REST pipeline failed (${res.status}).`);
  }
  const failed = Array.isArray(results) ? results.find((r) => r?.error) : null;
  if (failed?.error) {
    throw new Error(failed.error);
  }
}

function isReadOnlyFsError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException)?.code;
  return code === 'EROFS' || code === 'EACCES' || code === 'EPERM';
}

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

function parseMenuJson(raw: string): MenuData | null {
  const parsed = JSON.parse(raw) as Partial<MenuData>;
  if (Array.isArray(parsed.categories) && Array.isArray(parsed.items)) {
    return {
      categories: normalizeCategories(parsed.categories),
      items: migrateLegacyItemImages(parsed.items),
    };
  }
  return null;
}

/** Read live menu data from configured Redis when available, else local disk or defaults. */
export async function readMenuData(): Promise<MenuData> {
  if (isRedisConfigured()) {
    try {
      const raw = await runRedisCommand<string>(['GET', MENU_REDIS_KEY]);
      if (typeof raw === 'string' && raw.length > 0) {
        const parsed = parseMenuJson(raw);
        if (parsed) return parsed;
      }
    } catch {
      // Fall back to bundled defaults so public menu rendering stays available.
    }
  }

  try {
    const raw = await fs.readFile(MENU_STORE_PATH, 'utf8');
    const parsed = parseMenuJson(raw);
    if (parsed) return parsed;
  } catch {
    // Store file does not exist yet or cannot be read; fall back to bundled defaults.
  }

  return cloneDefaults();
}

/** Persist normalized menu data to configured Redis, else local disk. */
export async function writeMenuData(data: MenuData): Promise<MenuData> {
  const normalized: MenuData = {
    categories: normalizeCategories(data.categories),
    items: data.items,
  };

  if (isRedisConfigured()) {
    await runRedisCommand(['SET', MENU_REDIS_KEY, JSON.stringify(normalized)]);
    return normalized;
  }

  if (process.env.VERCEL === '1') {
    throw new StorageConfigurationError(READONLY_ENV_MESSAGE);
  }

  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tempPath = `${MENU_STORE_PATH}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(normalized, null, 2), 'utf8');
    await fs.rename(tempPath, MENU_STORE_PATH);
    return normalized;
  } catch (err) {
    if (isReadOnlyFsError(err)) {
      throw new StorageConfigurationError(READONLY_ENV_MESSAGE);
    }
    throw err;
  }
}

/** Reset persisted menu data back to bundled restaurant defaults. */
export async function resetMenuData(): Promise<MenuData> {
  const defaults = cloneDefaults();
  return writeMenuData(defaults);
}

/** Validate an uploaded filename basename and resolve its MIME type. */
export function resolveUploadImageMeta(filename: string): {
  safeFilename: string;
  contentType: string;
} | null {
  if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes('..')) {
    return null;
  }
  const safeFilename = path.basename(filename);
  const ext = path.extname(safeFilename).toLowerCase();
  const contentType = EXT_TO_MIME[ext];
  if (!contentType) return null;
  return { safeFilename, contentType };
}

/** Persist an uploaded dish image (<= 1 MB) to configured Redis or local disk. */
export async function saveUploadedImage(
  filename: string,
  contentType: string,
  buffer: Buffer
): Promise<string> {
  const url = `/api/uploads/${filename}`;

  if (isRedisConfigured()) {
    const payload = JSON.stringify({
      mime: contentType,
      data: buffer.toString('base64'),
      size: buffer.length,
      createdAt: Date.now(),
    });
    await runRedisPipeline([
      ['SET', `${UPLOAD_KEY_PREFIX}${filename}`, payload],
      ['ZADD', UPLOADS_INDEX_KEY, String(Date.now()), filename],
    ]);
    return url;
  }

  if (process.env.VERCEL === '1') {
    throw new StorageConfigurationError(READONLY_ENV_MESSAGE);
  }

  try {
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
    await fs.writeFile(path.join(UPLOADS_DIR, filename), buffer);
    return url;
  } catch (err) {
    if (isReadOnlyFsError(err)) {
      throw new StorageConfigurationError(READONLY_ENV_MESSAGE);
    }
    throw err;
  }
}

/** Read an uploaded dish image by basename from configured Redis or local disk. */
export async function readUploadedImage(
  safeFilename: string,
  fallbackMime: string
): Promise<StoredImageAsset | null> {
  if (isRedisConfigured()) {
    try {
      const raw = await runRedisCommand<string>([
        'GET',
        `${UPLOAD_KEY_PREFIX}${safeFilename}`,
      ]);
      if (typeof raw === 'string' && raw.length > 0) {
        const parsed = JSON.parse(raw) as { mime?: string; data?: string };
        if (typeof parsed.data === 'string' && parsed.data.length > 0) {
          return {
            buffer: Buffer.from(parsed.data, 'base64'),
            contentType:
              typeof parsed.mime === 'string' && parsed.mime
                ? parsed.mime
                : fallbackMime,
          };
        }
      }
    } catch {
      return null;
    }
  }

  try {
    const buffer = await fs.readFile(path.join(UPLOADS_DIR, safeFilename));
    return { buffer, contentType: fallbackMime };
  } catch {
    return null;
  }
}

async function listLocalUploadedImages(): Promise<string[]> {
  try {
    const entries = await fs.readdir(UPLOADS_DIR, { withFileTypes: true });
    return entries
      .filter(
        (entry) =>
          entry.isFile() &&
          ALLOWED_IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())
      )
      .map((entry) => `/api/uploads/${entry.name}`)
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

/** Return uploaded image URLs and static library image paths without tracing public/ into bundles. */
export async function listAvailableImages(): Promise<{
  uploaded: string[];
  library: string[];
}> {
  let uploaded: string[] = [];

  if (isRedisConfigured()) {
    try {
      const names = await runRedisCommand<string[]>([
        'ZREVRANGE',
        UPLOADS_INDEX_KEY,
        '0',
        '199',
      ]);
      if (Array.isArray(names)) {
        uploaded = names
          .filter((name): name is string => typeof name === 'string' && name.length > 0)
          .map((name) => `/api/uploads/${name}`);
      }
    } catch {
      uploaded = [];
    }
  } else {
    uploaded = await listLocalUploadedImages();
  }

  return {
    uploaded,
    library: BUNDLED_LIBRARY_IMAGES,
  };
}
