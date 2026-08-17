import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { waitlistService, type CreateWaitlistEntryInput } from './waitlist.service.js';

export const waitlistRouter = Router({ mergeParams: true });

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

waitlistRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    query('status').optional().isIn(['WAITING', 'OFFERED', 'FULFILLED', 'CANCELLED', 'EXPIRED']),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const entries = await waitlistService.list(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      req.query.status as string | undefined,
    );
    sendSuccess(res, entries);
  }),
);

waitlistRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    body('serviceId').isUUID(),
    body('staffId').optional({ values: 'null' }).isUUID(),
    body('customerId').optional({ values: 'null' }).isUUID(),
    body('manualCustomerId').optional({ values: 'null' }).isUUID(),
    body('guestName').optional({ values: 'null' }).isString().isLength({ max: 120 }),
    body('guestPhone').optional({ values: 'null' }).isString().isLength({ max: 30 }),
    body('fromDate').isISO8601(),
    body('toDate').isISO8601(),
    body('earliestTime').optional({ values: 'null' }).matches(timePattern),
    body('latestTime').optional({ values: 'null' }).matches(timePattern),
    body('priority').optional().isInt({ min: -100, max: 100 }),
    body('note').optional({ values: 'null' }).isString().isLength({ max: 500 }),
    // Elle girilen kisi musteri defterine de yazilsin mi?
    body('saveToCustomers').optional({ values: 'null' }).isBoolean().toBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const payload = req.body as CreateWaitlistEntryInput & { fromDate: string; toDate: string };
    const entry = await waitlistService.create(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      {
        ...payload,
        fromDate: new Date(payload.fromDate),
        toDate: new Date(payload.toDate),
      },
    );
    sendSuccess(res, entry, 201, 'Bekleme listesine eklendi');
  }),
);

waitlistRouter.patch(
  '/:entryId/priority',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('entryId').isUUID(), body('priority').isInt({ min: -100, max: 100 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const entry = await waitlistService.setPriority(
      req.params.businessId as string,
      req.params.entryId as string,
      req.user!.userId,
      req.user!.role,
      (req.body as { priority: number }).priority,
    );
    sendSuccess(res, entry, 200, 'Öncelik güncellendi');
  }),
);

waitlistRouter.delete(
  '/:entryId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('entryId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    await waitlistService.cancel(
      req.params.businessId as string,
      req.params.entryId as string,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, null, 200, 'Bekleme kaydı kaldırıldı');
  }),
);

/**
 * Musteri teklifi reddeder. Isletme kapsaminda degil (musterinin kendi
 * teklifi), bu yuzden ayri bir router altinda mount edilir.
 */
export const waitlistOfferRouter = Router();

waitlistOfferRouter.put(
  '/:offerId/decline',
  authenticate,
  [param('offerId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    await waitlistService.declineOffer(req.params.offerId as string, req.user!.userId);
    sendSuccess(res, null, 200, 'Teklif reddedildi');
  }),
);
