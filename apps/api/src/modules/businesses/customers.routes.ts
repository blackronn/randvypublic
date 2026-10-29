import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { CustomerNameSource } from '@prisma/client';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { normalizePhone, linkManualToExistingUser, phoneVariants } from '../../utils/phone.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import {
  canViewCustomerContact,
  customerContactFor,
  visibleCustomer,
} from '../../lib/customer-visibility.js';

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
    query('limit').optional().isInt({ min: 1, max: 2000 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_VIEW);
    const canSeeContact = canViewCustomerContact(scope);
    const search = (req.query.search as string | undefined)?.trim();
    const page  = parseInt((req.query.page  as string | undefined) ?? '1');
    const limit = parseInt((req.query.limit as string | undefined) ?? '1500');
    const skip  = (page - 1) * limit;

    // Telefon/e-posta uzerinden ARAMA da bir okuma yoludur: yanittan alani
    // kaldirip aramayi acik birakirsak, personel numarayi harf harf deneyerek
    // (contains) geri kurabilir. Yetki yoksa arama ada daraltilir.
    const where = {
      businessId,
      isActive: true,
      ...(search
        ? {
            OR: [
              { firstName:  { contains: search, mode: 'insensitive' as const } },
              { lastName:   { contains: search, mode: 'insensitive' as const } },
              ...(canSeeContact
                ? [
                    { phone: { contains: search } },
                    { email: { contains: search, mode: 'insensitive' as const } },
                  ]
                : []),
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

      // Bagli uygulama kullanicisinin e-postasi da iletisim bilgisidir.
      return visibleCustomer(
        {
          ...c,
          linkedUser: customerContactFor(c.linkedUser, canSeeContact),
          totalAppointments: merged.totalAppointments,
          totalSpent: merged.totalSpent,
          lastAppointmentAt: merged.lastAppointmentAt,
        },
        scope,
      );
    });

    sendSuccess(res, { total, customers: enriched });
  }),
);

/**
 * POST /api/businesses/:businessId/customers/lookup-by-phones
 *
 * Rehberden toplu ekleme oncesi cakisma kontrolu. Verilen numaralardan
 * hangilerinin isletmede zaten kayitli oldugunu, mevcut ismi ve isim
 * kaynagini dondurur; panel bunlarla "hangi isim kalsin" ekranini kurar.
 *
 * Istemci tarafinda karsilastirma yapilamiyor: musteri listesi sayfali
 * geliyor ve telefon farkli formatlarda kayitli olabiliyor.
 */
customersRouter.post(
  '/lookup-by-phones',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    body('phones').isArray({ min: 1, max: 200 }),
    body('phones.*').isString(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    // Rehber aktariminin ilk adimi. Yanit, gonderilen numaralarin deftere
    // kayitli olup olmadigini ve kayitli ismi soyler; bu yuzden ekleme yetkisi
    // degil AKTARIM yetkisi sorulur.
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_IMPORT);

    const rawPhones = (req.body.phones as string[]).slice(0, 200);

    // Gonderilen her numarayi kendi varyantlariyla eslestirebilmek icin
    // varyant -> girdi numarasi haritasi kuruyoruz.
    const variantToInput = new Map<string, string>();
    for (const raw of rawPhones) {
      const normalized = normalizePhone(raw) ?? raw.trim();
      if (!normalized) continue;
      for (const variant of phoneVariants(normalized)) {
        if (!variantToInput.has(variant)) variantToInput.set(variant, raw);
      }
    }

    if (variantToInput.size === 0) {
      sendSuccess(res, { matches: [] });
      return;
    }

    const existing = await prisma.manualCustomer.findMany({
      where: {
        businessId,
        isActive: true,
        phone: { in: [...variantToInput.keys()] },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        nameSource: true,
        linkedUserId: true,
      },
    });

    const matches = existing.flatMap((customer) => {
      const inputPhone = customer.phone ? variantToInput.get(customer.phone) : undefined;
      if (!inputPhone) return [];
      return [{
        inputPhone,
        customerId: customer.id,
        firstName: customer.firstName,
        lastName: customer.lastName,
        nameSource: customer.nameSource,
        isAppUser: !!customer.linkedUserId,
      }];
    });

    sendSuccess(res, { matches });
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
    // Rehberden içe aktarımda 'CONTACT' gönderilir; elle eklemede varsayılan MANUAL.
    body('nameSource').optional().isIn(['MANUAL', 'CONTACT']),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_MANAGE);
    const { firstName, lastName, phone, email, notes, tags, nameSource } = req.body as {
      firstName: string; lastName?: string; phone: string; email?: string;
      notes?: string; tags?: string[]; nameSource?: 'MANUAL' | 'CONTACT';
    };

    // nameSource='CONTACT' yalnizca rehber aktarimindan gelir (panel elle
    // eklemede gondermez); toplu aktarim ayri bir yetkidir.
    if (nameSource === 'CONTACT') {
      assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_IMPORT);
    }
    if (notes !== undefined && notes !== null && notes !== '') {
      assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_NOTES_MANAGE);
    }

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
        // Web'den gelen isim bu kaydın üzerine yazamaz.
        nameSource: nameSource === 'CONTACT'
          ? CustomerNameSource.CONTACT
          : CustomerNameSource.MANUAL,
      },
    });

    // App user varsa linkle
    if (normalizedPhone) await linkManualToExistingUser(customer.id, normalizedPhone);

    sendSuccess(res, visibleCustomer(customer, scope), 201);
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
    // Rehber çakışmasında kullanıcı bir isim seçtiğinde kaydı CONTACT'a yükseltir.
    body('nameSource').optional().isIn(['MANUAL', 'CONTACT']),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    const customerId = req.params.customerId as string;
    const body = req.body as {
      firstName?: string; lastName?: string; phone?: string;
      email?: string; notes?: string; tags?: string[]; isBlocked?: boolean;
      nameSource?: 'MANUAL' | 'CONTACT';
    };

    // Engelleme artik role degil yetkiye bagli: sahip disinda da verilebiliyor.
    if (body.isBlocked !== undefined) {
      assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_BLOCK);
    }
    // nameSource yalnizca rehber cakisma ekranindan gelir (aktarim akisi).
    if (body.nameSource !== undefined) {
      assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_IMPORT);
    }
    // Yalnizca engelleme ya da not gonderen istekte kayit duzenleme yetkisi
    // aranmaz; her alan kendi anahtarina bakar.
    const editsCustomerRecord =
      body.firstName !== undefined || body.lastName !== undefined ||
      body.phone !== undefined || body.email !== undefined ||
      body.tags !== undefined || body.nameSource !== undefined;
    if (editsCustomerRecord) {
      assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_MANAGE);
    }

    const customer = await prisma.manualCustomer.findFirst({
      where: { id: customerId, businessId },
    });
    if (!customer) throw new AppError('Müşteri bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Not ayri bir yetki. Istemci notu AYNEN geri gonderdiginde yetki aranmaz;
    // aksi halde notu duzenleyemeyen personel musterinin adini bile
    // degistiremezdi. Deger degisiyorsa yazma yetkisi zorunlu: notu goremeyen
    // birinin bos alan gondererek mevcut notu silmesi de boylece engellenir.
    if (body.notes !== undefined && (body.notes ?? '') !== (customer.notes ?? '')) {
      assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_NOTES_MANAGE);
    }

    // Mass-assignment koruması: SADECE izin verilen alanlar yazılır. Aksi halde
    // body'ye eklenen businessId / linkedUserId / isActive gibi alanlar başka
    // tenant'a taşıma veya rastgele kullanıcı bağlama için kötüye kullanılabilirdi.
    const data: Record<string, unknown> = {};
    if (body.firstName !== undefined) data.firstName = body.firstName;
    if (body.lastName !== undefined) data.lastName = body.lastName;
    if (body.firstName !== undefined || body.lastName !== undefined) {
      // Elle düzeltme bilinçli bir işlem: rehberden gelen ismi de günceller,
      // ama kaydı WEB'e düşürmez — sonraki web randevuları yine ezemez.
      data.nameSource =
        customer.nameSource === CustomerNameSource.CONTACT
          ? CustomerNameSource.CONTACT
          : CustomerNameSource.MANUAL;
    }
    // İstemci açıkça kaynak bildirdiyse (rehber çakışma ekranı) o kazanır:
    // "mevcut ismi koru" seçiminde isim değişmez ama kayıt kilitlenir.
    if (body.nameSource !== undefined) {
      data.nameSource = body.nameSource === 'CONTACT'
        ? CustomerNameSource.CONTACT
        : CustomerNameSource.MANUAL;
    }
    if (body.email !== undefined) data.email = body.email;
    if (body.notes !== undefined) data.notes = body.notes;
    if (body.tags !== undefined) data.tags = body.tags;
    if (body.isBlocked !== undefined) data.isBlocked = body.isBlocked;

    // Telefon normalize edilerek kaydedilir. Kural POST ile ayni: 10-15 hane,
    // ayni isletmede baska bir aktif musteride kayitli numaraya gecis 409.
    // (Onceden gecersiz numara sessizce yok sayiliyor, cakisma hic
    // denetlenmiyordu; mobil duzenleme formu telefonu da degistirebildigi icin
    // eklendi.) Uygulama kullanicisiyla cakisma burada engellenmez: numara
    // duzeltildiginde linkManualToExistingUser kaydi o kullaniciya baglar,
    // istenen davranis budur.
    let normalizedPhone: string | undefined;
    if (typeof body.phone === 'string' && body.phone.trim()) {
      normalizedPhone = normalizePhone(body.phone) ?? undefined;
      const phoneDigits = normalizedPhone?.replace(/\D/g, '') ?? '';
      if (!normalizedPhone || phoneDigits.length < 10 || phoneDigits.length > 15) {
        throw new AppError('Geçerli bir telefon numarası girin', 422, ErrorCodes.VALIDATION_ERROR);
      }
      if (normalizedPhone !== customer.phone) {
        const existing = await prisma.manualCustomer.findFirst({
          where: {
            businessId,
            isActive: true,
            id: { not: customerId },
            phone: { in: phoneVariants(normalizedPhone) },
          },
          select: { firstName: true, lastName: true },
        });
        if (existing) {
          throw new AppError(
            `Bu telefon numarasıyla ${existing.firstName} ${existing.lastName ?? ''} adlı müşteri zaten mevcut`,
            409,
            ErrorCodes.CONFLICT,
          );
        }
      }
      data.phone = normalizedPhone;
    }

    const updated = await prisma.manualCustomer.update({
      where: { id: customerId },
      data,
    });

    if (normalizedPhone) await linkManualToExistingUser(customerId, normalizedPhone);

    sendSuccess(res, visibleCustomer(updated, scope));
  }),
);

// DELETE /api/businesses/:businessId/manual-customers/:customerId
customersRouter.delete(
  '/:customerId',
  authenticate,
  // Silme artik sahibe kilitli degil: customers.delete yetkisi olan personel de
  // yapabilir. Uyelik kontrolu yerinde kaliyor, yanina yetki kontrolu eklendi.
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID(), param('customerId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_DELETE);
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
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_VIEW);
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
    sendSuccess(
      res,
      visibleCustomer(
        {
          ...customer,
          // Bagli uygulama kullanicisinin e-postasi da iletisim bilgisidir.
          linkedUser: customerContactFor(customer.linkedUser, canViewCustomerContact(scope)),
        },
        scope,
      ),
    );
  }),
);
