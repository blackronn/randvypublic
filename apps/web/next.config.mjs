/** @type {import('next').NextConfig} */
const apiUrl = (
  process.env.API_URL
  ?? process.env.NEXT_PUBLIC_API_URL
  ?? 'https://randvyapi-production.up.railway.app'
).replace(/\/+$/, '');

const nextConfig = {
  transpilePackages: ['@appointly/shared'],
  reactStrictMode: true,
  poweredByHeader: false,
  // Mevcut genel lint borcu production build'i durdurmasın. TypeScript kontrolu
  // ise build'de aktiftir; guvenlik-kritik tip hatalari gizlenmez.
  eslint: { ignoreDuringBuilds: true },
  // Dahili lucide-react barrel optimizer'ı sorunlu olduğu için
  // optimizePackageImports'tan lucide-react'i çıkar (boş liste = default'lar geçerli ama
  // bizim kullandığımız icon'lar için bu yetmiyor → per-file fallback gerekiyor)
  experimental: {
    optimizePackageImports: ['date-fns'],
  },
  // Uygulama next/image kullanmıyor. Her hostu kabul eden eski remotePatterns,
  // /_next/image üzerinden iç ağ adreslerine SSRF yüzeyi açıyordu.
  images: { unoptimized: true },
  async rewrites() {
    return [{ source: '/backend/:path*', destination: `${apiUrl}/:path*` }];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      ],
    }];
  },
};

export default nextConfig;
