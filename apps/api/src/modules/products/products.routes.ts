import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { getIstanbulDateRange } from '../../utils/time.js';
import { productsService } from './products.service.js';

export const productsRouter = Router({ mergeParams: true });

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

productsRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), query('critical').optional().isBoolean()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const products = await productsService.list(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      req.query.critical === 'true',
    );
    sendSuccess(res, products);
  }),
);

productsRouter.post(
  '/',
  authenticate,
  [
    param('businessId').isUUID(),
    body('name').trim().notEmpty().isLength({ max: 200 }),
    body('supplierId').optional({ values: 'null' }).isUUID(),
    body('barcode').optional({ values: 'null' }).isString().isLength({ max: 64 }),
    body('unit').optional().isString().isLength({ max: 20 }),
    // Tutarlar KURUS.
    body('purchasePrice').optional().isInt({ min: 0 }),
    body('salePrice').optional().isInt({ min: 0 }),
    body('vatRate').optional().isInt({ min: 0, max: 100 }),
    body('criticalLevel').optional().isInt({ min: 0 }),
    body('isConsumable').optional().isBoolean(),
    body('openingStock').optional().isInt({ min: -100_000, max: 100_000 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const product = await productsService.create(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, product, 201, 'Ürün eklendi');
  }),
);

// Sabit yollar '/:productId' rotalarindan ONCE.
// Sabit yol; '/:productId' rotalarindan ONCE tanimli olmali.
productsRouter.get(
  '/by-barcode/:barcode',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    // Barkod standartlari 8-14 hane; QR ve ic kodlar daha uzun olabildigi
    // icin ust sinir urun alanindakiyle ayni (64).
    param('barcode').isString().trim().isLength({ min: 1, max: 64 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const product = await productsService.findByBarcode(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      req.params.barcode as string,
    );
    // Bulunamadi = null. Bkz. findByBarcode: bilinmeyen kod hata degil, soru.
    sendSuccess(res, product);
  }),
);

productsRouter.get(
  '/movements',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    query('productId').optional().isUUID(),
    query('limit').optional().isInt({ min: 1, max: 500 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const movements = await productsService.listMovements(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      {
        productId: req.query.productId as string | undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      },
    );
    sendSuccess(res, movements);
  }),
);

productsRouter.get(
  '/report',
  authenticate,
  [
    param('businessId').isUUID(),
    query('from').matches(datePattern),
    query('to').matches(datePattern),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const report = await productsService.report(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      getIstanbulDateRange(req.query.from as string).start,
      getIstanbulDateRange(req.query.to as string).end,
    );
    sendSuccess(res, report);
  }),
);

// Hizmetin kayitli sarf recetesini oku. Arayuz secimi geri gosterebilsin diye.
productsRouter.get(
  '/service-usages/:serviceId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('serviceId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.PRODUCTS_VIEW);
    const usages = await prisma.serviceProductUsage.findMany({
      where: { serviceId: req.params.serviceId as string, product: { businessId } },
      select: { productId: true, quantity: true },
    });
    sendSuccess(res, { serviceId: req.params.serviceId, usages });
  }),
);

// Hizmetin sarf malzeme recetesi.
productsRouter.put(
  '/service-usages/:serviceId',
  authenticate,
  [
    param('businessId').isUUID(),
    param('serviceId').isUUID(),
    body('usages').isArray({ max: 30 }),
    body('usages.*.productId').isUUID(),
    body('usages.*.quantity').isInt({ min: 1, max: 1000 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    const serviceId = req.params.serviceId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    // Sarf recetesi urun tarafinin bir alani: PRODUCTS_MANAGE aciklamasinda
    // "fiyat ve recete duzenleyebilir" diyor.
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.PRODUCTS_MANAGE);

    const service = await prisma.service.findFirst({
      where: { id: serviceId, businessId },
      select: { id: true },
    });
    if (!service) throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const usages = (req.body as { usages: { productId: string; quantity: number }[] }).usages;
    if (usages.length > 0) {
      const owned = await prisma.product.findMany({
        where: { id: { in: usages.map((usage) => usage.productId) }, businessId },
        select: { id: true },
      });
      if (owned.length !== usages.length) {
        throw new AppError('Ürün bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.serviceProductUsage.deleteMany({ where: { serviceId } });
      if (usages.length > 0) {
        await tx.serviceProductUsage.createMany({
          data: usages.map((usage) => ({ serviceId, ...usage })),
        });
      }
    });

    sendSuccess(res, { serviceId, usages }, 200, 'Hizmetin sarf malzemeleri güncellendi');
  }),
);

productsRouter.patch(
  '/:productId',
  authenticate,
  [
    param('businessId').isUUID(),
    param('productId').isUUID(),
    body('name').optional().trim().notEmpty().isLength({ max: 200 }),
    body('supplierId').optional({ values: 'null' }).isUUID(),
    body('barcode').optional({ values: 'null' }).isString().isLength({ max: 64 }),
    body('unit').optional().isString().isLength({ max: 20 }),
    body('purchasePrice').optional().isInt({ min: 0 }),
    body('salePrice').optional().isInt({ min: 0 }),
    body('vatRate').optional().isInt({ min: 0, max: 100 }),
    body('criticalLevel').optional().isInt({ min: 0 }),
    body('isConsumable').optional().isBoolean(),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const product = await productsService.update(
      req.params.businessId as string,
      req.params.productId as string,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, product, 200, 'Ürün güncellendi');
  }),
);

productsRouter.post(
  '/:productId/movements',
  authenticate,
  [
    param('businessId').isUUID(),
    param('productId').isUUID(),
    body('type').isIn(['PURCHASE', 'ADJUSTMENT', 'WASTE', 'CONSUMPTION']),
    body('quantity').isInt({ min: -100_000, max: 100_000 }),
    body('unitCost').optional({ values: 'null' }).isInt({ min: 0 }),
    body('reason').optional({ values: 'null' }).isString().isLength({ max: 200 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const product = await productsService.addMovement(
      req.params.businessId as string,
      req.params.productId as string,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, product, 201, 'Stok hareketi kaydedildi');
  }),
);
