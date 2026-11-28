import { body, param } from 'express-validator';
import { isAllowedStoredImageUrl } from '../../utils/url-validation.js';
import { ALL_PERMISSIONS } from '../../lib/staff-permissions.js';

// Katalog buyudukce ust sinir da buyusun. Sabit bir sayi (eski deger 30)
// katalog 79 anahtara cikinca "tumunu isaretle" istegini 422 ile reddediyordu.
const MAX_PERMISSIONS = ALL_PERMISSIONS.length;

export const businessIdParamValidator = [
  param('businessId').isUUID().withMessage('Geçerli bir işletme ID girin'),
];

export const staffIdParamValidator = [
  param('businessId').isUUID(),
  param('staffId').isUUID(),
];

export const createStaffValidator = [
  param('businessId').isUUID(),
  body('firstName').trim().notEmpty().isLength({ max: 100 }),
  body('lastName').trim().notEmpty().isLength({ max: 100 }),
  body('bio').optional({ values: 'null' }).isString().isLength({ max: 1000 }),
  body('avatarUrl').optional({ values: 'null' }).custom(isAllowedStoredImageUrl),
  body('email').optional({ values: 'falsy' }).isEmail().withMessage('Geçerli e-posta girin'),
  body('phone').optional({ values: 'falsy' }).isString(),
  body('serviceIds').isArray({ min: 1 }).withMessage('En az bir hizmet seçilmelidir'),
  // Bos birakilirsa personel tum bolumlerde calisir.
  body('sectionId').optional({ values: 'null' }).isUUID(),
  body('permissions').optional().isArray({ max: MAX_PERMISSIONS }),
  body('permissions.*').isString().isLength({ max: 50 }),
  body('serviceIds.*').isUUID(),
];

export const updateStaffValidator = [
  param('businessId').isUUID(),
  param('staffId').isUUID(),
  body('firstName').optional().trim().notEmpty().isLength({ max: 100 }),
  body('lastName').optional().trim().notEmpty().isLength({ max: 100 }),
  body('bio').optional({ values: 'null' }).isString(),
  body('avatarUrl').optional({ values: 'null' }).custom(isAllowedStoredImageUrl),
  body('color').optional({ values: 'null' }).isString().isLength({ max: 20 }),
  body('serviceIds').optional().isArray({ min: 1 }),
  body('sectionId').optional({ values: 'null' }).isUUID(),
  body('permissions').optional().isArray({ max: MAX_PERMISSIONS }),
  body('permissions.*').isString().isLength({ max: 50 }),
  body('serviceIds.*').optional().isUUID(),
  body('isActive').optional().isBoolean(),
  body('isAvailable').optional().isBoolean(),
  body('showEarnings').optional().isBoolean(),
  body('slotIntervalMinutes').optional({ values: 'null' }).isInt({ min: 5, max: 240 }).withMessage('Randevu aralığı 5 ile 240 dakika arasında olmalıdır'),
];

export const setAutoConfirmValidator = [
  param('businessId').isUUID(),
  param('staffId').isUUID(),
  body('autoConfirmAppointments').isBoolean().withMessage('autoConfirmAppointments boolean olmalı'),
];

export const updateStaffHoursValidator = [
  param('businessId').isUUID(),
  param('staffId').isUUID(),
  body('hours').isArray({ min: 1 }),
  body('hours.*.dayOfWeek').isInt({ min: 0, max: 6 }),
  body('hours.*.openTime').matches(/^([01]\d|2[0-3]):[0-5]\d$/),
  body('hours.*.closeTime').matches(/^([01]\d|2[0-3]):[0-5]\d$/),
  body('hours.*.isClosed').isBoolean(),
];
