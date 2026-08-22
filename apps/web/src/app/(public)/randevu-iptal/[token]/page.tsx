import type { Metadata } from 'next';
import { CancelLinkClient } from './CancelLinkClient';

// Token'lı kişisel sayfa: arama motorlarına kapalı, her istekte taze.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Randevu İptali | Randvy',
  robots: { index: false, follow: false, nocache: true },
};

interface PageProps {
  params: Promise<{ token: string }>;
}

/**
 * Meta sablonunun dinamik URL butonunda yer tutucu yanlis girilirse (buton
 * adresine "{{1}}" metni elle yazilirsa) Meta token'i o metnin ARKASINA ekler
 * ve sayfaya "{{1}}eyJ..." gelir. Token'in kendisi gecerli; bas kismi
 * temizlemek yeterli. Hem ham hem yuzde-kodlu bicim ele alinir.
 */
function normalizeToken(raw: string): string {
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    // Kodlanmamis deger: oldugu gibi devam.
  }
  return value.replace(/^(\{\{\d+\}\})+/, '').trim();
}

export default async function CancelAppointmentPage({ params }: PageProps): Promise<React.JSX.Element> {
  const { token } = await params;
  return <CancelLinkClient token={normalizeToken(token)} />;
}
