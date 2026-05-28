import fs from 'fs';
import path from 'path';
import multer from 'multer';
import sharp from 'sharp';
export type ImageUploadType = 'avatar' | 'cover' | 'gallery';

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
 * TODO: AWS S3 entegrasyonu — dosyayı S3'e yükle, public URL döndür.
 */
export async function processAndSaveImage(
  buffer: Buffer,
  type: ImageUploadType,
  originalName: string,
): Promise<{ url: string; filename: string }> {
  const { width, height } = RESIZE_CONFIG[type];
  const ext = '.webp';
  const filename = `${type}-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
  const outputPath = path.join(UPLOAD_DIR, filename);

  await sharp(buffer)
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .webp({ quality: 85 })
    .toFile(outputPath);

  const baseUrl = process.env.API_URL ?? 'http://localhost:4000';
  const url = `${baseUrl}/uploads/${filename}`;

  console.log('[upload] Kaydedildi:', { type, originalName, url });

  return { url, filename };
}
