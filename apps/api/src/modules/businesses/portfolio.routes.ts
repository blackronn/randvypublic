import { Router } from 'express';
import { body, param } from 'express-validator';
import { prisma } from '@appointly/database';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { isAllowedStoredImageUrl } from '../../utils/url-validation.js';

const MAX_PORTFOLIO_IMAGES = 10;

export const portfolioRouter = Router({ mergeParams: true });

const businessIdValidator = [param('businessId').isUUID()];
const imageIdValidator = [param('businessId').isUUID(), param('imageId').isUUID()];

portfolioRouter.get(
  '/',
  businessIdValidator,
  validateRequest,
  asyncHandler(async (req, res) => {
    const items = await prisma.businessPortfolioImage.findMany({
      where: { businessId: req.params.businessId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        url: true,
        caption: true,
        sortOrder: true,
        staffId: true,
        serviceId: true,
        createdAt: true,
      },
    });
    sendSuccess(res, items);
  }),
);

portfolioRouter.post(
  '/',
  authenticate,
  [
    param('businessId').isUUID(),
    body('url').custom(isAllowedStoredImageUrl),
    body('caption').optional({ values: 'falsy' }).isString().trim().isLength({ max: 160 }),
    body('staffId').optional({ values: 'falsy' }).isUUID(),
    body('serviceId').optional({ values: 'falsy' }).isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.PORTFOLIO_MANAGE);

    const count = await prisma.businessPortfolioImage.count({ where: { businessId } });
    if (count >= MAX_PORTFOLIO_IMAGES) {
      throw new AppError(
        `Portfolyo en fazla ${MAX_PORTFOLIO_IMAGES} fotoğraf içerebilir`,
        400,
        ErrorCodes.BAD_REQUEST,
      );
    }

    const [staff, service] = await Promise.all([
      req.body.staffId
        ? prisma.staff.findFirst({ where: { id: req.body.staffId, businessId, isActive: true }, select: { id: true } })
        : Promise.resolve(null),
      req.body.serviceId
        ? prisma.service.findFirst({ where: { id: req.body.serviceId, businessId, isActive: true }, select: { id: true } })
        : Promise.resolve(null),
    ]);

    if (req.body.staffId && !staff) {
      throw new AppError('Personel bu işletmeye ait değil', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if (req.body.serviceId && !service) {
      throw new AppError('Hizmet bu işletmeye ait değil', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const image = await prisma.businessPortfolioImage.create({
      data: {
        businessId,
        url: req.body.url,
        caption: req.body.caption?.trim() || null,
        staffId: req.body.staffId || null,
        serviceId: req.body.serviceId || null,
        sortOrder: count,
      },
    });
    sendSuccess(res, image, 201, 'Portfolyo fotoğrafı eklendi');
  }),
);

portfolioRouter.patch(
  '/:imageId',
  authenticate,
  [
    param('businessId').isUUID(),
    param('imageId').isUUID(),
    body('caption').optional({ values: 'null' }).isString().trim().isLength({ max: 160 }),
    body('sortOrder').optional().isInt({ min: 0, max: 100 }).toInt(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.PORTFOLIO_MANAGE);

    const existing = await prisma.businessPortfolioImage.findFirst({
      where: { id: req.params.imageId, businessId },
      select: { id: true },
    });
    if (!existing) throw new AppError('Portfolyo fotoğrafı bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const image = await prisma.businessPortfolioImage.update({
      where: { id: existing.id },
      data: {
        ...(req.body.caption !== undefined && { caption: req.body.caption?.trim() || null }),
        ...(req.body.sortOrder !== undefined && { sortOrder: req.body.sortOrder }),
      },
    });
    sendSuccess(res, image, 200, 'Portfolyo fotoğrafı güncellendi');
  }),
);

portfolioRouter.delete(
  '/:imageId',
  authenticate,
  imageIdValidator,
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.PORTFOLIO_MANAGE);

    const deleted = await prisma.businessPortfolioImage.deleteMany({
      where: { id: req.params.imageId, businessId },
    });
    if (deleted.count !== 1) {
      throw new AppError('Portfolyo fotoğrafı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    sendSuccess(res, null, 200, 'Portfolyo fotoğrafı silindi');
  }),
);
