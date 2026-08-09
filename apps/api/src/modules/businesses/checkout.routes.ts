import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { PaymentMethod } from '@prisma/client';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { assertBusinessMember, isBusinessCustomer } from '../../lib/business-access.js';
import { resolveCheckoutStaffScope } from './checkout-scope.js';
import { calculateCheckoutTotal, canManageCheckout } from './checkout-policy.js';
import { packagesService } from '../packages/packages.service.js';

export const checkoutRouter = Router({ mergeParams: true });

const PAYMENT_METHODS = Object.values(PaymentMethod);

async function assertCanManageCheckout(input: {
  businessId: string;
  userId: string;
  role: 'BUSINESS_OWNER' | 'STAFF';
  checkoutStaffId: string | null;
}) {
  const ownStaff = input.role === 'STAFF'
    ? await prisma.staff.findFirst({
        where: { businessId: input.businessId, userId: input.userId, isActive: true },
        select: { id: true },
      })
    : null;

  if (!canManageCheckout(input.role, ownStaff?.id, input.checkoutStaffId)) {
    throw new AppError('Bu checkout kaydı üzerinde yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
  }
}

// GET /api/businesses/:businessId/checkouts
checkoutRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    query('from').optional().isISO8601(),
    query('to').optional().isISO8601(),
    query('staffId').optional().isUUID(),
    query('paymentMethod').optional().isIn(PAYMENT_METHODS),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const q = req.query as Record<string, string | undefined>;
    const from = q.from;
    const to   = q.to;
    let   staffId       = q.staffId;
    const paymentMethod = q.paymentMethod;
    const mine = q.mine === 'true' || q.mine === '1';
    const page  = parseInt(q.page  ?? '1');
    const limit = parseInt(q.limit ?? '20');
    const skip  = (page - 1) * limit;

    // ── Kişisel görünüm ──────────────────────────────────────────────────────
    // - STAFF: her zaman sadece kendi checkout'larını görür (staffId param'ı override edilir)
    // - OWNER + mine=true: kendi staff profili
    if (req.user!.role === 'STAFF' || (req.user!.role === 'BUSINESS_OWNER' && mine)) {
      const ownStaff = await prisma.staff.findFirst({
        where: { businessId, userId: req.user!.userId, isActive: true },
      });
      const scope = resolveCheckoutStaffScope(req.user!.role, mine, ownStaff?.id);
      if (scope.empty) {
        sendSuccess(res, {
          total: 0,
          checkouts: [],
          summary: { totalRevenue: 0, totalTips: 0, totalSubtotal: 0, totalDiscount: 0, count: 0 },
        });
        return;
      }
      staffId = scope.staffId;
    }

    const where = {
      businessId,
      ...(staffId       ? { staffId }                          : {}),
      ...(paymentMethod ? { paymentMethod: paymentMethod as PaymentMethod } : {}),
      ...(from || to    ? {
        checkedOutAt: {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to   ? { lte: new Date(to) }   : {}),
        },
      } : {}),
    };

    const [total, checkouts, summary] = await Promise.all([
      prisma.checkout.count({ where }),
      prisma.checkout.findMany({
        where,
        skip,
        take: limit,
        orderBy: { checkedOutAt: 'desc' },
        include: {
          staff:    { select: { firstName: true, lastName: true, color: true } },
          customer: { select: { firstName: true, lastName: true, avatarUrl: true } },
          appointment: { select: { id: true, startTime: true } },
        },
      }),
      prisma.checkout.aggregate({
        where,
        _sum: { total: true, tipAmount: true, subtotal: true, discount: true },
        _count: true,
      }),
    ]);

    sendSuccess(res, {
      total,
      checkouts,
      summary: {
        totalRevenue: summary._sum.total ?? 0,
        totalTips:    summary._sum.tipAmount ?? 0,
        totalSubtotal: summary._sum.subtotal ?? 0,
        totalDiscount: summary._sum.discount ?? 0,
        count:         summary._count,
      },
    });
  }),
);

// GET /api/businesses/:businessId/checkouts/:checkoutId
checkoutRouter.get(
  '/:checkoutId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID(), param('checkoutId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId  = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const checkoutId  = req.params.checkoutId as string;
    const checkout = await prisma.checkout.findFirst({
      where: { id: checkoutId, businessId },
      include: {
        staff:       { select: { firstName: true, lastName: true, color: true } },
        customer:    { select: { firstName: true, lastName: true, avatarUrl: true, phone: true, email: true } },
        appointment: { select: { id: true, startTime: true, service: { select: { name: true } } } },
      },
    });
    if (!checkout) throw new AppError('Checkout bulunamadı', 404, ErrorCodes.NOT_FOUND);
    await assertCanManageCheckout({
      businessId,
      userId: req.user!.userId,
      role: req.user!.role as 'BUSINESS_OWNER' | 'STAFF',
      checkoutStaffId: checkout.staffId,
    });
    sendSuccess(res, checkout);
  }),
);

// POST /api/businesses/:businessId/checkouts
checkoutRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    body('appointmentId').optional({ values: 'falsy' }).isUUID(),
    body('staffId').optional({ values: 'falsy' }).isUUID(),
    body('customerId').optional({ values: 'falsy' }).isUUID(),
    body('manualCustomerId').optional({ values: 'falsy' }).isUUID(),
    body('subtotal').isInt({ min: 0 }),
    body('discount').optional().isInt({ min: 0 }),
    body('tipAmount').optional().isInt({ min: 0 }),
    body('tipStaffId').optional({ values: 'falsy' }).isUUID(),
    body('paymentMethod').isIn(PAYMENT_METHODS),
    body('notes').optional({ values: 'falsy' }).isString(),
    body('serviceName').optional({ values: 'falsy' }).isString(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const raw = req.body as {
      appointmentId?: string; staffId?: string; customerId?: string; manualCustomerId?: string;
      subtotal: number; discount?: number; tipAmount?: number; tipStaffId?: string;
      paymentMethod: PaymentMethod; notes?: string; serviceName?: string;
    };

    // Boş string'leri undefined yap — Prisma UUID foreign key hatasını önle
    const toUuid = (v?: string) => (v && v.trim() ? v.trim() : undefined);

    const appointmentId    = toUuid(raw.appointmentId);
    let staffId            = toUuid(raw.staffId);
    const customerId       = toUuid(raw.customerId);
    const manualCustomerId = toUuid(raw.manualCustomerId);
    const tipStaffId       = toUuid(raw.tipStaffId);
    const subtotal         = raw.subtotal;
    const discount         = raw.discount ?? 0;
    const tipAmount        = raw.tipAmount ?? 0;
    const paymentMethod    = raw.paymentMethod;
    const notes            = raw.notes;
    const serviceName      = raw.serviceName;

    if (req.user!.role === 'STAFF' || !staffId) {
      const ownStaff = await prisma.staff.findFirst({
        where: { businessId, userId: req.user!.userId, isActive: true },
        select: { id: true },
      });
      if (req.user!.role === 'STAFF' && !ownStaff) {
        throw new AppError('Aktif personel profiliniz bulunamadı', 403, ErrorCodes.FORBIDDEN);
      }
      if (ownStaff) staffId = ownStaff.id;
    }

    const total = calculateCheckoutTotal({ subtotal, discount, tipAmount });
    if (total < 0) {
      throw new AppError('İndirim toplam tutardan yüksek olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }

    // Referans bütünlüğü: body'den gelen tüm id'ler bu işletmeye ait olmalı.
    // Aksi halde owner, rastgele bir customerId (User) referanslayıp tekil checkout
    // GET'inden o kullanıcının telefon/e-postasını okuyabilir ya da başka işletmenin
    // personeline ciro/bahşiş yazabilirdi.
    if (staffId) {
      const s = await prisma.staff.findFirst({ where: { id: staffId, businessId }, select: { id: true } });
      if (!s) throw new AppError('Personel bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (tipStaffId) {
      const s = await prisma.staff.findFirst({ where: { id: tipStaffId, businessId }, select: { id: true } });
      if (!s) throw new AppError('Bahşiş personeli bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (manualCustomerId) {
      const m = await prisma.manualCustomer.findFirst({ where: { id: manualCustomerId, businessId }, select: { id: true } });
      if (!m) throw new AppError('Müşteri bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (customerId && !(await isBusinessCustomer(customerId, businessId))) {
      throw new AppError('Müşteri bu işletmeye ait değil', 403, ErrorCodes.FORBIDDEN);
    }

    const checkout = await prisma.$transaction(async (tx) => {
      if (appointmentId) {
        const appt = await tx.appointment.findFirst({
          where: { id: appointmentId, businessId },
          select: { id: true },
        });
        if (!appt) throw new AppError('Randevu bulunamadı', 404, ErrorCodes.NOT_FOUND);
        await tx.appointment.update({ where: { id: appointmentId }, data: { status: 'COMPLETED' } });
        await packagesService.settleAppointmentInTransaction(
          tx, appointmentId, 'CONSUME', { userId: req.user!.userId },
        );
      }
      return tx.checkout.create({
        data: {
          businessId, appointmentId, staffId, customerId, manualCustomerId,
          subtotal, discount, tipAmount, tipStaffId,
          total, paymentMethod, notes, serviceName,
        },
        include: {
          staff: { select: { firstName: true, lastName: true } },
          customer: { select: { firstName: true, lastName: true } },
        },
      });
    }, { isolationLevel: 'Serializable' });

    sendSuccess(res, checkout, 201);
  }),
);

// PATCH /api/businesses/:businessId/checkouts/:checkoutId
checkoutRouter.patch(
  '/:checkoutId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    param('checkoutId').isUUID(),
    body('subtotal').optional().isInt({ min: 0 }),
    body('discount').optional().isInt({ min: 0 }),
    body('tipAmount').optional().isInt({ min: 0 }),
    body('paymentMethod').optional().isIn(PAYMENT_METHODS),
    body('notes').optional({ values: 'null' }).isString().isLength({ max: 1000 }),
    body('serviceName').optional({ values: 'null' }).isString().isLength({ max: 200 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    const checkoutId = req.params.checkoutId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);

    const existing = await prisma.checkout.findFirst({
      where: { id: checkoutId, businessId },
      select: {
        id: true,
        staffId: true,
        subtotal: true,
        discount: true,
        tipAmount: true,
      },
    });
    if (!existing) throw new AppError('Checkout bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await assertCanManageCheckout({
      businessId,
      userId: req.user!.userId,
      role: req.user!.role as 'BUSINESS_OWNER' | 'STAFF',
      checkoutStaffId: existing.staffId,
    });

    const raw = req.body as {
      subtotal?: number;
      discount?: number;
      tipAmount?: number;
      paymentMethod?: PaymentMethod;
      notes?: string | null;
      serviceName?: string | null;
    };
    const subtotal = raw.subtotal ?? existing.subtotal;
    const discount = raw.discount ?? existing.discount;
    const tipAmount = raw.tipAmount ?? existing.tipAmount;
    const total = calculateCheckoutTotal({ subtotal, discount, tipAmount });
    if (total < 0) {
      throw new AppError('İndirim toplam tutardan yüksek olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const checkout = await prisma.checkout.update({
      where: { id: checkoutId },
      data: {
        subtotal,
        discount,
        tipAmount,
        total,
        ...(raw.paymentMethod !== undefined ? { paymentMethod: raw.paymentMethod } : {}),
        ...(raw.notes !== undefined ? { notes: raw.notes?.trim() || null } : {}),
        ...(raw.serviceName !== undefined ? { serviceName: raw.serviceName?.trim() || null } : {}),
      },
      include: {
        staff: { select: { firstName: true, lastName: true, color: true } },
        customer: { select: { firstName: true, lastName: true, avatarUrl: true } },
        appointment: { select: { id: true, startTime: true } },
      },
    });

    sendSuccess(res, checkout);
  }),
);

// DELETE /api/businesses/:businessId/checkouts/:checkoutId
checkoutRouter.delete(
  '/:checkoutId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID(), param('checkoutId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    const checkoutId = req.params.checkoutId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);

    const existing = await prisma.checkout.findFirst({
      where: { id: checkoutId, businessId },
      select: { id: true, staffId: true },
    });
    if (!existing) throw new AppError('Checkout bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await assertCanManageCheckout({
      businessId,
      userId: req.user!.userId,
      role: req.user!.role as 'BUSINESS_OWNER' | 'STAFF',
      checkoutStaffId: existing.staffId,
    });

    await prisma.checkout.delete({ where: { id: checkoutId } });
    sendSuccess(res, { id: checkoutId });
  }),
);
