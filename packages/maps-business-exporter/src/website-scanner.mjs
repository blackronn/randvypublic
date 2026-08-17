const APPOINTMENT_PLATFORMS = [
  ['Randvy', /(^|\.)randvy\.(com|app)$/i],
  ['Fresha', /(^|\.)fresha\.com$/i],
  ['Booksy', /(^|\.)booksy\.com$/i],
  ['Treatwell', /(^|\.)treatwell\./i],
  ['Salonized', /(^|\.)salonized\.com$/i],
  ['SimplyBook.me', /(^|\.)simplybook\.(me|it)$/i],
  ['Setmore', /(^|\.)setmore\.com$/i],
  ['Calendly', /(^|\.)calendly\.com$/i],
  ['EasyWeek', /(^|\.)easyweek\.(io|app)$/i],
  ['Reservio', /(^|\.)reservio\.com$/i],
  ['Mindbody', /(^|\.)mindbodyonline\.com$/i],
  ['Vagaro', /(^|\.)vagaro\.com$/i],
  ['Salonkee', /(^|\.)salonkee\./i],
  ['Kolay Randevu', /(^|\.)kolayrandevu\.com$/i],
  ['Randevuvar', /(^|\.)randevuvar\.com$/i],
];

const APPOINTMENT_PATH =
  /\/(randevu|rezervasyon|booking|book-now|book_online|appointment|appointments)(\/|\?|#|$)/i;
const RELEVANT_INTERNAL_PATH =
  /(iletisim|contact|randevu|rezervasyon|booking|appointment|link|bio)/i;

function decodeHtml(value) {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&#x2F;/gi, '/')
    .replace(/&#47;/g, '/')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

function safeUrl(value, baseUrl) {
  try {
    const url = new URL(decodeHtml(value), baseUrl);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (/^(localhost|127\.|0\.0\.0\.0$|\[?::1\]?$)/i.test(url.hostname)) return null;
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

function extractUrls(html, baseUrl) {
  const urls = new Map();
  const candidates = [];
  for (const match of html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)) candidates.push(match[1]);
  for (const match of html.matchAll(/https?:\\?\/\\?\/[^\s"'<>]+/gi)) {
    candidates.push(match[0].replace(/\\\//g, '/').replace(/[),.;]+$/, ''));
  }
  for (const candidate of candidates) {
    const url = safeUrl(candidate, baseUrl);
    if (url) urls.set(url.toString(), url);
  }
  return [...urls.values()];
}

function platformFor(url) {
  for (const [name, hostnamePattern] of APPOINTMENT_PLATFORMS) {
    if (hostnamePattern.test(url.hostname)) return name;
  }
  if (APPOINTMENT_PATH.test(url.pathname)) return 'İşletmenin kendi randevu sayfası';
  return '';
}

async function fetchHtml(url) {
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(12_000),
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; BusinessContactExporter/1.0; public-pages-only)',
      accept: 'text/html,application/xhtml+xml',
      'accept-language': 'tr-TR,tr;q=0.9,en;q=0.7',
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml'))
    return '';
  const length = Number(response.headers.get('content-length') || 0);
  if (length > 3_000_000) return '';
  const html = await response.text();
  return html.slice(0, 3_000_000);
}

export async function scanWebsite(website) {
  const startUrl = safeUrl(website);
  if (!startUrl) return {};

  const directInstagram = /(^|\.)instagram\.com$/i.test(startUrl.hostname)
    ? startUrl.toString()
    : '';
  const directPlatform = platformFor(startUrl);
  if (directInstagram || directPlatform) {
    return {
      instagram: directInstagram,
      appointmentPlatform: directPlatform,
      appointmentUrl: directPlatform ? startUrl.toString() : '',
    };
  }

  const queue = [startUrl];
  const visited = new Set();
  let instagram = '';
  let appointmentPlatform = '';
  let appointmentUrl = '';
  let lastError = '';

  while (queue.length && visited.size < 5 && (!instagram || !appointmentUrl)) {
    const url = queue.shift();
    if (visited.has(url.toString())) continue;
    visited.add(url.toString());

    try {
      const html = await fetchHtml(url);
      for (const foundUrl of extractUrls(html, url)) {
        if (!instagram && /(^|\.)instagram\.com$/i.test(foundUrl.hostname)) {
          instagram = foundUrl.toString();
        }
        const platform = platformFor(foundUrl);
        if (!appointmentUrl && platform) {
          appointmentPlatform = platform;
          appointmentUrl = foundUrl.toString();
        }
        if (
          foundUrl.hostname === startUrl.hostname &&
          RELEVANT_INTERNAL_PATH.test(`${foundUrl.pathname}${foundUrl.search}`) &&
          !visited.has(foundUrl.toString()) &&
          queue.length < 8
        ) {
          queue.push(foundUrl);
        }
      }
    } catch (error) {
      lastError = error.message;
    }
  }

  return {
    instagram,
    appointmentPlatform,
    appointmentUrl,
    scanNote:
      !instagram && !appointmentUrl && lastError ? `Web sitesi taranamadı: ${lastError}` : '',
  };
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

export async function enrichBusinessesWithLinks(businesses, options = {}) {
  const concurrency = options.concurrency ?? 3;
  const onProgress = options.onProgress ?? (() => {});
  let completed = 0;
  onProgress('Web sitelerinde Instagram ve randevu bağlantıları aranıyor...');

  return mapWithConcurrency(businesses, concurrency, async (business) => {
    if (!business.website) {
      completed += 1;
      onProgress(`Web taraması: ${completed}/${businesses.length}`);
      return business;
    }
    const links = await scanWebsite(business.website);
    completed += 1;
    onProgress(`Web taraması: ${completed}/${businesses.length}`);
    return {
      ...business,
      instagram: links.instagram || business.instagram,
      appointmentPlatform: links.appointmentPlatform || business.appointmentPlatform,
      appointmentUrl: links.appointmentUrl || business.appointmentUrl,
      note: [business.note, links.scanNote].filter(Boolean).join(' | '),
    };
  });
}

export const __testables = { extractUrls, platformFor, safeUrl };
