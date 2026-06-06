import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { CookieNotice } from '@/components/layout/CookieNotice';
import { SITE_URL } from '@/lib/resolve-url';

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
    'Saç, güzellik, sağlık ve daha fazlasında online randevu al. Türkiye genelinde binlerce işletme arasından seçim yap.',
  keywords: ['randevu', 'salon', 'güzellik', 'kuaför', 'spa', 'online randevu', 'booksy'],
  openGraph: {
    type: 'website',
    locale: 'tr_TR',
    siteName: 'Randvy',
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
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
          <CookieNotice />
        </QueryProvider>
      </body>
    </html>
  );
}
