import { Router } from 'express';
import { body, param, query } from 'express-validator';
import {
  CheckoutPaymentMethod,
  CheckoutPaymentStatus,
  CustomerPackageStatus,
  PackageStaffScope,
} from '@prisma/client';
import { prisma } from '@appointly/database';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  type StaffPermission,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { packagesService, type PackageActor } from './packages.service.js';

export const packagesRouter = Router({ mergeParams: true });

/**
 * Uyelik + (varsa) yetki kontrolu, ardindan islemi defterde imzalayacak
 * aktoru cozer.
 *
 * `permission` verilmezse yalnizca uyelik aranir. Katalogda PACKAGES_VIEW
 * DIYE BIR ANAHTAR YOK: paket sablonu listesini hem satis yapan hem de
 * sablonu duzenleyen personel goruyor, ikisinden birini sormak digerinin
 * ekranini bosaltirdi. Okuma uclari bu yuzden uyelik seviyesinde kaldi.
 */
async function authorize(
  req: { params: Record<string, string>; user?: { userId: string; role: string } },
  permission?: StaffPermission,
) {
  const businessId = req.params.businessId;
  await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
  if (permission) {
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, permission);
  }
  const staff = await prisma.staff.findFirst({
    where: { businessId, userId: req.user!.userId, isActive: true },
    select: { id: true },
  });
  return { businessId, actor: { userId: req.user!.userId, staffId: staff?.id } satisfies PackageActor };
}

const templateBody = [
  body('name').trim().isLength({ min: 1, max: 120 }),
  body('description').optional({ nullable: true }).isString().isLength({ max: 1000 }),
  body('listPrice').isInt({ min: 0 }),
  body('salePrice').isInt({ min: 0 }),
  body('validityDays').isInt({ min: 1, max: 3650 }),
  body('isActive').optional().isBoolean(),
  body('isOnlinePurchasable').optional().isBoolean(),
  body('staffScope').isIn(Object.values(PackageStaffScope)),
  body('deductOnNoShow').optional().isBoolean(),
  body('isFreezable').optional().isBoolean(),
  body('isTransferable').optional().isBoolean(),
  body('items').isArray({ min: 1, max: 50 }),
  body('items.*.serviceId').isUUID(),
  body('items.*.sessionCount').isInt({ min: 1, max: 10000 }),
  body('selectedStaffIds').optional().isArray({ max: 100 }),
  body('selectedStaffIds.*').isUUID(),
];

packagesRouter.get(
  '/templates', authenticate, [param('businessId').isUUID()], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = await authorize(req);
    sendSuccess(res, await packagesService.listTemplates(businessId));
  }),
);

packagesRouter.post(
  '/templates', authenticate, requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), ...templateBody], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = await authorize(req, STAFF_PERMISSIONS.PACKAGES_TEMPLATES_MANAGE);
    sendSuccess(res, await packagesService.createTemplate(businessId, req.body), 201);
  }),
);

packagesRouter.patch(
  '/templates/:templateId', authenticate, requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(), param('templateId').isUUID(),
    body('name').optional().trim().isLength({ min: 1, max: 120 }),
    body('description').optional({ nullable: true }).isString().isLength({ max: 1000 }),
    body('listPrice').optional().isInt({ min: 0 }), body('salePrice').optional().isInt({ min: 0 }),
    body('validityDays').optional().isInt({ min: 1, max: 3650 }),
    body('isActive').optional().isBoolean(), body('isOnlinePurchasable').optional().isBoolean(),
    body('staffScope').optional().isIn(Object.values(PackageStaffScope)),
    body('deductOnNoShow').optional().isBoolean(), body('isFreezable').optional().isBoolean(),
    body('isTransferable').optional().isBoolean(),
    body('items').optional().isArray({ min: 1, max: 50 }),
    body('items.*.serviceId').isUUID(),
    body('items.*.sessionCount').isInt({ min: 1, max: 10000 }),
    body('selectedStaffIds').optional().isArray({ max: 100 }),
    body('selectedStaffIds.*').isUUID(),
  ], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = await authorize(req, STAFF_PERMISSIONS.PACKAGES_TEMPLATES_MANAGE);
    sendSuccess(res, await packagesService.updateTemplate(businessId, req.params.templateId, req.body));
  }),
);

packagesRouter.delete(
  '/templates/:templateId', authenticate, requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('templateId').isUUID()], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = await authorize(req, STAFF_PERMISSIONS.PACKAGES_TEMPLATES_MANAGE);
    sendSuccess(res, await packagesService.deleteTemplate(businessId, req.params.templateId));
  }),
);

packagesRouter.post(
  '/sales', authenticate, requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(), body('templateId').isUUID(),
    body('customerId').optional({ nullable: true }).isUUID(),
    body('manualCustomerId').optional({ nullable: true }).isUUID(),
    body('phone').optional({ nullable: true }).isString(),
    body('customerName').optional({ nullable: true }).trim().isLength({ min: 1, max: 200 }),
    body('startsOn').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
    body('soldByStaffId').optional({ nullable: true }).isUUID(),
    body('checkoutId').optional({ nullable: true }).isUUID(),
    body('paymentMethod').isIn(Object.values(CheckoutPaymentMethod)),
    body('paymentStatus').optional().isIn(Object.values(CheckoutPaymentStatus)),
    body('discount').optional().isInt({ min: 0 }),
    body('notes').optional({ nullable: true }).isString().isLength({ max: 1000 }),
  ], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, actor } = await authorize(req, STAFF_PERMISSIONS.PACKAGES_SELL);
    sendSuccess(res, await packagesService.sell(businessId, req.body, actor), 201);
  }),
);

packagesRouter.get(
  '/customer-packages', authenticate,
  [
    param('businessId').isUUID(), query('customerId').optional().isUUID(),
    query('manualCustomerId').optional().isUUID(), query('phone').optional().isString(),
    query('status').optional().isIn(Object.values(CustomerPackageStatus)),
  ], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = await authorize(req);
    sendSuccess(res, await packagesService.listCustomerPackages(businessId, req.query));
  }),
);

packagesRouter.get(
  '/customer-packages/:customerPackageId', authenticate,
  [param('businessId').isUUID(), param('customerPackageId').isUUID()], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = await authorize(req);
    sendSuccess(res, await packagesService.getById(businessId, req.params.customerPackageId));
  }),
);

packagesRouter.post(
  '/customer-packages/:customerPackageId/adjustments',
  authenticate, requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(), param('customerPackageId').isUUID(), body('itemId').isUUID(),
    body('direction').isIn(['DEBIT', 'CREDIT']), body('reason').trim().isLength({ min: 1, max: 500 }),
  ], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, actor } = await authorize(req, STAFF_PERMISSIONS.PACKAGES_ADJUST);
    sendSuccess(res, await packagesService.manualAdjust(
      businessId, req.params.customerPackageId, req.body, actor,
    ));
  }),
);

packagesRouter.post(
  '/customer-packages/:customerPackageId/actions',
  authenticate, requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(), param('customerPackageId').isUUID(),
    body('action').isIn(['FREEZE', 'UNFREEZE', 'EXTEND', 'CANCEL', 'FULL_REFUND', 'PARTIAL_REFUND']),
    body('reason').trim().isLength({ min: 1, max: 500 }),
    body('extensionDays').optional().isInt({ min: 1, max: 3650 }),
    // Kismi iade tutari (kurus). Yalnizca PARTIAL_REFUND'da anlamli; zorunlulugu
    // servis dogrular (route "hangi action'da zorunlu" kuralini bilmesin).
    body('amount').optional().isInt({ min: 1 }),
  ], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, actor } = await authorize(req, STAFF_PERMISSIONS.PACKAGES_ADJUST);
    sendSuccess(res, await packagesService.lifecycleAction(
      businessId, req.params.customerPackageId, req.body, actor,
    ));
  }),
);

packagesRouter.put(
  '/appointment-services/:appointmentServiceId/usage',
  authenticate, requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(), param('appointmentServiceId').isUUID(),
    body('customerPackageId').isUUID(), body('itemId').isUUID(),
  ], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, actor } = await authorize(req, STAFF_PERMISSIONS.PACKAGES_SELL);
    sendSuccess(res, await packagesService.bindAppointmentServiceUsage(
      businessId, req.params.appointmentServiceId, req.body, actor,
    ));
  }),
);

packagesRouter.delete(
  '/appointment-services/:appointmentServiceId/usage',
  authenticate, requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('appointmentServiceId').isUUID()], validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, actor } = await authorize(req, STAFF_PERMISSIONS.PACKAGES_SELL);
    sendSuccess(res, await packagesService.releaseAppointmentServiceUsage(
      businessId, req.params.appointmentServiceId, actor,
    ));
  }),
);
