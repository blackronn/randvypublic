import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import { deletionRequestsService } from './deletion-requests.service.js';

/**
 * /api/businesses/:businessId/deletion-request
 *
 * Isletme sahibinin silme talebi. Dogrudan silme YOK: talep admin onayina
 * gider; sahip bu arada uygulamayi kullanmaya devam eder.
 *
 * Yetki: assertBusinessMember uyelik dogrular, sahip/personel ayrimini
 * service icindeki ownerId kontrolu yapar (personel 403).
 */
export const deletionRequestRouter = Router({ mergeParams: true });

deletionRequestRouter.use(authenticate, requireRole('BUSINESS_OWNER', 'STAFF'));

deletionRequestRouter.get(
  '/',
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const request = await deletionRequestsService.getForBusiness(businessId, req.user!.userId);
    sendSuccess(res, request);
  }),
);

deletionRequestRouter.post(
  '/',
  [
    param('businessId').isUUID(),
    body('reason').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const request = await deletionRequestsService.create(
      businessId,
      req.user!.userId,
      req.body.reason ?? null,
    );
    sendSuccess(res, request, 201, 'Silme talebiniz alındı, inceleme sonucunu bildireceğiz');
  }),
);

deletionRequestRouter.delete(
  '/',
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const request = await deletionRequestsService.cancel(businessId, req.user!.userId);
    sendSuccess(res, request, 200, 'Silme talebiniz iptal edildi');
  }),
);
