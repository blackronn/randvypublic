const SEARCH_BASE_URL = 'https://www.google.com/maps/search/';

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function normalizeMapsUrl(href) {
  try {
    const url = new URL(href, 'https://www.google.com');
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return href;
  }
}

function parseCoordinates(url) {
  const atMatch = url.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) return { latitude: Number(atMatch[1]), longitude: Number(atMatch[2]) };
  const dataMatch = url.match(/!3d(-?\d+(?:\.\d+)?).*?!4d(-?\d+(?:\.\d+)?)/);
  return dataMatch ? { latitude: Number(dataMatch[1]), longitude: Number(dataMatch[2]) } : {};
}

function parseNumber(value) {
  if (!value) return null;
  const normalized = value
    .replace(/\s/g, '')
    .replace(/\.(?=\d{3}(?:\D|$))/g, '')
    .replace(',', '.');
  const match = normalized.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function cleanLabel(value, prefixes = []) {
  if (!value) return '';
  let result = value.replace(/\s+/g, ' ').trim();
  for (const prefix of prefixes) {
    result = result.replace(new RegExp(`^${prefix}\\s*:?\\s*`, 'i'), '');
  }
  return result.trim();
}

async function firstText(page, selectors) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      const text = await locator.textContent().catch(() => '');
      if (text?.trim()) return text.trim();
    }
  }
  return '';
}

async function firstAttribute(page, selectors, attribute) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      const value = await locator.getAttribute(attribute).catch(() => '');
      if (value?.trim()) return value.trim();
    }
  }
  return '';
}

async function acceptConsentIfPresent(page) {
  const labels = ['Tümünü kabul et', 'Kabul et', 'Accept all', 'I agree'];
  for (const label of labels) {
    const button = page.getByRole('button', { name: label, exact: true }).first();
    if (await button.count()) {
      await button.click({ timeout: 2_000 }).catch(() => {});
      await page.waitForTimeout(700);
      return;
    }
  }
}

async function assertNotBlocked(page) {
  const bodyText = (
    await page
      .locator('body')
      .innerText({ timeout: 5_000 })
      .catch(() => '')
  ).toLowerCase();
  const blockedPhrases = [
    'unusual traffic',
    'olağandışı trafik',
    'alışılmadık trafik',
    "verify you're not a robot",
    'robot olmadığınızı doğrulayın',
    'captcha',
  ];
  if (blockedPhrases.some((phrase) => bodyText.includes(phrase))) {
    throw new Error(
      'Google bir CAPTCHA/olağan dışı trafik kontrolü gösterdi. Tarama güvenli biçimde durduruldu.',
    );
  }
}

async function collectResultLinks(page, max, onProgress) {
  const results = new Map();
  let unchangedRounds = 0;
  let lastCount = 0;

  for (let round = 0; round < 100 && results.size < max; round += 1) {
    await assertNotBlocked(page);
    const cards = page.locator(
      'div[role="feed"] a[href*="/maps/place/"], a.hfpxzc[href*="/maps/place/"]',
    );
    const count = await cards.count();
    for (let index = 0; index < count && results.size < max; index += 1) {
      const card = cards.nth(index);
      const href = await card.getAttribute('href').catch(() => null);
      if (!href) continue;
      const url = normalizeMapsUrl(href);
      const label = (await card.getAttribute('aria-label').catch(() => '')) || '';
      if (!results.has(url)) results.set(url, label.trim());
    }

    if (results.size !== lastCount) {
      onProgress(`Google Maps listesi: ${results.size} işletme bulundu...`);
      lastCount = results.size;
      unchangedRounds = 0;
    } else {
      unchangedRounds += 1;
    }

    const feed = page.locator('div[role="feed"]').first();
    if (!(await feed.count())) break;
    const reachedEnd = await feed
      .getByText(/Listenin sonuna ulaştınız|You've reached the end of the list/i)
      .count()
      .catch(() => 0);
    if (reachedEnd || unchangedRounds >= 5) break;

    await feed.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await page.waitForTimeout(1_200);
  }

  if (results.size === 0 && page.url().includes('/maps/place/')) {
    results.set(normalizeMapsUrl(page.url()), '');
  }
  return [...results.entries()].map(([url, listingName]) => ({ url, listingName })).slice(0, max);
}

async function extractBusiness(page, result, query, order) {
  await page.goto(result.url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await acceptConsentIfPresent(page);
  await assertNotBlocked(page);
  await page
    .locator('h1')
    .first()
    .waitFor({ state: 'visible', timeout: 15_000 })
    .catch(() => {});

  const name = (await firstText(page, ['h1.DUwDvf', 'h1'])) || result.listingName;
  const addressLabel = await firstAttribute(
    page,
    ['button[data-item-id="address"]', '[data-item-id="address"]', 'button[aria-label^="Adres:"]'],
    'aria-label',
  );
  const addressText = await firstText(page, [
    'button[data-item-id="address"] .Io6YTe',
    '[data-item-id="address"]',
  ]);
  const phoneLabel = await firstAttribute(
    page,
    [
      'button[data-item-id^="phone:tel:"]',
      '[data-item-id^="phone:tel:"]',
      'button[aria-label^="Telefon:"]',
    ],
    'aria-label',
  );
  const phoneText = await firstText(page, [
    'button[data-item-id^="phone:tel:"] .Io6YTe',
    '[data-item-id^="phone:tel:"]',
  ]);
  const website = await firstAttribute(
    page,
    ['a[data-item-id="authority"]', 'a[aria-label*="web sitesi" i]', 'a[aria-label*="website" i]'],
    'href',
  );
  const category = await firstText(page, [
    'button[jsaction*="pane.rating.category"]',
    'button[jsaction*="category"]',
  ]);
  const ratingText = await firstText(page, [
    'div.F7nice span[aria-hidden=true]',
    'span[role="img"][aria-label*="yıldız" i]',
  ]);
  const ratingLabel = await firstAttribute(
    page,
    ['span[role="img"][aria-label*="yıldız" i]'],
    'aria-label',
  );
  const reviewsText = await firstText(page, [
    'button[jsaction*="pane.reviewChart.moreReviews"]',
    'button[aria-label*="yorum" i]',
  ]);
  const hoursLabel = await firstAttribute(
    page,
    [
      'button[data-item-id="oh"]',
      '[data-item-id="oh"]',
      'button[aria-label*="Çalışma saatleri" i]',
    ],
    'aria-label',
  );
  const hoursText = await firstText(page, [
    'button[data-item-id="oh"] .Io6YTe',
    '[data-item-id="oh"]',
  ]);
  const bodyText = await page
    .locator('body')
    .innerText()
    .catch(() => '');
  const currentUrl = normalizeMapsUrl(page.url());
  const coordinates = parseCoordinates(currentUrl || result.url);

  let status = 'Açık/aktif';
  if (/Kalıcı olarak kapalı|Permanently closed/i.test(bodyText)) status = 'Kalıcı olarak kapalı';
  else if (/Geçici olarak kapalı|Temporarily closed/i.test(bodyText))
    status = 'Geçici olarak kapalı';

  return {
    order,
    query,
    name: name.trim(),
    category: category.trim(),
    address: cleanLabel(addressLabel || addressText, ['Adres', 'Address']),
    phone: cleanLabel(phoneLabel || phoneText, ['Telefon', 'Phone']),
    website,
    instagram: '',
    appointmentPlatform: '',
    appointmentUrl: '',
    rating: parseNumber(ratingText || ratingLabel),
    reviewCount: parseNumber(reviewsText),
    status,
    openingHours: cleanLabel(hoursLabel || hoursText, ['Çalışma saatleri', 'Hours'])
      .replace(/,?\s*Çalışma saatlerini kopyala\s*$/i, '')
      .trim(),
    googleMapsUrl: currentUrl || result.url,
    latitude: coordinates.latitude ?? null,
    longitude: coordinates.longitude ?? null,
    collectedAt: new Date(),
    note: '',
  };
}

export async function collectGoogleMapsBusinesses(context, query, options = {}) {
  const max = options.max ?? 120;
  const delayMs = options.delayMs ?? 700;
  const onProgress = options.onProgress ?? (() => {});
  const searchPage = await context.newPage();
  const detailPage = await context.newPage();

  try {
    const searchUrl = `${SEARCH_BASE_URL}${encodeURIComponent(query)}?hl=tr`;
    await searchPage.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await acceptConsentIfPresent(searchPage);
    await assertNotBlocked(searchPage);
    await searchPage.waitForTimeout(1_500);

    const results = await collectResultLinks(searchPage, max, onProgress);
    onProgress(`Detayları okunacak işletme sayısı: ${results.length}`);

    const businesses = [];
    for (let index = 0; index < results.length; index += 1) {
      const result = results[index];
      onProgress(`[${index + 1}/${results.length}] ${result.listingName || 'İşletme detayı'}`);
      try {
        businesses.push(await extractBusiness(detailPage, result, query, index + 1));
      } catch (error) {
        if (/CAPTCHA|olağan dışı trafik/i.test(error.message)) throw error;
        businesses.push({
          order: index + 1,
          query,
          name: result.listingName || 'Okunamadı',
          category: '',
          address: '',
          phone: '',
          website: '',
          instagram: '',
          appointmentPlatform: '',
          appointmentUrl: '',
          rating: null,
          reviewCount: null,
          status: 'Okunamadı',
          openingHours: '',
          googleMapsUrl: result.url,
          latitude: null,
          longitude: null,
          collectedAt: new Date(),
          note: error.message.slice(0, 300),
        });
      }
      if (index + 1 < results.length) await sleep(delayMs);
    }
    return businesses;
  } finally {
    await searchPage.close().catch(() => {});
    await detailPage.close().catch(() => {});
  }
}

export const __testables = { cleanLabel, normalizeMapsUrl, parseCoordinates, parseNumber };
