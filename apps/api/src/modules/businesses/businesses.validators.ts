import { body, param, query } from 'express-validator';
import { isAllowedStoredImageUrl } from '../../utils/url-validation.js';

export const listBusinessesValidator = [
  query('category').optional().isString().trim(),
  query('city').optional().isString().trim(),
  query('district').optional().isString().trim(),
  query('search').optional().isString().trim().isLength({ max: 80 }),
  query('lat').optional().isFloat({ min: -90, max: 90 }),
  query('lng').optional().isFloat({ min: -180, max: 180 }),
  query('radius').optional().isFloat({ min: 0.1, max: 500 }),
  query('page').optional().isInt({ min: 1 }).toInt(),
  // Harita view'i için limit max 500 — listede kullanılan endpoint ile aynı
  query('limit').optional().isInt({ min: 1, max: 500 }).toInt(),
  query('date').optional().matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('date YYYY-MM-DD formatında olmalı'),
  query('time').optional().matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('time HH:mm formatında olmalı'),
];

export const slugParamValidator = [param('slug').trim().notEmpty()];

export const businessIdParamValidator = [
  param('id').isUUID().withMessage('Geçerli bir işletme ID girin'),
];

export const businessIdNestedParamValidator = [
  param('businessId').isUUID().withMessage('Geçerli bir işletme ID girin'),
];

export const createBusinessValidator = [
  body('name').trim().notEmpty().isLength({ max: 200 }),
  body('description').optional({ values: 'null' }).isString().isLength({ max: 2000 }),
  body('categoryId').isUUID().withMessage('Geçerli bir kategori ID girin'),
  body('phone').trim().notEmpty(),
  body('email').optional({ values: 'null' }).isEmail().normalizeEmail(),
  body('website').optional({ values: 'null' }).isURL({ protocols: ['http', 'https'], require_protocol: true }),
  body('address.street').trim().notEmpty(),
  body('address.city').trim().notEmpty(),
  body('address.district').optional({ values: 'null' }).isString(),
  body('address.latitude').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }),
  body('address.longitude').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }),
  body('address.postalCode').optional({ values: 'null' }).isString(),
];

export const updateBusinessValidator = [
  param('id').isUUID(),
  body('name').optional().trim().notEmpty().isLength({ max: 200 }),
  body('description').optional({ values: 'null' }).isString().isLength({ max: 2000 }),
  body('phone').optional().trim().notEmpty(),
  body('email').optional({ values: 'null' }).isEmail().normalizeEmail(),
  body('website').optional({ values: 'null' }).isURL({ protocols: ['http', 'https'], require_protocol: true }),
  body('avatarUrl').optional({ values: 'null' }).custom(isAllowedStoredImageUrl),
  body('coverUrl').optional({ values: 'null' }).custom(isAllowedStoredImageUrl),
  body('whatsappConfirmationEnabled').optional().isBoolean(),
  body('whatsappReminderEnabled').optional().isBoolean(),
  body('checkoutReminderEnabled').optional().isBoolean(),
  body('cancellationMinHours').optional().isInt({ min: 1, max: 72 }).withMessage('İptal süresi 1 ile 72 saat arasında olmalıdır'),
  body('slotIntervalMinutes').optional().isInt({ min: 5, max: 120 }).withMessage('Randevu aralığı 5 ile 120 dakika arasında olmalıdır'),
];

// PUT /businesses/:id/address — tam kayit (PUT semantigi), kayit akisindaki
// address.* kurallariyla ayni. country istemciden alinmaz (TR sabit).
export const updateBusinessAddressValidator = [
  param('id').isUUID(),
  body('street').trim().notEmpty().isLength({ max: 300 }),
  body('city').trim().notEmpty().isLength({ max: 100 }),
  body('district').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('postalCode').optional({ values: 'null' }).isString().trim().isLength({ max: 20 }),
  body('latitude').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }).toFloat(),
  body('longitude').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }).toFloat(),
  // Tek koordinat anlamsiz: ya ikisi de gelir ya hicbiri (sunucu geocode eder).
  body('longitude').custom((value, { req }) => {
    const lat = req.body?.latitude;
    const hasLat = lat !== undefined && lat !== null;
    const hasLng = value !== undefined && value !== null;
    if (hasLat !== hasLng) throw new Error('latitude ve longitude birlikte gönderilmelidir');
    return true;
  }),
];

export const updateHoursValidator = [
  param('id').isUUID(),
  body('hours')
    .isArray({ min: 7, max: 7 })
    .withMessage('7 günün tamamı gönderilmelidir'),
  body('hours.*.dayOfWeek').isInt({ min: 0, max: 6 }),
  body('hours.*.openTime').matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('openTime HH:mm formatında olmalı'),
  body('hours.*.closeTime').matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('closeTime HH:mm formatında olmalı'),
  body('hours.*.isClosed').isBoolean(),
  body('slotIntervalMinutes').optional().isInt({ min: 5, max: 120 }).withMessage('Randevu aralığı 5 ile 120 dakika arasında olmalıdır'),
];

export const availabilityValidator = [
  param('id').isUUID(),
  query('staffId').isUUID().withMessage('staffId zorunludur'),
  query('serviceId').isUUID().withMessage('serviceId zorunludur'),
  query('serviceIds').optional().customSanitizer((value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return value.split(',').map((item) => item.trim()).filter(Boolean);
    return value;
  }).isArray({ min: 1, max: 5 }).withMessage('serviceIds en fazla 5 hizmet içerebilir'),
  query('serviceIds.*').optional().isUUID().withMessage('Geçerli hizmet ID girin'),
  query('date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('date YYYY-MM-DD formatında olmalı'),
];
