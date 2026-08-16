import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { normalizePhone, linkManualToExistingUser, phoneVariants } from '../../utils/phone.js';
import { assertBusinessMember } from '../../lib/business-access.js';

export const customersRouter = Router({ mergeParams: true });

// GET /api/businesses/:businessId/manual-customers
customersRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    query('search').optional().isString(),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const search = (req.query.search as string | undefined)?.trim();
    const page  = parseInt((req.query.page  as string | undefined) ?? '1');
    const limit = parseInt((req.query.limit as string | undefined) ?? '50');
    const skip  = (page - 1) * limit;

    const where = {
      businessId,
      isActive: true,
      ...(search
        ? {
            OR: [
              { firstName:  { contains: search, mode: 'insensitive' as const } },
              { lastName:   { contains: search, mode: 'insensitive' as const } },
              { phone:      { contains: search } },
              { email:      { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, customers] = await Promise.all([
      prisma.manualCustomer.count({ where }),
      prisma.manualCustomer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { linkedUser: { select: { id: true, avatarUrl: true, email: true } } },
      }),
    ]);

    type Stat = { totalAppointments: number; totalSpent: number; lastAppointmentAt: Date | null };

    const linkedUserIds = customers
      .map((c) => c.linkedUser?.id)
      .filter((id): id is string => !!id);
    const statsByManualCustomer = new Map<string, Stat>();
    const manualCustomerIds = customers.map((customer) => customer.id);
    const customerIdByLinkedUser = new Map(
      customers.flatMap((customer) => customer.linkedUser?.id ? [[customer.linkedUser.id, customer.id] as const] : []),
    );
    const relatedAppointments = await prisma.appointment.findMany({
      where: {
        businessId,
        OR: [
          { manualCustomerId: { in: manualCustomerIds } },
          ...(linkedUserIds.length ? [{ customerId: { in: linkedUserIds } }] : []),
        ],
        status: { in: ['COMPLETED', 'CONFIRMED', 'PENDING'] },
      },
      select: { id: true, manualCustomerId: true, customerId: true, totalPrice: true, startTime: true, status: true },
    });
    for (const a of relatedAppointments) {
      const targetCustomerId = a.manualCustomerId ?? (a.customerId ? customerIdByLinkedUser.get(a.customerId) : undefined);
      if (!targetCustomerId) continue;
      const cur = statsByManualCustomer.get(targetCustomerId) ?? { totalAppointments: 0, totalSpent: 0, lastAppointmentAt: null };
      cur.totalAppointments += 1;
      if (a.status === 'COMPLETED') cur.totalSpent += Number(a.totalPrice ?? 0);
      if (!cur.lastAppointmentAt || a.startTime > cur.lastAppointmentAt) {
        cur.lastAppointmentAt = a.startTime;
      }
      statsByManualCustomer.set(targetCustomerId, cur);
    }

    const enriched = customers.map((c) => {
      const sourceStat = statsByManualCustomer.get(c.id);
      const merged: Stat = {
        totalAppointments: sourceStat?.totalAppointments ?? 0,
        totalSpent: sourceStat?.totalSpent ?? 0,
        lastAppointmentAt: sourceStat?.lastAppointmentAt ?? null,
      };

      return {
        ...c,
        totalAppointments: merged.totalAppointments,
        totalSpent: merged.totalSpent,
        lastAppointmentAt: merged.lastAppointmentAt,
      };
    });

    sendSuccess(res, { total, customers: enriched });
  }),
);

// POST /api/businesses/:businessId/manual-customers
customersRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    body('firstName').trim().notEmpty(),
    body('lastName').optional({ values: 'falsy' }).isString(),
    body('phone')
      .isString()
      .withMessage('Telefon zorunludur')
      .trim()
      .notEmpty()
      .withMessage('Telefon zorunludur'),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('notes').optional({ values: 'falsy' }).isString().isLength({ max: 1000 }),
    body('tags').optional().isArray(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const { firstName, lastName, phone, email, notes, tags } = req.body as {
      firstName: string; lastName?: string; phone: string; email?: string;
      notes?: string; tags?: string[];
    };

    // Telefon normalize: daima +90XXXXXXXXXX
    const normalizedPhone = normalizePhone(phone) ?? undefined;
    const phoneDigits = normalizedPhone?.replace(/\D/g, '') ?? '';
    if (!normalizedPhone || phoneDigits.length < 10 || phoneDigits.length > 15) {
      throw new AppError('Geçerli bir telefon numarası girin', 422, ErrorCodes.VALIDATION_ERROR);
    }

    // Aynı business'ta aynı telefon var mı? (eski farklı formatları da yakala)
    if (normalizedPhone) {
      const variants = phoneVariants(normalizedPhone);
      const existing = await prisma.manualCustomer.findFirst({
        where: { businessId, isActive: true, phone: { in: variants } },
      });
      if (existing) {
        throw new AppError(
          `Bu telefon numarasıyla ${existing.firstName} ${existing.lastName ?? ''} adlı müşteri zaten mevcut`,
          409,
          ErrorCodes.CONFLICT,
        );
      }

      // Aynı işletmenin app müşterilerinde de var mı (randevu almış)?
      const appUserBooked = await prisma.user.findFirst({
        where: {
          phone: { in: variants },
          appointments: { some: { businessId } },
        },
        select: { id: true, firstName: true, lastName: true },
      });
      if (appUserBooked) {
        throw new AppError(
          `Bu numara zaten uygulama üzerinden randevu alan ${appUserBooked.firstName} ${appUserBooked.lastName ?? ''} müşteriye ait`,
          409,
          ErrorCodes.CONFLICT,
        );
      }
    }

    const customer = await prisma.manualCustomer.create({
      data: {
        businessId,
        firstName,
        lastName,
        phone: normalizedPhone,
        email,
        notes,
        tags: tags ?? [],
        nameEditedByBusiness: true,
      },
    });

    // App user varsa linkle
    if (normalizedPhone) await linkManualToExistingUser(customer.id, normalizedPhone);

    sendSuccess(res, customer, 201);
  }),
);

// PATCH /api/businesses/:businessId/manual-customers/:customerId
customersRouter.patch(
  '/:customerId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    param('customerId').isUUID(),
    body('firstName').optional().trim().notEmpty(),
    body('lastName').optional({ values: 'falsy' }).isString(),
    body('phone').optional({ values: 'falsy' }).isString(),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('notes').optional({ values: 'falsy' }).isString().isLength({ max: 1000 }),
    body('tags').optional().isArray(),
    body('isBlocked').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const customerId = req.params.customerId as string;
    const body = req.body as {
      firstName?: string; lastName?: string; phone?: string;
      email?: string; notes?: string; tags?: string[]; isBlocked?: boolean;
    };

    if (body.isBlocked !== undefined && req.user!.role !== 'BUSINESS_OWNER') {
      throw new AppError(
        'Müşteri engelleme yetkisi yalnızca işletme sahibine aittir',
        403,
        ErrorCodes.FORBIDDEN,
      );
    }

    const customer = await prisma.manualCustomer.findFirst({
      where: { id: customerId, businessId },
    });
    if (!customer) throw new AppError('Müşteri bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Mass-assignment koruması: SADECE izin verilen alanlar yazılır. Aksi halde
    // body'ye eklenen businessId / linkedUserId / isActive gibi alanlar başka
    // tenant'a taşıma veya rastgele kullanıcı bağlama için kötüye kullanılabilirdi.
    const data: Record<string, unknown> = {};
    if (body.firstName !== undefined) data.firstName = body.firstName;
    if (body.lastName !== undefined) data.lastName = body.lastName;
    if (body.firstName !== undefined || body.lastName !== undefined) {
      data.nameEditedByBusiness = true;
    }
    if (body.email !== undefined) data.email = body.email;
    if (body.notes !== undefined) data.notes = body.notes;
    if (body.tags !== undefined) data.tags = body.tags;
    if (body.isBlocked !== undefined) data.isBlocked = body.isBlocked;

    // Telefon normalize edilerek kaydedilir
    let normalizedPhone: string | undefined;
    if (typeof body.phone === 'string' && body.phone.trim()) {
      normalizedPhone = normalizePhone(body.phone) ?? undefined;
      data.phone = normalizedPhone;
    }

    const updated = await prisma.manualCustomer.update({
      where: { id: customerId },
      data,
    });

    if (normalizedPhone) await linkManualToExistingUser(customerId, normalizedPhone);

    sendSuccess(res, updated);
  }),
);

// DELETE /api/businesses/:businessId/manual-customers/:customerId
customersRouter.delete(
  '/:customerId',
  authenticate,
  requireRole('BUSINESS_OWNER'),
  [param('businessId').isUUID(), param('customerId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const customerId = req.params.customerId as string;
    const customer = await prisma.manualCustomer.findFirst({
      where: { id: customerId, businessId },
    });
    if (!customer) throw new AppError('Müşteri bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await prisma.manualCustomer.update({
      where: { id: customerId },
      data: { isActive: false },
    });

    sendSuccess(res, null);
  }),
);

// GET /api/businesses/:businessId/manual-customers/:customerId
customersRouter.get(
  '/:customerId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID(), param('customerId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const customerId = req.params.customerId as string;
    const customer = await prisma.manualCustomer.findFirst({
      where: { id: customerId, businessId },
      include: { linkedUser: { select: { avatarUrl: true, email: true, appointments: {
        where: { businessId },
        orderBy: { startTime: 'desc' },
        take: 20,
        select: { id: true, startTime: true, endTime: true, status: true, totalPrice: true,
          service: { select: { name: true } }, staff: { select: { firstName: true, lastName: true } } },
      } } } },
    });
    if (!customer) throw new AppError('Müşteri bulunamadı', 404, ErrorCodes.NOT_FOUND);
    sendSuccess(res, customer);
  }),
);
