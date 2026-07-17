import { NextResponse } from 'next/server';

const R2_ORIGIN = 'https://pub-840686c5749c4f27bc453384ff3aeebb.r2.dev';
const IMAGE_OVERRIDES: Record<string, string> = {
  kuafor: 'https://images.pexels.com/photos/7755513/pexels-photo-7755513.jpeg?cs=srgb&dl=pexels-rdne-7755513.jpg&fm=jpg',
  'tirnak-bakimi': 'https://images.pexels.com/photos/7446914/pexels-photo-7446914.jpeg?cs=srgb&dl=pexels-gustavo-fring-7446914.jpg&fm=jpg',
};
const CATEGORY_LABELS: Record<string, string> = {
  kuafor: 'Kuafor',
  'guzellik-merkezi': 'Guzellik',
  'masaj-spa': 'Masaj & Spa',
  'tirnak-bakimi': 'Tirnak',
  'erkek-berberi': 'Berber',
  disci: 'Disci',
  kisiselantrenor: 'Antrenor',
  petkuafor: 'Pet Kuafor',
  spa: 'Spa',
};
const ALLOWED_SLUGS = new Set([
  'kuafor',
  'guzellik-merkezi',
  'masaj-spa',
  'tirnak-bakimi',
  'erkek-berberi',
  'disci',
  'kisiselantrenor',
  'petkuafor',
  'spa',
]);

function fallbackImage(slug: string) {
  const label = CATEGORY_LABELS[slug] ?? 'Randvy';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420" role="img" aria-label="${label}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ecfdf5"/>
      <stop offset="0.58" stop-color="#d1fae5"/>
      <stop offset="1" stop-color="#a7f3d0"/>
    </linearGradient>
  </defs>
  <rect width="640" height="420" fill="url(#bg)"/>
  <circle cx="508" cy="82" r="110" fill="#10b981" opacity=".16"/>
  <circle cx="118" cy="362" r="132" fill="#059669" opacity=".12"/>
  <rect x="74" y="94" width="492" height="232" rx="36" fill="#ffffff" opacity=".72"/>
  <text x="320" y="206" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="42" font-weight="800" fill="#065f46">${label}</text>
  <text x="320" y="252" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="600" fill="#047857">Randvy</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}

export async function GET(
  _request: Request,
  { params }: { params: { slug: string } },
) {
  if (!ALLOWED_SLUGS.has(params.slug)) {
    return NextResponse.json({ message: 'Gorsel bulunamadi' }, { status: 404 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(
      IMAGE_OVERRIDES[params.slug] ?? `${R2_ORIGIN}/categories/${encodeURIComponent(params.slug)}.jpg`,
      { next: { revalidate: 86400 } },
    );
  } catch {
    return fallbackImage(params.slug);
  }

  if (!upstream.ok || !upstream.body) {
    return fallbackImage(params.slug);
  }

  return new NextResponse(upstream.body, {
    headers: {
      'Content-Type': upstream.headers.get('content-type') ?? 'image/jpeg',
      'Cache-Control': 'public, max-age=86400, s-maxage=31536000, immutable',
    },
  });
}
