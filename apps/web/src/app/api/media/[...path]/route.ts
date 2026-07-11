import { NextResponse } from 'next/server';
import { getR2ObjectUrl } from '@/lib/media-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: { path: string[] } },
) {
  const sourceUrl = getR2ObjectUrl(params.path);
  if (!sourceUrl) {
    return NextResponse.json({ message: 'Görsel bulunamadı' }, { status: 404 });
  }

  const upstream = await fetch(sourceUrl, { next: { revalidate: 86400 } });
  const contentType = upstream.headers.get('content-type') ?? '';
  if (!upstream.ok || !upstream.body || !contentType.startsWith('image/')) {
    return NextResponse.json({ message: 'Görsel yüklenemedi' }, { status: 502 });
  }

  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=86400, s-maxage=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  const etag = upstream.headers.get('etag');
  const lastModified = upstream.headers.get('last-modified');
  if (etag) headers.set('ETag', etag);
  if (lastModified) headers.set('Last-Modified', lastModified);

  return new NextResponse(upstream.body, { headers });
}
