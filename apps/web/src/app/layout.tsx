import type { Metadata, Viewport } from 'next';
import { Hanken_Grotesk } from 'next/font/google';
import './globals.css';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { SITE_URL } from '@/lib/resolve-url';

const hanken = Hanken_Grotesk({
  subsets: ['latin'],
  variable: '--font-hanken',
  display: 'swap',
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Appointly — Online Randevu Platformu',
    template: '%s | Appointly',
  },
  description:
    'Saç, güzellik, sağlık ve daha fazlasında online randevu al. Türkiye genelinde binlerce işletme arasından seçim yap.',
  keywords: ['randevu', 'salon', 'güzellik', 'kuaför', 'spa', 'online randevu', 'booksy'],
  openGraph: {
    type: 'website',
    locale: 'tr_TR',
    siteName: 'Appointly',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#00535b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={hanken.variable}>
      <body>
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
