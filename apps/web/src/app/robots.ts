import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/resolve-url';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Özel / işlemsel / kimlik sayfaları indekslenmesin (thin + tekrar içerik).
        disallow: [
          '/business-panel/',
          '/account/',
          '/book/',
          '/login',
          '/register',
          '/register-business',
          '/change-password',
          '/forgot-password',
          '/reset-password',
          '/verify-email',
          '/api/',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
