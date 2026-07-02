import QRCode from 'qrcode';

/**
 * Randvy QR afişi — claude.ai/design "Randvy Afiş 1b" tasarımının canvas üretimi.
 *
 * 1080×1080 tasarım; indirmede 2× (2160px, baskı kalitesi) çizilir.
 * İki varyant:
 *  - "single": tek kart — randevu QR'ı (/q/{code})
 *  - "double": iki kart — randevu QR'ı + Google yorum QR'ı (/q/{code}/puanla)
 */

export type PosterVariant = 'single' | 'double';

export interface PosterOptions {
  variant: PosterVariant;
  /** Randevu QR'ının hedefi, ör. https://randvy.com/q/017 */
  bookingUrl: string;
  /** Puanlama QR'ının hedefi, ör. https://randvy.com/q/017/puanla (double için şart) */
  reviewUrl?: string;
  /** 1 = 1080px önizleme, 2 = 2160px baskı */
  scale?: number;
}

// ── Tasarım sabitleri (1080 birim uzayında) ─────────────────────────────────
const D = {
  size: 1080,
  pad: 77,
  bg: '#085C44',
  cornerAccent: '#0E8F68',
  ink: '#0b3b2e',
  subtitleColor: '#a8dcc8',
  footerColor: '#8fd3bd',
  star: '#F2B01E',
  cornerSize: 216,
  logoSize: 53,
  logoRadius: 12,
  logoGap: 14,
  cardW: 396,
  cardRadius: 29,
  cardPad: 34,
  cardGap: 43,
  qrSize: 300,
  qrTextGap: 22,
  cardFontSize: 25,
  cardLineHeight: 32.5,
} as const;

// ── Sora fontu (Google Fonts) — canvas'ta kullanılabilmesi için önden yüklenir ──
let soraPromise: Promise<void> | null = null;

function ensureSora(): Promise<void> {
  if (soraPromise) return soraPromise;
  soraPromise = (async () => {
    const id = 'randvy-poster-sora';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800&display=swap';
      const loaded = new Promise<void>((resolve) => {
        link.onload = () => resolve();
        link.onerror = () => resolve(); // offline → sistem fontuyla devam
        setTimeout(resolve, 3000);
      });
      document.head.appendChild(link);
      await loaded;
    }
    try {
      await Promise.all([
        document.fonts.load("400 23px 'Sora'"),
        document.fonts.load("600 19px 'Sora'"),
        document.fonts.load("700 25px 'Sora'"),
        document.fonts.load("800 55px 'Sora'"),
      ]);
    } catch {
      // Font yüklenemedi — canvas sans-serif'e düşer, afiş yine üretilir.
    }
  })();
  return soraPromise;
}

function font(weight: number, size: number): string {
  return `${weight} ${size}px 'Sora', 'Segoe UI', sans-serif`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function qrImage(text: string): Promise<HTMLImageElement> {
  // Ortadaki logo kapatması için 'H' düzeltme seviyesi; sessiz bölgeyi kartın
  // beyaz padding'i sağlıyor (margin: 0).
  const dataUrl = await QRCode.toDataURL(text, {
    width: D.qrSize * 2,
    margin: 0,
    errorCorrectionLevel: 'H',
    color: { dark: D.ink, light: '#ffffff' },
  });
  return loadImage(dataUrl);
}

// ── Randvy "R" logosu (apps/web RandvyLogo.tsx ile aynı vektör) ─────────────
const R_PATH =
  'M32 86 L32 14 L57 14 C71 14 80 23 80 35 C80 45 74 52 65 55 L81 86 L65 86 L51 57 L46 57 L46 86 Z M46 27 L46 45 L56 45 C62 45 66 42 66 36 C66 30 62 27 56 27 Z';

function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, radius: number) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, radius);
  ctx.clip();
  ctx.fillStyle = D.bg;
  ctx.fillRect(x, y, size, size);
  // Çapraz iki-ton: sol-üst üçgen daha açık yeşil
  ctx.fillStyle = D.cornerAccent;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + size);
  ctx.closePath();
  ctx.fill();
  // "R" harfi — 1024 viewBox içinde translate(60.4,112.9) scale(7.965)
  ctx.translate(x, y);
  ctx.scale(size / 1024, size / 1024);
  ctx.translate(60.4, 112.9);
  ctx.scale(7.965, 7.965);
  ctx.fillStyle = '#ffffff';
  ctx.fill(new Path2D(R_PATH), 'evenodd');
  ctx.restore();
}

type CardLine = Array<{ text: string; color?: string }>;

function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  qr: HTMLImageElement,
  lines: CardLine[],
  withCenterLogo: boolean,
) {
  const cardH = D.cardPad + D.qrSize + D.qrTextGap + lines.length * D.cardLineHeight + D.cardPad;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x, y, D.cardW, cardH, D.cardRadius);
  ctx.fill();

  const qrX = x + (D.cardW - D.qrSize) / 2;
  const qrY = y + D.cardPad;
  ctx.drawImage(qr, qrX, qrY, D.qrSize, D.qrSize);

  if (withCenterLogo) {
    // Tasarımdaki gibi: 74px beyaz yuvarlak kare + 5px beyaz halka, içinde 62px logo
    const cx = qrX + D.qrSize / 2;
    const cy = qrY + D.qrSize / 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(cx - 42, cy - 42, 84, 84, 22);
    ctx.fill();
    drawLogo(ctx, cx - 31, cy - 31, 62, 13);
  }

  // Kart metni (2 satır, ortalı)
  let textY = qrY + D.qrSize + D.qrTextGap + D.cardLineHeight / 2;
  ctx.font = font(700, D.cardFontSize);
  ctx.textBaseline = 'middle';
  for (const line of lines) {
    const widths = line.map((seg) => ctx.measureText(seg.text).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let segX = x + D.cardW / 2 - total / 2;
    ctx.textAlign = 'left';
    line.forEach((seg, i) => {
      ctx.fillStyle = seg.color ?? D.ink;
      ctx.fillText(seg.text, segX, textY);
      segX += widths[i];
    });
    textY += D.cardLineHeight;
  }
}

/** Afişi çizer ve canvas'ı döner. */
export async function renderPoster(opts: PosterOptions): Promise<HTMLCanvasElement> {
  const scale = opts.scale ?? 2;
  if (opts.variant === 'double' && !opts.reviewUrl) {
    throw new Error('Çift QR afişi için puanlama linki gerekli');
  }

  const [bookingQr, reviewQr] = await Promise.all([
    ensureSora().then(() => qrImage(opts.bookingUrl)),
    opts.variant === 'double' ? qrImage(opts.reviewUrl as string) : Promise.resolve(null),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = D.size * scale;
  canvas.height = D.size * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas desteklenmiyor');
  ctx.scale(scale, scale);

  // Zemin + sağ üst köşe aksanı
  ctx.fillStyle = D.bg;
  ctx.fillRect(0, 0, D.size, D.size);
  ctx.fillStyle = D.cornerAccent;
  ctx.beginPath();
  ctx.moveTo(D.size - D.cornerSize, 0);
  ctx.lineTo(D.size, 0);
  ctx.lineTo(D.size, D.cornerSize);
  ctx.closePath();
  ctx.fill();

  // Üst sol: logo + wordmark
  drawLogo(ctx, D.pad, D.pad, D.logoSize, D.logoRadius);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 31);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('randvy', D.pad + D.logoSize + D.logoGap, D.pad + D.logoSize / 2 + 2);

  // Başlık + alt başlık
  const single = opts.variant === 'single';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 55);
  try {
    ctx.letterSpacing = '-1px';
  } catch {
    // Eski tarayıcı — harf aralığı olmadan devam
  }
  const titleTop = D.pad + D.logoSize + 53;
  ctx.fillText(single ? 'Tek QR, tek adım' : 'İki QR, iki adım', D.size / 2, titleTop);
  try {
    ctx.letterSpacing = '0px';
  } catch {
    /* noop */
  }
  ctx.fillStyle = D.subtitleColor;
  ctx.font = font(400, 23);
  const subtitleTop = titleTop + 55 * 1.15 + 12;
  ctx.fillText('Kamerayı tut, gerisi bizde.', D.size / 2, subtitleTop);

  // Kartlar
  const cardsTop = subtitleTop + 23 * 1.3 + 58;
  const bookingLines: CardLine[] = [[{ text: 'Randevunu' }], [{ text: 'online olarak al' }]];
  if (single) {
    drawCard(ctx, (D.size - D.cardW) / 2, cardsTop, bookingQr, bookingLines, true);
  } else {
    const totalW = D.cardW * 2 + D.cardGap;
    const left = (D.size - totalW) / 2;
    drawCard(ctx, left, cardsTop, bookingQr, bookingLines, true);
    drawCard(
      ctx,
      left + D.cardW + D.cardGap,
      cardsTop,
      reviewQr as HTMLImageElement,
      [[{ text: 'İşletmemizi' }], [{ text: 'puanla ' }, { text: '★', color: D.star }]],
      false,
    );
  }

  // Alt bilgi
  ctx.fillStyle = D.footerColor;
  ctx.font = font(600, 19);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('randvy.com', D.size / 2, D.size - D.pad);

  return canvas;
}

/** Önizleme için data URL (1080px). */
export async function renderPosterDataUrl(opts: PosterOptions): Promise<string> {
  const canvas = await renderPoster({ ...opts, scale: opts.scale ?? 1 });
  return canvas.toDataURL('image/png');
}

/** Baskı kalitesinde (2160px) PNG indir. */
export async function downloadPoster(code: string, opts: PosterOptions): Promise<void> {
  const canvas = await renderPoster({ ...opts, scale: 2 });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Afiş oluşturulamadı');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `randvy-afis-${code}-${opts.variant === 'single' ? 'tek' : 'cift'}-qr.png`;
  a.click();
  URL.revokeObjectURL(url);
}
