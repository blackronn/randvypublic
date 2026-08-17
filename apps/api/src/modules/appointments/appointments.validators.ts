import { body, param, query } from 'express-validator';
import { AppointmentStatus } from '@prisma/client';

const appointmentStatuses = Object.values(AppointmentStatus);

export const createAppointmentValidator = [
  body('businessId').isUUID().withMessage('Geçerli bir işletme ID girin'),
  body('staffId').isUUID().withMessage('Geçerli bir personel ID girin'),
  body('serviceId').isUUID().withMessage('Geçerli bir hizmet ID girin'),
  body('serviceIds').optional().isArray({ min: 1, max: 5 }).withMessage('serviceIds en fazla 5 hizmet içerebilir'),
  body('serviceIds.*').optional().isUUID().withMessage('Geçerli hizmet ID girin'),
  body('startTime').isISO8601().withMessage('startTime ISO 8601 formatında olmalıdır'),
  body('notes').optional({ values: 'null' }).isString().isLength({ max: 500 }),
  // Musterinin girdigi kupon kodu. Randevuda dogrulanmaz, kasaya tasinir.
  body('couponCode').optional({ values: 'falsy' }).isString().trim().isLength({ max: 40 }),
];

export const listMyAppointmentsValidator = [
  query('status')
    .optional()
    .isIn(appointmentStatuses)
    .withMessage('Geçersiz randevu durumu'),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const appointmentIdParamValidator = [param('id').isUUID()];

export const cancelAppointmentValidator = [
  param('id').isUUID(),
  body('cancellationReason')
    .trim()
    .notEmpty()
    .withMessage('İptal nedeni zorunludur')
    .isLength({ max: 500 }),
];

export const businessCalendarValidator = [
  param('businessId').isUUID(),
  query('date').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('dateFrom').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('dateTo').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('staffId').optional().isUUID(),
  query('status').optional().isIn(appointmentStatuses),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 500 }).toInt(),
];

export const createManualAppointmentValidator = [
  param('businessId').isUUID(),
  body('staffId').isUUID().withMessage('Geçerli bir personel ID girin'),
  body('serviceId').isUUID().withMessage('Geçerli bir hizmet ID girin'),
  body('startTime').isISO8601().withMessage('startTime ISO 8601 formatında olmalıdır'),
  body('customerId').optional({ values: 'null' }).isUUID(),
  body('manualCustomerId').optional({ values: 'null' }).isUUID(),
  body('walkInName').optional({ values: 'null' }).isString().isLength({ max: 100 }),
  body('notes').optional({ values: 'null' }).isString().isLength({ max: 500 }),
  body('allowOverlap').optional().isBoolean(),
  body('durationMinutes').optional().isInt({ min: 5, max: 600 }),
  body('serviceIds').optional().isArray({ min: 1, max: 5 }),
  body('serviceIds.*').optional().isUUID(),
];

/**
 * Erteleme. Hizmet ve fiyat degismez; yalnizca zaman ve istenirse personel.
 * `allowOverlap` yalnizca isletme tarafinda dikkate alinir (panel kendi
 * kisitini bilerek delebilir); musteri tarafinda yok sayilir.
 */
export const rescheduleAppointmentValidator = [
  param('id').isUUID(),
  body('startTime').isISO8601(),
  body('staffId').optional({ values: 'null' }).isUUID(),
  body('allowOverlap').optional().isBoolean(),
];
