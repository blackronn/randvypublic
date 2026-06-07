import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { CookieNotice } from '@/components/layout/CookieNotice';
import { SITE_URL } from '@/lib/resolve-url';
import { JsonLd } from '@/components/seo/JsonLd';
import { organizationJsonLd, websiteJsonLd } from '@/lib/seo';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Randvy — Online Randevu Platformu',
    template: '%s | Randvy',
  },
  description:
    'Kuaför, berber, güzellik merkezi, masaj ve tırnak için online randevu al. Türkiye genelinde binlerce işletme, gerçek yorumlar ve uygun saatler tek platformda — anında ve ücretsiz.',
  keywords: [
    'online randevu',
    'kuaför randevu',
    'berber randevu',
    'güzellik merkezi randevu',
    'masaj randevu',
    'tırnak bakımı randevu',
    'randevu sistemi',
    'salon randevu',
  ],
  applicationName: 'Randvy',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'tr_TR',
    siteName: 'Randvy',
    url: SITE_URL,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Randvy — Online Randevu Platformu',
    description:
      'Kuaför, berber, güzellik merkezi, masaj ve tırnak için online randevu al. Binlerce işletme tek platformda.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0c8a5c',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={jakarta.variable}>
      <body>
        <JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
          <CookieNotice />
        </QueryProvider>
      </body>
    </html>
  );
}
