import { NextRequest, NextResponse } from 'next/server';
import { API_URL } from '@/lib/resolve-url';

// Afişteki 2. QR buraya basılır: randvy.com/q/017/puanla
// Hedef işletmenin Google yorum linkidir (admin panelde girilir). Link sonradan
// değişse bile baskı bozulmaz — QR kalıcı adrese basılır, yönlendirme DB'den gelir.
// Link girilmemişse salon sayfasına, atanmamış/bilinmeyen kodda "yakında"ya düşer.
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  let target: string | null = null;
  try {
    const res = await fetch(`${API_URL}/api/qr/${encodeURIComponent(params.code)}/review-scan`, {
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
  // Google yorum linki mutlak URL'dir; iç hedefler (salon/yakında) origin'de kalır.
  const dest =
    target && /^https?:\/\//i.test(target) ? target : new URL(target ?? '/yakinda', req.url);
  return NextResponse.redirect(dest, 302);
}
