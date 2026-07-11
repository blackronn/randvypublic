const R2_IMAGE_HOST = 'pub-840686c5749c4f27bc453384ff3aeebb.r2.dev';

export function proxyRandvyR2Image(
  url: string,
  siteUrl = process.env.EXPO_PUBLIC_SITE_URL ?? 'https://randvy.com',
): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === R2_IMAGE_HOST) {
      return `${siteUrl.replace(/\/+$/, '')}/api/media${parsed.pathname}`;
    }
  } catch {
    return url;
  }
  return url;
}
