import fs from 'fs';
import path from 'path';
import multer from 'multer';
import sharp from 'sharp';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { getTrustedApiBaseUrl } from './public-url.js';
export type ImageUploadType = 'avatar' | 'cover' | 'gallery' | 'portfolio' | 'support' | 'expense';

// Cloudflare R2 (S3 uyumlu, kalıcı). R2 env'leri set'liyse oraya yüklenir; değilse yerel disk (dev).
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID;
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const R2_BUCKET = process.env.R2_BUCKET;
const R2_PUBLIC_URL = (process.env.R2_PUBLIC_URL ?? '').replace(/\/+$/, ''); // sondaki / temizle
let _s3: S3Client | null = null;
function getR2(): S3Client | null {
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) {
    return null;
  }
  if (!_s3) {
    _s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });
  }
  return _s3;
}

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_INPUT_PIXELS = 40_000_000;

const RESIZE_CONFIG: Record<ImageUploadType, { width: number; height: number }> = {
  avatar: { width: 400, height: 400 },
  cover: { width: 1200, height: 400 },
  gallery: { width: 1200, height: 900 },
  portfolio: { width: 1200, height: 1200 },
  // Ekran goruntusu: metin okunabilir kalsin diye genis tutuluyor.
  support: { width: 1400, height: 1400 },
  // Fis/fatura: kucuk yazilar okunabilir kalsin.
  expense: { width: 1600, height: 1600 },
};

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.memoryStorage();

export const imageUpload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(new Error('Yalnızca JPEG, PNG veya WebP yüklenebilir'));
      return;
    }
    cb(null, true);
  },
});

export function getUploadsDirectory(): string {
  return UPLOAD_DIR;
}

/**
 * Görseli resize'lar (JPEG) ve KALICI depoya yazar:
 *  - R2 env'leri varsa → Cloudflare R2 (public URL döner, kalıcı)
 *  - yoksa → yerel disk (sadece geliştirme)
 *
 * NOT: Çıktı JPEG. Eskiden WebP idi ama React Native'in düz <Image>'ı iOS'ta
 * WebP render etmiyor → görseller iPhone'da boş görünüyordu. JPEG her platformda
 * (web/Android/iOS) sorunsuz. (WebP'ye dönmek istenirse mobilde expo-image gerekir.)
 */
const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp']);

export async function processAndSaveImage(
  buffer: Buffer,
  type: ImageUploadType,
  _originalName: string,
): Promise<{ url: string; filename: string }> {
  const { width, height } = RESIZE_CONFIG[type];
  const filename = `${type}-${Date.now()}-${randomUUID()}.jpg`;

  // Güvenlik: client-trust'lı mimetype yerine GERÇEK içeriği Sharp ile doğrula.
  // sharp.metadata() image header'ı parse eder; format ALLOWED listede değilse reddet.
  const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata().catch(() => null);
  if (!meta || !meta.format || !ALLOWED_SHARP_FORMATS.has(meta.format)) {
    throw new Error('Geçersiz veya desteklenmeyen görsel formatı');
  }

  const output = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .flatten({ background: '#ffffff' }) // JPEG'in alfası yok — şeffaflığı beyaza düzleştir (alfa yoksa etkisiz)
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  const s3 = getR2();
  if (s3) {
    const objectPath = `uploads/${filename}`;
    await s3.send(
      new PutObjectCommand({
        Bucket: R2_BUCKET!,
        Key: objectPath,
        Body: output,
        ContentType: 'image/jpeg',
        CacheControl: 'public, max-age=31536000',
      }),
    );
    const url = `${R2_PUBLIC_URL}/${objectPath}`;
    console.log('[upload] R2 görseli kaydedildi:', { type, filename });
    return { url, filename };
  }

  // Fallback: yerel disk (dev)
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), output);
  const baseUrl = getTrustedApiBaseUrl();
  const url = `${baseUrl}/uploads/${filename}`;
  console.log('[upload] yerel görsel kaydedildi:', { type, filename });
  return { url, filename };
}
