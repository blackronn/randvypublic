import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { CookieNotice } from '@/components/layout/CookieNotice';
import { SITE_URL } from '@/lib/resolve-url';
import { JsonLd } from '@/components/seo/JsonLd';
import { organizationJsonLd, websiteJsonLd } from '@/lib/seo';
import { PreferencesProvider } from '@/components/providers/PreferencesProvider';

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
  const preferenceScript = `(function(){try{var t=localStorage.getItem('randvy.theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme:dark)').matches);document.documentElement.classList.toggle('dark',d);document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=d?'dark':'light';var l=localStorage.getItem('randvy.locale')||((navigator.language||'tr').toLowerCase().startsWith('en')?'en':'tr');document.documentElement.lang=l;}catch(e){}})()`;
  return (
    <html lang="tr" className={jakarta.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: preferenceScript }} /></head>
      <body>
        <JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />
        <PreferencesProvider><QueryProvider>
          <AuthProvider>{children}</AuthProvider><CookieNotice />
        </QueryProvider></PreferencesProvider>
      </body>
    </html>
  );
}
