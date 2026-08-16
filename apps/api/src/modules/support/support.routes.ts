import { Router } from 'express';
import { body } from 'express-validator';
import { prisma } from '@appointly/database';
import { SupportTicketPriority, SupportTicketSource } from '@prisma/client';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { supportTicketRateLimiter } from '../../middleware/security-rate-limit.js';

export const supportRouter: Router = Router();

async function resolveTicketBusinessId(
  businessId: string | undefined,
  userId: string,
  role: string,
): Promise<string | null> {
  if (businessId) {
    await assertBusinessMember(businessId, userId, role);
    return businessId;
  }

  if (role === 'BUSINESS_OWNER') {
    const business = await prisma.business.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    });
    return business?.id ?? null;
  }

  if (role === 'STAFF') {
    const staff = await prisma.staff.findFirst({
      where: { userId, isActive: true },
      select: { businessId: true },
      orderBy: { createdAt: 'desc' },
    });
    return staff?.businessId ?? null;
  }

  return null;
}

const createSupportTicketMiddlewares = [
  authenticate,
  supportTicketRateLimiter,
  body('subject')
    .trim()
    .notEmpty()
    .withMessage('Konu zorunludur')
    .isLength({ min: 3, max: 160 })
    .withMessage('Konu 3-160 karakter olmalı'),
  body('description')
    .trim()
    .notEmpty()
    .withMessage('Mesaj zorunludur')
    .isLength({ min: 10, max: 5000 })
    .withMessage('Mesaj 10-5000 karakter olmalı'),
  body('businessId').optional({ values: 'falsy' }).isUUID(),
  body('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
  // Ekran goruntusu opsiyonel; /api/upload/image?type=support ile yuklenen URL'ler.
  body('attachments').optional().isArray({ max: 3 }).withMessage('En fazla 3 görsel eklenebilir'),
  body('attachments.*').isString().isLength({ max: 500 }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const businessId = await resolveTicketBusinessId(req.body.businessId, user.userId, user.role);
    const source = businessId ? SupportTicketSource.BUSINESS : SupportTicketSource.CUSTOMER;

    const ticket = await prisma.supportTicket.create({
      data: {
        subject: req.body.subject,
        description: req.body.description,
        priority: (req.body.priority as SupportTicketPriority | undefined) ?? SupportTicketPriority.MEDIUM,
        source,
        reporterUserId: user.userId,
        businessId,
        attachments: (req.body.attachments as string[] | undefined) ?? [],
      },
      select: {
        id: true,
        subject: true,
        status: true,
        priority: true,
        source: true,
        createdAt: true,
      },
    });

    sendSuccess(res, { ticket }, 201, 'Destek kaydı oluşturuldu');
  }),
];

supportRouter.post('/', createSupportTicketMiddlewares);
supportRouter.post('/tickets', createSupportTicketMiddlewares);
