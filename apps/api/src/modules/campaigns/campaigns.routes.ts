import { Router } from 'express';
import { body, param } from 'express-validator';
import { CampaignDiscountType } from '@prisma/client';
import { prisma } from '@appointly/database';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes, asyncHandler, sendSuccess } from '../../utils/errors.js';

export const campaignsRouter = Router({ mergeParams: true });

const campaignBodyValidators = [
  body('name').trim().notEmpty().isLength({ max: 100 }),
  body('description').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
  body('discountType').isIn(Object.values(CampaignDiscountType)),
  body('discountValue').isFloat({ gt: 0, max: 100000 }),
  body('appliesToAllServices').isBoolean(),
  body('serviceIds').optional().isArray({ max: 100 }),
  body('serviceIds.*').optional().isUUID(),
  body('startAt').isISO8601(),
  body('endAt').isISO8601(),
];

function serializeCampaign(campaign: any) {
  return {
    ...campaign,
    discountValue: Number(campaign.discountValue),
    serviceIds: campaign.services?.map((item: { serviceId: string }) => item.serviceId) ?? [],
    services: campaign.services?.map((item: any) => item.service).filter(Boolean) ?? [],
  };
}

async function validateCampaignInput(businessId: string, bodyValue: any) {
  const startAt = new Date(bodyValue.startAt);
  const endAt = new Date(bodyValue.endAt);
  if (endAt <= startAt) {
    throw new AppError('Kampanya bitiş tarihi başlangıçtan sonra olmalıdır', 422, ErrorCodes.VALIDATION_ERROR);
  }
  const discountValue = Number(bodyValue.discountValue);
  if (bodyValue.discountType === CampaignDiscountType.PERCENTAGE && discountValue > 100) {
    throw new AppError('Yüzde indirimi 100’den büyük olamaz', 422, ErrorCodes.VALIDATION_ERROR);
  }
  const serviceIds = [...new Set(Array.isArray(bodyValue.serviceIds) ? bodyValue.serviceIds : [])] as string[];
  if (!bodyValue.appliesToAllServices && serviceIds.length === 0) {
    throw new AppError('En az bir hizmet seçmelisiniz', 422, ErrorCodes.VALIDATION_ERROR);
  }
  if (serviceIds.length > 0) {
    const count = await prisma.service.count({ where: { businessId, id: { in: serviceIds }, isActive: true } });
    if (count !== serviceIds.length) {
      throw new AppError('Seçilen hizmetlerden biri işletmeye ait değil', 422, ErrorCodes.VALIDATION_ERROR);
    }
  }
  return { startAt, endAt, discountValue, serviceIds };
}

campaignsRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);
    const campaigns = await prisma.campaign.findMany({
      where: { businessId },
      include: { services: { include: { service: { select: { id: true, name: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    sendSuccess(res, campaigns.map(serializeCampaign));
  }),
);

campaignsRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('businessId').isUUID(), ...campaignBodyValidators],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);
    const parsed = await validateCampaignInput(businessId, req.body);
    const campaign = await prisma.campaign.create({
      data: {
        businessId,
        name: req.body.name,
        description: req.body.description || null,
        discountType: req.body.discountType,
        discountValue: parsed.discountValue,
        appliesToAllServices: req.body.appliesToAllServices,
        startAt: parsed.startAt,
        endAt: parsed.endAt,
        services: req.body.appliesToAllServices
          ? undefined
          : { create: parsed.serviceIds.map((serviceId) => ({ serviceId })) },
      },
      include: { services: { include: { service: { select: { id: true, name: true } } } } },
    });
    sendSuccess(res, serializeCampaign(campaign), 201, 'Kampanya oluşturuldu');
  }),
);

campaignsRouter.put(
  '/:campaignId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('businessId').isUUID(), param('campaignId').isUUID(), ...campaignBodyValidators],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);
    const existing = await prisma.campaign.findFirst({ where: { id: req.params.campaignId, businessId } });
    if (!existing) throw new AppError('Kampanya bulunamadı', 404, ErrorCodes.NOT_FOUND);
    const parsed = await validateCampaignInput(businessId, req.body);
    const campaign = await prisma.campaign.update({
      where: { id: existing.id },
      data: {
        name: req.body.name,
        description: req.body.description || null,
        discountType: req.body.discountType,
        discountValue: parsed.discountValue,
        appliesToAllServices: req.body.appliesToAllServices,
        startAt: parsed.startAt,
        endAt: parsed.endAt,
        isActive: req.body.isActive !== false,
        services: {
          deleteMany: {},
          ...(req.body.appliesToAllServices
            ? {}
            : { create: parsed.serviceIds.map((serviceId) => ({ serviceId })) }),
        },
      },
      include: { services: { include: { service: { select: { id: true, name: true } } } } },
    });
    sendSuccess(res, serializeCampaign(campaign), 200, 'Kampanya güncellendi');
  }),
);

campaignsRouter.delete(
  '/:campaignId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('businessId').isUUID(), param('campaignId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);
    const result = await prisma.campaign.updateMany({
      where: { id: req.params.campaignId, businessId },
      data: { isActive: false },
    });
    if (result.count === 0) throw new AppError('Kampanya bulunamadı', 404, ErrorCodes.NOT_FOUND);
    sendSuccess(res, null, 200, 'Kampanya kapatıldı');
  }),
);
