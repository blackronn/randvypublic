#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { collectGoogleMapsBusinesses } from './google-maps.mjs';
import { enrichBusinessesWithLinks } from './website-scanner.mjs';
import { writeBusinessesWorkbook } from './workbook.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function printHelp() {
  console.log(`
Google Maps İşletme Excel Aktarıcı

Kullanım:
  pnpm maps:export -- "maltepe berber"
  pnpm maps:export -- "maltepe tırnakçı" --max 80 --output ./maltepe-tirnakcilar.xlsx

Seçenekler:
  --max <sayı>          En fazla işletme sayısı (varsayılan: 120)
  --output <dosya>      Oluşturulacak .xlsx dosyası
  --headless            Chromium'u görünmeden çalıştır
  --no-website-scan     Web sitelerinde Instagram/randevu linki arama
  --profile <klasör>    Kalıcı Chromium profili kullan
  --delay <ms>          İşletmeler arasındaki bekleme (varsayılan: 700)
  --help                Bu yardımı göster

Not: CAPTCHA veya olağan dışı trafik ekranı çıkarsa araç durur; bu kontrolleri
aşmaya çalışmaz. Chromium penceresinde CAPTCHA'yı kendiniz çözmeniz de istenmez.
`);
}

function parseArgs(argv) {
  const options = {
    max: 120,
    headless: false,
    scanWebsites: true,
    delayMs: 700,
    output: null,
    profile: null,
    queryParts: [],
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--') continue;
    if (argument === '--help' || argument === '-h') options.help = true;
    else if (argument === '--headless') options.headless = true;
    else if (argument === '--no-website-scan') options.scanWebsites = false;
    else if (argument === '--max') options.max = Number(argv[++index]);
    else if (argument === '--delay') options.delayMs = Number(argv[++index]);
    else if (argument === '--output' || argument === '-o') options.output = argv[++index];
    else if (argument === '--profile') options.profile = argv[++index];
    else if (argument.startsWith('--')) throw new Error(`Bilinmeyen seçenek: ${argument}`);
    else options.queryParts.push(argument);
  }

  if (!Number.isInteger(options.max) || options.max < 1 || options.max > 500) {
    throw new Error('--max 1 ile 500 arasında bir tam sayı olmalı.');
  }
  if (!Number.isFinite(options.delayMs) || options.delayMs < 250 || options.delayMs > 30_000) {
    throw new Error('--delay 250 ile 30000 arasında olmalı.');
  }
  return options;
}

function safeFilename(value) {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 80) || 'isletmeler'
  );
}

function timestamp() {
  const now = new Date();
  const date = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const time = now
    .toLocaleTimeString('tr-TR', {
      timeZone: 'Europe/Istanbul',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace(':', '-');
  return `${date}_${time}`;
}

async function launchBrowser(options) {
  const contextOptions = {
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    viewport: { width: 1440, height: 1000 },
  };
  const launchOptions = {
    headless: options.headless,
    args: ['--lang=tr-TR'],
  };

  if (options.profile) {
    const profilePath = path.resolve(process.cwd(), options.profile);
    const context = await chromium.launchPersistentContext(profilePath, {
      ...launchOptions,
      ...contextOptions,
    });
    return { browser: null, context };
  }

  const browser = await chromium.launch(launchOptions);
  const context = await browser.newContext(contextOptions);
  return { browser, context };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const query = options.queryParts.join(' ').trim();
  if (!query) {
    printHelp();
    throw new Error('Arama metni eksik. Örnek: pnpm maps:export -- "maltepe berber"');
  }

  const defaultOutput = path.join(
    packageDir,
    'outputs',
    `${safeFilename(query)}_${timestamp()}.xlsx`,
  );
  const outputPath = path.resolve(process.cwd(), options.output || defaultOutput);

  console.log(`\nArama: ${query}`);
  console.log(`En fazla: ${options.max} işletme`);
  console.log(`Web sitesi taraması: ${options.scanWebsites ? 'açık' : 'kapalı'}\n`);

  let runtime;
  try {
    runtime = await launchBrowser(options);
  } catch (error) {
    if (/executable doesn't exist|browserType\.launch/i.test(error.message)) {
      throw new Error(
        'Chromium kurulu değil. Önce `pnpm --filter @appointly/maps-business-exporter install:chromium` komutunu çalıştırın.',
        { cause: error },
      );
    }
    throw error;
  }

  try {
    const businesses = await collectGoogleMapsBusinesses(runtime.context, query, {
      max: options.max,
      delayMs: options.delayMs,
      onProgress: (message) => console.log(message),
    });

    if (businesses.length === 0) {
      throw new Error("Google Maps'te aktarılabilecek işletme bulunamadı.");
    }

    const enriched = options.scanWebsites
      ? await enrichBusinessesWithLinks(businesses, {
          concurrency: 3,
          onProgress: (message) => console.log(message),
        })
      : businesses;

    await writeBusinessesWorkbook(enriched, {
      query,
      outputPath,
      generatedAt: new Date(),
    });

    console.log(`\nTamamlandı: ${enriched.length} işletme`);
    console.log(`Excel: ${outputPath}`);
  } finally {
    await runtime.context.close().catch(() => {});
    await runtime.browser?.close().catch(() => {});
  }
}

main().catch((error) => {
  console.error(`\nHata: ${error.message}`);
  if (process.env.DEBUG && error.cause) console.error(error.cause);
  process.exitCode = 1;
});
