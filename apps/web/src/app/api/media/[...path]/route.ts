import { NextResponse } from 'next/server';
import { getR2ObjectUrl } from '@/lib/media-proxy';

export const dynamic = 'force-dynamic';

function fallbackImage() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420" role="img" aria-label="Randvy">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f8fafc"/>
      <stop offset="1" stop-color="#d1fae5"/>
    </linearGradient>
  </defs>
  <rect width="640" height="420" fill="url(#bg)"/>
  <circle cx="506" cy="88" r="116" fill="#10b981" opacity=".14"/>
  <circle cx="126" cy="342" r="142" fill="#047857" opacity=".10"/>
  <rect x="88" y="112" width="464" height="196" rx="32" fill="#ffffff" opacity=".76"/>
  <text x="320" y="210" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="44" font-weight="800" fill="#065f46">Randvy</text>
  <text x="320" y="252" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="600" fill="#047857">Gorsel hazirlaniyor</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  const rawSourceUrl = getR2ObjectUrl(path);
  const cacheVersion = new URL(request.url).searchParams.get('v');
  const sourceUrl = rawSourceUrl && cacheVersion
    ? `${rawSourceUrl}?v=${encodeURIComponent(cacheVersion)}`
    : rawSourceUrl;
  if (!sourceUrl) {
    return NextResponse.json({ message: 'Gorsel bulunamadi' }, { status: 404 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(sourceUrl, { next: { revalidate: 3600 } });
  } catch {
    return fallbackImage();
  }

  const contentType = upstream.headers.get('content-type') ?? '';
  if (!upstream.ok || !upstream.body || !contentType.startsWith('image/')) {
    return fallbackImage();
  }

  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    'X-Content-Type-Options': 'nosniff',
  });
  const etag = upstream.headers.get('etag');
  const lastModified = upstream.headers.get('last-modified');
  if (etag) headers.set('ETag', etag);
  if (lastModified) headers.set('Last-Modified', lastModified);

  return new NextResponse(upstream.body, { headers });
}
