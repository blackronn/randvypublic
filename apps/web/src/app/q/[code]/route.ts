import { NextRequest, NextResponse } from 'next/server';
import { API_URL } from '@/lib/resolve-url';

// Baskılı QR'lar buraya gelir: randvy.com/q/017
// API'de okutma loglanır ve hedef alınır; atanmamış/bilinmeyen kod veya API
// hatasında "yakında" sayfasına düşer — basılı QR asla kırık link göstermez.
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let target: string | null = null;
  try {
    const res = await fetch(`${API_URL}/api/qr/${encodeURIComponent(code)}/scan`, {
      cache: 'no-store',
      headers: { 'user-agent': req.headers.get('user-agent') ?? '' },
    });
    if (res.ok) {
      const json = (await res.json()) as { data?: { target?: string | null } };
      target = json.data?.target ?? null;
    }
  } catch {
    // API'ye ulaşılamadı — yakında sayfasına düş
  }
  // İsteğin kendi origin'i üzerinden yönlendir — lokalde localhost'ta kalır,
  // canlıda randvy.com'da kalır (SITE_URL kullanma: lokal testi canlıya fırlatır).
  return NextResponse.redirect(new URL(target ?? '/yakinda', req.url), 302);
}
