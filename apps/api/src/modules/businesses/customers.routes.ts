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

    // 1) linkedUser üzerinden gelen istatistikler (gerçek User hesabı bağlı)
    const linkedUserIds = customers
      .map((c) => c.linkedUser?.id)
      .filter((id): id is string => !!id);
    const statsByUser = new Map<string, Stat>();

    if (linkedUserIds.length > 0) {
      const completed = await prisma.appointment.findMany({
        where: {
          businessId,
          customerId: { in: linkedUserIds },
          status: { in: ['COMPLETED', 'CONFIRMED', 'PENDING'] },
        },
        select: { customerId: true, totalPrice: true, startTime: true, status: true },
      });
      for (const a of completed) {
        if (!a.customerId) continue;
        const cur = statsByUser.get(a.customerId) ?? { totalAppointments: 0, totalSpent: 0, lastAppointmentAt: null };
        cur.totalAppointments += 1;
        if (a.status === 'COMPLETED') cur.totalSpent += Number(a.totalPrice ?? 0);
        if (!cur.lastAppointmentAt || a.startTime > cur.lastAppointmentAt) {
          cur.lastAppointmentAt = a.startTime;
        }
        statsByUser.set(a.customerId, cur);
      }
    }

    // 2) walkInName eşleşmesi üzerinden gelen istatistikler (misafir randevuları)
    //    ManualCustomer'a bağlı user yoksa, walkInName ile randevu eşleştirmesi yap
    const statsByName = new Map<string, Stat>();
    const allWalkIn = await prisma.appointment.findMany({
      where: {
        businessId,
        walkInName: { not: null },
        status: { in: ['COMPLETED', 'CONFIRMED', 'PENDING'] },
      },
      select: { walkInName: true, totalPrice: true, startTime: true, status: true },
    });
    for (const a of allWalkIn) {
      if (!a.walkInName) continue;
      const key = a.walkInName.trim().toLocaleLowerCase('tr-TR');
      const cur = statsByName.get(key) ?? { totalAppointments: 0, totalSpent: 0, lastAppointmentAt: null };
      cur.totalAppointments += 1;
      if (a.status === 'COMPLETED') cur.totalSpent += Number(a.totalPrice ?? 0);
      if (!cur.lastAppointmentAt || a.startTime > cur.lastAppointmentAt) {
        cur.lastAppointmentAt = a.startTime;
      }
      statsByName.set(key, cur);
    }

    const enriched = customers.map((c) => {
      // Önce linkedUser istatistikleri
      const userStat = c.linkedUser?.id ? statsByUser.get(c.linkedUser.id) : undefined;
      // Sonra walkInName istatistikleri (TR-locale lowercase eşleştirme)
      const fullName = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim().toLocaleLowerCase('tr-TR');
      const nameStat = fullName ? statsByName.get(fullName) : undefined;

      // İkisini birleştir (linkedUser + walkInName)
      const merged: Stat = {
        totalAppointments: (userStat?.totalAppointments ?? 0) + (nameStat?.totalAppointments ?? 0),
        totalSpent: (userStat?.totalSpent ?? 0) + (nameStat?.totalSpent ?? 0),
        lastAppointmentAt:
          userStat?.lastAppointmentAt && nameStat?.lastAppointmentAt
            ? (userStat.lastAppointmentAt > nameStat.lastAppointmentAt ? userStat.lastAppointmentAt : nameStat.lastAppointmentAt)
            : (userStat?.lastAppointmentAt ?? nameStat?.lastAppointmentAt ?? null),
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
    body('phone').optional({ values: 'falsy' }).isString(),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('notes').optional({ values: 'falsy' }).isString(),
    body('tags').optional().isArray(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const { firstName, lastName, phone, email, notes, tags } = req.body as {
      firstName: string; lastName?: string; phone?: string; email?: string;
      notes?: string; tags?: string[];
    };

    // Telefon normalize: daima +90XXXXXXXXXX
    const normalizedPhone = phone ? normalizePhone(phone) ?? undefined : undefined;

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
      data: { businessId, firstName, lastName, phone: normalizedPhone, email, notes, tags: tags ?? [] },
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
    body('notes').optional({ values: 'falsy' }).isString(),
    body('tags').optional().isArray(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const customerId = req.params.customerId as string;
    const body = req.body as {
      firstName?: string; lastName?: string; phone?: string;
      email?: string; notes?: string; tags?: string[];
    };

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
    if (body.email !== undefined) data.email = body.email;
    if (body.notes !== undefined) data.notes = body.notes;
    if (body.tags !== undefined) data.tags = body.tags;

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
