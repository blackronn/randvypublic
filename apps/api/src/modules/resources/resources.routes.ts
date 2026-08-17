import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { resourcesService } from './resources.service.js';

export const resourcesRouter = Router({ mergeParams: true });

// Kaynaklar isletme ici bilgidir; public listelenmez.
resourcesRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const resources = await resourcesService.list(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, resources);
  }),
);

resourcesRouter.post(
  '/',
  authenticate,
  [
    param('businessId').isUUID(),
    body('name').trim().notEmpty().isLength({ max: 100 }),
    body('type').optional().isIn(['ROOM', 'EQUIPMENT', 'OTHER']),
    body('capacity').optional().isInt({ min: 1, max: 100 }),
    body('notes').optional({ values: 'null' }).isString().isLength({ max: 500 }),
    body('sortOrder').optional().isInt({ min: 0, max: 10_000 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const resource = await resourcesService.create(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, resource, 201, 'Kaynak oluşturuldu');
  }),
);

// Hizmetin kayitli kaynak adaylarini oku. Arayuz secimi geri gosterebilsin diye.
resourcesRouter.get(
  '/service-requirements/:serviceId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('serviceId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await resourcesService.getServiceRequirements(
      req.params.businessId as string,
      req.params.serviceId as string,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, result);
  }),
);

// Hizmetin kaynak adaylari. Bos liste gonderilirse hizmet kaynak gerektirmez.
// Sabit yol, '/:resourceId' rotalarindan ONCE tanimlanmali.
resourcesRouter.put(
  '/service-requirements/:serviceId',
  authenticate,
  [
    param('businessId').isUUID(),
    param('serviceId').isUUID(),
    body('resourceIds').isArray({ max: 20 }),
    body('resourceIds.*').isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await resourcesService.setServiceRequirements(
      req.params.businessId as string,
      req.params.serviceId as string,
      req.user!.userId,
      req.user!.role,
      (req.body as { resourceIds: string[] }).resourceIds,
    );
    sendSuccess(res, result, 200, 'Hizmetin kaynakları güncellendi');
  }),
);

resourcesRouter.delete(
  '/blackouts/:blackoutId',
  authenticate,
  [param('businessId').isUUID(), param('blackoutId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    await resourcesService.removeBlackout(
      req.params.businessId as string,
      req.params.blackoutId as string,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, null, 200, 'Bakım kaydı silindi');
  }),
);

resourcesRouter.patch(
  '/:resourceId',
  authenticate,
  [
    param('businessId').isUUID(),
    param('resourceId').isUUID(),
    body('name').optional().trim().notEmpty().isLength({ max: 100 }),
    body('type').optional().isIn(['ROOM', 'EQUIPMENT', 'OTHER']),
    body('capacity').optional().isInt({ min: 1, max: 100 }),
    body('notes').optional({ values: 'null' }).isString().isLength({ max: 500 }),
    body('sortOrder').optional().isInt({ min: 0, max: 10_000 }),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const resource = await resourcesService.update(
      req.params.businessId as string,
      req.params.resourceId as string,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, resource, 200, 'Kaynak güncellendi');
  }),
);

resourcesRouter.delete(
  '/:resourceId',
  authenticate,
  [param('businessId').isUUID(), param('resourceId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    await resourcesService.remove(
      req.params.businessId as string,
      req.params.resourceId as string,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, null, 200, 'Kaynak silindi');
  }),
);

// Bakim / kullanim disi donemi.
resourcesRouter.post(
  '/:resourceId/blackouts',
  authenticate,
  [
    param('businessId').isUUID(),
    param('resourceId').isUUID(),
    body('startsAt').isISO8601(),
    body('endsAt').isISO8601(),
    body('reason').optional({ values: 'null' }).isString().isLength({ max: 200 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const payload = req.body as { startsAt: string; endsAt: string; reason?: string | null };
    const blackout = await resourcesService.addBlackout(
      req.params.businessId as string,
      req.params.resourceId as string,
      req.user!.userId,
      req.user!.role,
      {
        startsAt: new Date(payload.startsAt),
        endsAt: new Date(payload.endsAt),
        reason: payload.reason,
      },
    );
    sendSuccess(res, blackout, 201, 'Bakım kaydı eklendi');
  }),
);
