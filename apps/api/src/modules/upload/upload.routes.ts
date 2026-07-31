import { Router } from 'express';
import { query } from 'express-validator';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { imageUpload, processAndSaveImage, type ImageUploadType } from '../../utils/upload.js';
import { uploadRateLimiter } from '../../middleware/security-rate-limit.js';

export const uploadRouter = Router();

uploadRouter.post(
  '/image',
  authenticate,
  uploadRateLimiter,
  query('type')
    .isIn(['avatar', 'cover', 'gallery', 'portfolio'])
    .withMessage('type query parametresi avatar, cover, gallery veya portfolio olmalıdır'),
  validateRequest,
  imageUpload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      res.status(422).json({
        success: false,
        data: null,
        error: 'VALIDATION_ERROR',
        message: 'image dosyası zorunludur',
      });
      return;
    }

    const type = req.query.type as ImageUploadType;
    const result = await processAndSaveImage(req.file.buffer, type, req.file.originalname);

    sendSuccess(res, result, 201, 'Görsel yüklendi');
  }),
);
