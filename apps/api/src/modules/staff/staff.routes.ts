import { Router } from 'express';
import { body } from 'express-validator';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { imageUpload } from '../../utils/upload.js';
import { staffController } from './staff.controller.js';
import {
  businessIdParamValidator,
  createStaffValidator,
  setAutoConfirmValidator,
  staffIdParamValidator,
  updateStaffHoursValidator,
  updateStaffValidator,
} from './staff.validators.js';
import { uploadRateLimiter } from '../../middleware/security-rate-limit.js';

export const staffRouter = Router({ mergeParams: true });

staffRouter.get(
  '/',
  businessIdParamValidator,
  validateRequest,
  staffController.list,
);

staffRouter.get(
  '/manage',
  authenticate,
  businessIdParamValidator,
  validateRequest,
  staffController.listManage,
);

staffRouter.post(
  '/',
  authenticate,
  createStaffValidator,
  validateRequest,
  staffController.create,
);

staffRouter.put(
  '/:staffId',
  authenticate,
  updateStaffValidator,
  validateRequest,
  staffController.update,
);

staffRouter.delete(
  '/:staffId',
  authenticate,
  staffIdParamValidator,
  validateRequest,
  staffController.remove,
);

staffRouter.get(
  '/:staffId/hours',
  authenticate,
  staffIdParamValidator,
  validateRequest,
  staffController.getHours,
);

staffRouter.put(
  '/:staffId/hours',
  authenticate,
  updateStaffHoursValidator,
  validateRequest,
  staffController.updateHours,
);

staffRouter.delete(
  '/:staffId/hours',
  authenticate,
  staffIdParamValidator,
  validateRequest,
  staffController.resetHours,
);

staffRouter.patch(
  '/:staffId/availability',
  authenticate,
  staffIdParamValidator,
  validateRequest,
  staffController.toggleAvailability,
);

// Personel bazlı otomatik onay — owner ve STAFF yalnızca kendi ayarını değiştirir.
staffRouter.patch(
  '/:staffId/auto-confirm',
  authenticate,
  setAutoConfirmValidator,
  validateRequest,
  staffController.setAutoConfirm,
);

staffRouter.patch(
  '/:staffId/services',
  authenticate,
  [
    ...staffIdParamValidator,
    // Govde dogrulanmiyordu: serviceIds eksik gelince Prisma sorgusu filtresiz
    // calisip anlamsiz bir hataya donusuyordu.
    body('serviceIds').isArray({ max: 500 }).withMessage('Hizmet listesi gerekli'),
    body('serviceIds.*').isUUID().withMessage('Geçersiz hizmet ID'),
  ],
  validateRequest,
  staffController.updateServices,
);

// Avatar upload — herkes kendi fotoğrafını, başkasınınki staff.manage ister
staffRouter.post(
  '/:staffId/avatar',
  authenticate,
  uploadRateLimiter,
  staffIdParamValidator,
  validateRequest,
  imageUpload.single('image'),
  staffController.uploadAvatar,
);

staffRouter.delete(
  '/:staffId/avatar',
  authenticate,
  staffIdParamValidator,
  validateRequest,
  staffController.deleteAvatar,
);
