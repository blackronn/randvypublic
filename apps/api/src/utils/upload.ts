import fs from 'fs';
import path from 'path';
import multer from 'multer';
import sharp from 'sharp';
import { Storage } from '@google-cloud/storage';
export type ImageUploadType = 'avatar' | 'cover' | 'gallery';

// Cloud Storage (kalıcı). GCS_BUCKET set'liyse oraya yüklenir; değilse yerel disk (dev).
const GCS_BUCKET = process.env.GCS_BUCKET;
let _storage: Storage | null = null;
function getBucket() {
  if (!GCS_BUCKET) return null;
  if (!_storage) _storage = new Storage();
  return _storage.bucket(GCS_BUCKET);
}

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const RESIZE_CONFIG: Record<ImageUploadType, { width: number; height: number }> = {
  avatar: { width: 400, height: 400 },
  cover: { width: 1200, height: 400 },
  gallery: { width: 1200, height: 900 },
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
 * Görseli resize'lar (webp) ve KALICI depoya yazar:
 *  - GCS_BUCKET varsa → Cloud Storage (public URL döner, kalıcı)
 *  - yoksa → yerel disk (sadece geliştirme)
 */
const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp']);

export async function processAndSaveImage(
  buffer: Buffer,
  type: ImageUploadType,
  originalName: string,
): Promise<{ url: string; filename: string }> {
  const { width, height } = RESIZE_CONFIG[type];
  const filename = `${type}-${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;

  // Güvenlik: client-trust'lı mimetype yerine GERÇEK içeriği Sharp ile doğrula.
  // sharp.metadata() image header'ı parse eder; format ALLOWED listede değilse reddet.
  const meta = await sharp(buffer).metadata().catch(() => null);
  if (!meta || !meta.format || !ALLOWED_SHARP_FORMATS.has(meta.format)) {
    throw new Error('Geçersiz veya desteklenmeyen görsel formatı');
  }

  const webp = await sharp(buffer)
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .webp({ quality: 85 })
    .toBuffer();

  const bucket = getBucket();
  if (bucket) {
    const objectPath = `uploads/${filename}`;
    await bucket.file(objectPath).save(webp, {
      contentType: 'image/webp',
      resumable: false,
      metadata: { cacheControl: 'public, max-age=31536000' },
    });
    const url = `https://storage.googleapis.com/${GCS_BUCKET}/${objectPath}`;
    console.log('[upload] GCS:', { type, originalName, url });
    return { url, filename };
  }

  // Fallback: yerel disk (dev)
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), webp);
  const baseUrl = process.env.API_URL ?? 'http://localhost:4000';
  const url = `${baseUrl}/uploads/${filename}`;
  console.log('[upload] disk:', { type, originalName, url });
  return { url, filename };
}
