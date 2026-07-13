import { NextResponse } from 'next/server';

const R2_ORIGIN = 'https://pub-840686c5749c4f27bc453384ff3aeebb.r2.dev';
const IMAGE_OVERRIDES: Record<string, string> = {
  kuafor: 'https://images.pexels.com/photos/7755513/pexels-photo-7755513.jpeg?cs=srgb&dl=pexels-rdne-7755513.jpg&fm=jpg',
  'tirnak-bakimi': 'https://images.pexels.com/photos/7446914/pexels-photo-7446914.jpeg?cs=srgb&dl=pexels-gustavo-fring-7446914.jpg&fm=jpg',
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

export async function GET(
  _request: Request,
  { params }: { params: { slug: string } },
) {
  if (!ALLOWED_SLUGS.has(params.slug)) {
    return NextResponse.json({ message: 'Görsel bulunamadı' }, { status: 404 });
  }

  const upstream = await fetch(
    IMAGE_OVERRIDES[params.slug] ?? `${R2_ORIGIN}/categories/${encodeURIComponent(params.slug)}.jpg`,
    { next: { revalidate: 86400 } },
  );

  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ message: 'Görsel yüklenemedi' }, { status: 502 });
  }

  return new NextResponse(upstream.body, {
    headers: {
      'Content-Type': upstream.headers.get('content-type') ?? 'image/jpeg',
      'Cache-Control': 'public, max-age=86400, s-maxage=31536000, immutable',
    },
  });
}
