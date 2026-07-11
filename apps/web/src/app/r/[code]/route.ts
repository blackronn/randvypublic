import { NextRequest, NextResponse } from 'next/server';
import { API_URL } from '@/lib/resolve-url';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  try {
    const response = await fetch(
      `${API_URL}/api/booking-links/${encodeURIComponent(params.code)}/resolve`,
      { cache: 'no-store' },
    );
    if (response.ok) {
      const json = (await response.json()) as { data?: { target?: string } };
      if (json.data?.target) return NextResponse.redirect(new URL(json.data.target, req.url), 302);
    }
  } catch {
    // Geçersiz veya erişilemeyen link güvenli hata sayfasına düşer.
  }
  return NextResponse.redirect(new URL('/yakinda', req.url), 302);
}
