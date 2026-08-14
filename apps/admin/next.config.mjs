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
  async rewrites() {
    return [{ source: '/backend/:path*', destination: `${apiUrl}/:path*` }];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      ],
    }];
  },
};

export default nextConfig;
