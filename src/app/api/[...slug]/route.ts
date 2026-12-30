import { NextResponse } from 'next/server';
import {
  handleAdminImagesGet,
  handleAdminLoginPost,
  handleAdminLogoutPost,
  handleAdminMenuGet,
  handleAdminMenuPost,
  handleAdminMenuPut,
  handleAdminSessionGet,
  handleAdminUploadPost,
  handlePublicMenuGet,
  handleUploadGet,
} from '@/lib/apiHandlers';

export const dynamic = 'force-dynamic';

/** Single App Router API entrypoint to stay well within Vercel Hobby function limits. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string[] }> }
) {
  const { slug } = await context.params;
  const routeKey = slug.join('/');

  if (routeKey === 'menu') {
    return handlePublicMenuGet();
  }
  if (slug.length === 2 && slug[0] === 'uploads') {
    return handleUploadGet(slug[1]);
  }
  if (routeKey === 'admin/session') {
    return handleAdminSessionGet();
  }
  if (routeKey === 'admin/menu') {
    return handleAdminMenuGet();
  }
  if (routeKey === 'admin/images') {
    return handleAdminImagesGet();
  }

  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string[] }> }
) {
  const { slug } = await context.params;
  const routeKey = slug.join('/');

  if (routeKey === 'admin/login') {
    return handleAdminLoginPost(request);
  }
  if (routeKey === 'admin/logout') {
    return handleAdminLogoutPost(request);
  }
  if (routeKey === 'admin/menu') {
    return handleAdminMenuPost(request);
  }
  if (routeKey === 'admin/upload') {
    return handleAdminUploadPost(request);
  }

  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ slug: string[] }> }
) {
  const { slug } = await context.params;
  const routeKey = slug.join('/');

  if (routeKey === 'admin/menu') {
    return handleAdminMenuPut(request);
  }

  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}
