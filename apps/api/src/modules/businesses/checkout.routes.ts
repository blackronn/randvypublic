import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { CheckoutPaymentMethod } from '@prisma/client';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { assertBusinessMember, isBusinessCustomer } from '../../lib/business-access.js';
import {
  assertPermission,
  hasPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
  type ViewerScope,
} from '../../lib/staff-permissions.js';
import { canViewCustomerContact, customerContactFor } from '../../lib/customer-visibility.js';
import {
  allocateOrderDiscount,
  calculateSaleTotals,
  lineTotal,
  remainingDue,
  resolvePaymentStatus,
  sumPayments,
  assertPaymentFits,
  type SaleItemInput,
} from './sales-policy.js';
import { revertCheckoutSideEffects } from './checkout-side-effects.js';
import { applyCheckoutStock } from '../products/stock.service.js';
import { applyCouponInTransaction } from '../coupons/coupons.service.js';
import {
  accrueCommissionsInTransaction,
  revertCommissionsInTransaction,
} from '../commissions/commissions.service.js';
import { calculateCheckoutTotal } from './checkout-policy.js';
import { packagesService } from '../packages/packages.service.js';

export const checkoutRouter = Router({ mergeParams: true });

// Adisyon tahsilati CheckoutPaymentMethod kullanir. Onceden abonelik enum'u
// (PaymentMethod) yaziliydi; TRANSFER onda bulunmadigi icin havale ile tahsilat
// arayuzde secilebiliyor ama sunucu 422 ile reddediyordu.
const PAYMENT_METHODS = Object.values(CheckoutPaymentMethod);

/**
 * TEK BIR ADISYON KAYDININ KAPSAMI.
 *
 * "Tum adisyonlar" yetkisi olmayan personel yalnizca KENDI kestigi adisyona
 * dokunabilir. Bu yalnizca kapsam kontrolu; yapilacak isin yetkisi (goruntule,
 * duzenle, iptal et) cagri yerinde ayrica sorulur — goremedigi bir kaydi
 * duzenleyemesin diye ikisi birlikte calisir.
 */
function assertCheckoutInScope(scope: ViewerScope, checkoutStaffId: string | null): void {
  if (hasPermission(scope, STAFF_PERMISSIONS.CHECKOUTS_VIEW_ALL)) return;
  if (scope.staffId && checkoutStaffId === scope.staffId) return;
  throw new AppError('Bu checkout kaydı üzerinde yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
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
    query('includeCancelled').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_VIEW_OWN);
    const q = req.query as Record<string, string | undefined>;
    const from = q.from;
    const to   = q.to;
    let   staffId       = q.staffId;
    const paymentMethod = q.paymentMethod;
    const mine = q.mine === 'true' || q.mine === '1';
    // Iptal edilen adisyonlar varsayilan olarak listelenmez ve ozete girmez.
    const includeCancelled = q.includeCancelled === 'true' || q.includeCancelled === '1';
    const page  = parseInt(q.page  ?? '1');
    const limit = parseInt(q.limit ?? '20');
    const skip  = (page - 1) * limit;

    // ── Kişisel görünüm ──────────────────────────────────────────────────────
    // Daraltma artik ROLE degil YETKIYE bagli. "Tum adisyonlar" yetkisi
    // olmayan herkes yalnizca kendi kestigi adisyonlari gorur; istekle gelen
    // staffId yok sayilir. Yetkili kullanici mine=1 ile kendi gorunumune kendi
    // istegiyle gecebilir.
    const canSeeAllCheckouts = hasPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_VIEW_ALL);
    if (!canSeeAllCheckouts && !viewer.staffId) {
      // Yetkisi kendi kaydiyla sinirli ama personel kaydi yok: gosterilecek
      // bir sey de yok.
      sendSuccess(res, {
        total: 0,
        checkouts: [],
        summary: {
          totalRevenue: 0, totalTips: 0, totalSubtotal: 0, totalDiscount: 0,
          totalCollected: 0, totalDue: 0, count: 0,
        },
      });
      return;
    }
    if (!canSeeAllCheckouts || mine) {
      if (viewer.staffId) staffId = viewer.staffId;
    }

    const where = {
      businessId,
      ...(includeCancelled ? {} : { isCancelled: false }),
      ...(staffId       ? { staffId }                          : {}),
      ...(paymentMethod ? { paymentMethod: paymentMethod as CheckoutPaymentMethod } : {}),
      ...(from || to    ? {
        checkedOutAt: {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to   ? { lte: new Date(to) }   : {}),
        },
      } : {}),
    };

    const [total, rows, summary, collected] = await Promise.all([
      prisma.checkout.count({ where }),
      prisma.checkout.findMany({
        where,
        skip,
        take: limit,
        orderBy: { checkedOutAt: 'desc' },
        include: {
          staff:    { select: { firstName: true, lastName: true, color: true } },
          customer: { select: { firstName: true, lastName: true, avatarUrl: true } },
          manualCustomer: { select: { firstName: true, lastName: true, phone: true } },
          appointment: { select: { id: true, startTime: true } },
          items: { orderBy: { sortOrder: 'asc' } },
          payments: { where: { isCancelled: false }, orderBy: { paidAt: 'desc' } },
        },
      }),
      prisma.checkout.aggregate({
        where,
        _sum: { total: true, tipAmount: true, subtotal: true, discount: true },
        _count: true,
      }),
      // Ayni filtredeki adisyonlarin tahsilat toplami. Ozetteki "tahsil edilen"
      // tutar adisyon toplamindan degil, daima tahsilat kayitlarindan gelir.
      prisma.checkoutPayment.aggregate({
        where: { businessId, isCancelled: false, checkout: where },
        _sum: { amount: true },
      }),
    ]);

    // Her satira tahsil edilen / kalan tutar eklenir; panel "veresiye" satislari
    // ayrica sorgu yapmadan gosterebilsin diye.
    // Musteri telefonu ayri bir yetki: customers.contact.view yoksa anahtar
    // yanita HIC konmaz (bkz. lib/customer-visibility.ts).
    const canSeeContact = canViewCustomerContact(viewer);
    const checkouts = rows.map((row) => ({
      ...row,
      manualCustomer: customerContactFor(row.manualCustomer, canSeeContact),
      paidAmount: sumPayments(row.payments),
      dueAmount: remainingDue(row.total, row.payments),
      paymentStatus: resolvePaymentStatus(row.total, row.payments),
    }));

    const totalRevenue = summary._sum.total ?? 0;
    const totalCollected = collected._sum.amount ?? 0;

    sendSuccess(res, {
      total,
      checkouts,
      summary: {
        totalRevenue,
        totalTips:    summary._sum.tipAmount ?? 0,
        totalSubtotal: summary._sum.subtotal ?? 0,
        totalDiscount: summary._sum.discount ?? 0,
        totalCollected,
        totalDue: Math.max(0, totalRevenue - totalCollected),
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
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_VIEW_OWN);
    const checkoutId  = req.params.checkoutId as string;
    const checkout = await prisma.checkout.findFirst({
      where: { id: checkoutId, businessId },
      include: {
        staff:       { select: { firstName: true, lastName: true, color: true } },
        customer:    { select: { firstName: true, lastName: true, avatarUrl: true, phone: true, email: true } },
        manualCustomer: { select: { firstName: true, lastName: true, phone: true } },
        appointment: { select: { id: true, startTime: true, service: { select: { name: true } } } },
        items:       { orderBy: { sortOrder: 'asc' } },
        payments:    { where: { isCancelled: false }, orderBy: { paidAt: 'desc' } },
      },
    });
    if (!checkout) throw new AppError('Adisyon bulunamadı', 404, ErrorCodes.NOT_FOUND);
    assertCheckoutInScope(viewer, checkout.staffId);
    // Adisyon detayi da bir musteri karti: telefon ve e-posta ayri yetkiye bagli.
    const canSeeContact = canViewCustomerContact(viewer);
    sendSuccess(res, {
      ...checkout,
      customer: customerContactFor(checkout.customer, canSeeContact),
      manualCustomer: customerContactFor(checkout.manualCustomer, canSeeContact),
      paidAmount: sumPayments(checkout.payments),
      dueAmount: remainingDue(checkout.total, checkout.payments),
      paymentStatus: resolvePaymentStatus(checkout.total, checkout.payments),
    });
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
    // Kayitli olmayan musteri: yalnizca ad-soyad, telefon zorunlu degil.
    body('guestName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
    // Hizmet kalemleri. Verilirse toplam BUNLARDAN hesaplanir, istemciden
    // gelen subtotal yok sayilir.
    body('items').optional().isArray({ max: 50 }),
    body('items.*.nameSnapshot').optional().isString().trim().isLength({ min: 1, max: 200 }),
    body('items.*.unitPrice').optional().isInt({ min: 0 }),
    body('items.*.quantity').optional().isInt({ min: 1, max: 99 }),
    body('items.*.discount').optional().isInt({ min: 0 }),
    body('items.*.serviceId').optional({ values: 'falsy' }).isUUID(),
    // Urun satisi. itemType 'PRODUCT' olan satirlarda dolu; stok dusumu ve
    // kar marji bu alana bagli.
    body('items.*.productId').optional({ values: 'falsy' }).isUUID(),
    // Satiri kimin sattigi — cok personelli adisyonda prim matrahi bundan cikar.
    body('items.*.staffId').optional({ values: 'falsy' }).isUUID(),
    // PACKAGE bilerek YOK: paket satisi kendi ucundan (packages.routes) gecer
    // ve orada prim tahakkuku calismaz. Buradan PACKAGE kalemi kabul etmek,
    // PACKAGE bazli prim kurali olan isletmede satista bir, seans tuketilince
    // ikinci kez prim dogurabilirdi.
    body('items.*.itemType').optional().isIn(['SERVICE', 'PRODUCT']),
    // Pesin tahsil edilen tutar. Verilmezse tamami tahsil edilmis sayilir.
    body('paidAmount').optional().isInt({ min: 0 }),
    // Kupon kodu. Indirim SUNUCUDA hesaplanir; istemciden gelen tutara guvenilmez.
    body('couponCode').optional({ values: 'falsy' }).isString().isLength({ max: 40 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_CREATE);
    const raw = req.body as {
      appointmentId?: string; staffId?: string; customerId?: string; manualCustomerId?: string;
      subtotal: number; discount?: number; tipAmount?: number; tipStaffId?: string;
      paymentMethod: CheckoutPaymentMethod; notes?: string; serviceName?: string;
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

    // ADISYONUN YAZILACAGI PERSONEL
    // Bos birakilirsa kayit kendi uzerine acilir. Govdede BASKA bir personel
    // varsa ayri yetki aranir: ciro, bahsis ve prim o kisiye islenir. Onceden
    // STAFF'in gonderdigi staffId sessizce kendi kaydiyla degistiriliyordu.
    const ownStaff = await prisma.staff.findFirst({
      where: { businessId, userId: req.user!.userId, isActive: true },
      select: { id: true },
    });
    if (req.user!.role === 'STAFF' && !ownStaff) {
      throw new AppError('Aktif personel profiliniz bulunamadı', 403, ErrorCodes.FORBIDDEN);
    }
    if (!staffId) {
      if (ownStaff) staffId = ownStaff.id;
    } else if (staffId !== ownStaff?.id) {
      assertPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_CREATE_FOR_OTHERS);
    }

    // Kalem verildiyse toplam SUNUCUDA yeniden hesaplanir; istemciden gelen
    // subtotal/total'a guvenilmez.
    const rawItems = Array.isArray((req.body as { items?: SaleItemInput[] }).items)
      ? (req.body as { items: SaleItemInput[] }).items
      : [];
    const hasItems = rawItems.length > 0;

    const couponCode = (req.body as { couponCode?: string }).couponCode?.trim() || undefined;
    // Kupon yetkisi YALNIZCA kasiyerin elle girdigi kod icin aranir. Randevuda
    // musterinin kendi girdigi kod (asagida devralinan appt.couponCode)
    // personelin bir eylemi degildir; onu yetkiye baglamak musterinin hakkini
    // kasiyerin yetkisine bagimli kilardi.
    if (couponCode) assertPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_COUPON);
    if (couponCode && !hasItems) {
      // Kupon kisitlari (hizmet/kategori) kalem dokumu olmadan degerlendirilemez.
      throw new AppError(
        'Kupon uygulamak için adisyona hizmet kalemleri eklenmelidir',
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }

    const computed = hasItems
      ? calculateSaleTotals(rawItems, discount, tipAmount)
      : null;

    // Adisyon geneli indirimi satirlara orantili dagitilir. Prim (Faz 6) ve
    // urun kar marji (Faz 4) matrahi bu snapshot'tan okunur; sonradan yeniden
    // hesaplanirsa fiyat/indirim degisiminde gecmis prim kayar.
    const allocatedDiscounts = hasItems ? allocateOrderDiscount(rawItems, discount) : [];

    const effectiveSubtotal = computed ? computed.subtotal : subtotal;
    const effectiveDiscount = computed ? computed.discount : discount;
    const total = computed
      ? computed.total
      : calculateCheckoutTotal({ subtotal, discount, tipAmount });

    if (total < 0) {
      throw new AppError('İndirim toplam tutardan yüksek olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const guestName = (raw as { guestName?: string }).guestName?.trim() || undefined;
    const paidRaw = (req.body as { paidAmount?: number }).paidAmount;
    // Belirtilmezse eski davranis: tamami tahsil edilmis.
    const paidAmount = Math.min(paidRaw === undefined ? total : Math.max(0, paidRaw), total);

    // ADISYON KESMEDEN BORC YAZMA
    // Ayri bir uc yok: borc takibi ekrani "deftere borc yaz" icin kalemsiz,
    // randevusuz ve tahsilatsiz bir adisyon gonderiyor. Bu sekil kendi
    // yetkisiyle korunur; gercek bir satisin eksik tahsilatla kapatilmasi ise
    // veresiye yetkisine girer (asagida, kupon indirimi cozuldukten sonra).
    // Ikisi ayni istekte birlikte SORULMAZ: borc kaydi zaten tanimi geregi
    // tahsilatsizdir, iki yetki birden istemek onu erisilmez kilardi.
    const isDebtRecord = !hasItems && !appointmentId && total > 0 && paidAmount === 0;
    if (isDebtRecord) {
      assertPermission(viewer, STAFF_PERMISSIONS.DEBTS_CREATE);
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
      // Randevuda musterinin girdigi kod varsa ve kasiyer elle bir kod
      // yazmadiysa o devralinir. Transaction'a ozel yerel degisken: Serializable
      // yeniden denemede dis kapsamdaki bir degeri mutasyona ugratmak,
      // ikinci denemede ilk denemenin kalintisiyla calismak demek olurdu.
      let effectiveCouponCode = couponCode;

      if (appointmentId) {
        const appt = await tx.appointment.findFirst({
          where: { id: appointmentId, businessId },
          select: { id: true, couponCode: true },
        });
        if (!appt) throw new AppError('Randevu bulunamadı', 404, ErrorCodes.NOT_FOUND);
        // Kupon kalem gerektirir; kalemsiz adisyonda randevudaki kod sessizce
        // yok sayilir (kasiyerin elle yazdigi kodda 400 donuluyor, cunku o
        // bilincli bir istek).
        if (!effectiveCouponCode && appt.couponCode && hasItems) {
          effectiveCouponCode = appt.couponCode;
        }
        await tx.appointment.update({ where: { id: appointmentId }, data: { status: 'COMPLETED' } });
        await packagesService.settleAppointmentInTransaction(
          tx, appointmentId, 'CONSUME', { userId: req.user!.userId },
        );
      }
      // URUN KALEMLERI — maliyet ve KDV SUNUCUDA damgalanir.
      //
      // unitCost istemciden ALINMAZ: kar marji ve kar-uzerinden prim bu alandan
      // hesaplaniyor, yani istemciye birakilsa personel kendi primini
      // sisirebilirdi. Satis fiyati (unitPrice) istemciden gelir cunku kasada
      // pazarlik olabilir; alis maliyeti ise isletmenin kendi verisidir.
      const productIds = [
        ...new Set(
          rawItems
            .map((item) => (item as { productId?: string }).productId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      // Urun satmak ayri bir yetki: hizmet kesebilen herkes urun de
      // satabilmemeli (stok duser ve kar marji etkilenir).
      if (productIds.length > 0) {
        assertPermission(viewer, STAFF_PERMISSIONS.PRODUCTS_SELL);
      }
      const productById = new Map<string, { purchasePrice: number; vatRate: number }>();
      if (productIds.length > 0) {
        const products = await tx.product.findMany({
          where: { id: { in: productIds }, businessId },
          select: { id: true, purchasePrice: true, vatRate: true },
        });
        if (products.length !== productIds.length) {
          throw new AppError('Satılan ürünlerden bazıları bulunamadı', 404, ErrorCodes.NOT_FOUND);
        }
        for (const product of products) {
          productById.set(product.id, {
            purchasePrice: product.purchasePrice,
            vatRate: product.vatRate,
          });
        }
      }

      // KUPON — transaction icinde cozulur cunku kupon satiri kilitlenmeli:
      // es zamanli iki adisyon son kullanim hakkini paylasamaz.
      let couponId: string | null = null;
      let couponDiscount = 0;
      if (effectiveCouponCode) {
        // Kupon kisitlari kategori bazli da olabildigi icin hizmetlerin
        // kategorileri cekilir.
        const serviceIds = rawItems.map((item) => item.serviceId).filter(Boolean) as string[];
        const services = serviceIds.length > 0
          ? await tx.service.findMany({
              where: { id: { in: serviceIds }, businessId },
              select: { id: true, categoryId: true },
            })
          : [];
        const categoryOf = new Map(services.map((service) => [service.id, service.categoryId]));

        const applied = await applyCouponInTransaction(tx, {
          businessId,
          code: effectiveCouponCode,
          customerId,
          manualCustomerId,
          items: rawItems.map((item) => ({
            serviceId: item.serviceId ?? null,
            categoryId: item.serviceId ? categoryOf.get(item.serviceId) ?? null : null,
            itemType: (item as { itemType?: 'SERVICE' | 'PRODUCT' }).itemType ?? 'SERVICE',
            lineTotal: lineTotal(item),
          })),
        });
        couponId = applied.couponId;
        couponDiscount = applied.discount;
      }

      // Kupon varsa toplam ve satir dagitimi kupon indirimiyle birlikte
      // YENIDEN hesaplanir; aksi halde indirim toplama yansimaz.
      const finalTotals = couponDiscount > 0
        ? calculateSaleTotals(rawItems, discount + couponDiscount, tipAmount)
        : computed;
      const finalAllocations = couponDiscount > 0
        ? allocateOrderDiscount(rawItems, discount + couponDiscount)
        : allocatedDiscounts;
      const finalSubtotal = finalTotals ? finalTotals.subtotal : effectiveSubtotal;
      const finalDiscount = finalTotals ? finalTotals.discount : effectiveDiscount;
      const finalTotal = finalTotals ? finalTotals.total : total;

      // Pesin tahsilat nihai toplami ASAMAZ. Kupon indirimi transaction icinde
      // cozuldugu icin disarida hesaplanan paidAmount kupon oncesi toplama
      // gore sinirlanmisti; kupon indirdiginde kasa fazla gorunurdu.
      const finalPaidAmount = Math.min(paidAmount, finalTotal);

      // VERESIYE — kesin tutar ancak kupon indirimi cozuldukten sonra bellidir.
      // Kontrol transaction disinda yapilsaydi, musterinin randevuda girdigi
      // kupon toplami tahsil edilen tutara indirdigi halde adisyon "eksik
      // tahsilat" sayilir ve veresiye yetkisi olmayan personel bosuna
      // reddedilirdi. Hata transaction'i geri alir; yan etki kalmaz.
      if (!isDebtRecord && finalPaidAmount < finalTotal) {
        assertPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_CREDIT);
      }

      const created = await tx.checkout.create({
        data: {
          businessId, appointmentId, staffId, customerId, manualCustomerId,
          subtotal: finalSubtotal, discount: finalDiscount, tipAmount, tipStaffId,
          total: finalTotal, paymentMethod, notes, serviceName, guestName,
          paymentStatus: resolvePaymentStatus(finalTotal, [{ amount: finalPaidAmount }]) as never,
          createdById: req.user!.userId,
          ...(hasItems && {
            items: {
              create: rawItems.map((item, index) => ({
                itemType: (item as { itemType?: 'SERVICE' | 'PRODUCT' }).itemType ?? 'SERVICE',
                serviceId: item.serviceId || null,
                productId: (item as { productId?: string }).productId || null,
                // Satis anindaki alis maliyeti ve KDV. Urun fiyati sonradan
                // degisse de gecmis kar raporu ve prim matrahi bozulmaz.
                unitCost: productById.get((item as { productId?: string }).productId ?? '')?.purchasePrice ?? null,
                vatRate: productById.get((item as { productId?: string }).productId ?? '')?.vatRate ?? null,
                staffId: (item as { staffId?: string }).staffId || staffId || null,
                nameSnapshot: item.nameSnapshot,
                unitPrice: Math.round(item.unitPrice),
                quantity: Math.round(item.quantity),
                discount: Math.round(item.discount ?? 0),
                // Adisyon geneli indiriminin bu satira dusen payi. Prim matrahi
                // bundan hesaplanir; sonradan yeniden hesaplanmasin diye
                // olusma aninda snapshot'lanir.
                allocatedDiscount: finalAllocations[index] ?? 0,
                total: lineTotal(item),
                sortOrder: index,
              })),
            },
          }),
        },
        include: {
          staff: { select: { firstName: true, lastName: true } },
          customer: { select: { firstName: true, lastName: true } },
          items: { orderBy: { sortOrder: 'asc' } },
        },
      });

      if (couponId) {
        await tx.couponRedemption.create({
          data: {
            couponId,
            checkoutId: created.id,
            customerId: customerId ?? null,
            manualCustomerId: manualCustomerId ?? null,
            discountAmount: couponDiscount,
          },
        });
      }

      // Urun kalemlerinden stok duser. Sabit sira: kilit cakismasi olmasin
      // diye urunler her zaman ilk yan etki (bkz. checkout-side-effects.ts).
      await applyCheckoutStock(tx, {
        checkoutId: created.id,
        businessId,
        createdById: req.user!.userId,
      });

      // Prim EN SON: matrahi kendinden onceki tum yan etkilerin sonucundan
      // turer (urun maliyeti, kupon indiriminin satira dagitilmis payi).
      await accrueCommissionsInTransaction(tx, { checkoutId: created.id, businessId });

      // Tahsilat ayri tabloya yazilir; kasa raporu yalnizca oradan beslenir.
      if (finalPaidAmount > 0) {
        await tx.checkoutPayment.create({
          data: {
            businessId, checkoutId: created.id, customerId, manualCustomerId,
            amount: finalPaidAmount, method: paymentMethod, createdById: req.user!.userId,
          },
        });
      }

      return created;
    }, { isolationLevel: 'Serializable' });

    sendSuccess(res, checkout, 201);
  }),
);

/**
 * POST /:checkoutId/payments — mevcut adisyona tahsilat ekler.
 * Kalan borctan fazla tahsilat reddedilir; aksi halde kasa sisirilir.
 */
checkoutRouter.post(
  '/:checkoutId/payments',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    param('checkoutId').isUUID(),
    body('amount').isInt({ min: 1 }),
    body('method').isIn(PAYMENT_METHODS),
    body('note').optional({ values: 'falsy' }).isString().isLength({ max: 300 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    const checkoutId = req.params.checkoutId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    // Kapanmis bir adisyona sonradan para girmek borc tahsilatidir; borc
    // takibi ekranindaki tahsilatla ayni yetkiye tabi.
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.DEBTS_COLLECT);

    const checkout = await prisma.checkout.findFirst({
      where: { id: checkoutId, businessId },
      select: {
        id: true, total: true, isCancelled: true, customerId: true, manualCustomerId: true,
        payments: { where: { isCancelled: false }, select: { amount: true } },
      },
    });
    if (!checkout) throw new AppError('Adisyon bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (checkout.isCancelled) {
      throw new AppError('İptal edilmiş adisyona tahsilat eklenemez', 409, ErrorCodes.CONFLICT);
    }

    const amount = Number((req.body as { amount: number }).amount);
    const fit = assertPaymentFits(amount, checkout.total, checkout.payments);
    if (!fit.ok) {
      throw new AppError(
        `Tahsilat kalan borçtan fazla olamaz (kalan: ${fit.remaining})`,
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }

    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.checkoutPayment.create({
        data: {
          businessId,
          checkoutId,
          customerId: checkout.customerId,
          manualCustomerId: checkout.manualCustomerId,
          amount,
          method: (req.body as { method: CheckoutPaymentMethod }).method,
          note: (req.body as { note?: string }).note?.trim() || null,
          createdById: req.user!.userId,
        },
      });
      await tx.checkout.update({
        where: { id: checkoutId },
        data: {
          paymentStatus: resolvePaymentStatus(
            checkout.total,
            [...checkout.payments, { amount }],
          ) as never,
          updatedById: req.user!.userId,
        },
      });
      return created;
    });

    sendSuccess(res, { payment, remaining: fit.remaining - amount }, 201, 'Tahsilat eklendi');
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
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_EDIT_CLOSED);

    const existing = await prisma.checkout.findFirst({
      where: { id: checkoutId, businessId },
      select: {
        id: true,
        staffId: true,
        subtotal: true,
        discount: true,
        tipAmount: true,
        isCancelled: true,
      },
    });
    if (!existing) throw new AppError('Checkout bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Iptal edilmis adisyon DUZENLENEMEZ. Onceden kontrol yoktu: iptalde tum
    // tahsilatlar da iptal edildigi icin "toplam tahsil edilenin altina inemez"
    // korumasi hep geciyor, iptal edilmis kaydin tutari serbestce degisiyordu.
    if (existing.isCancelled) {
      throw new AppError('İptal edilmiş adisyon düzenlenemez', 409, ErrorCodes.CONFLICT);
    }

    assertCheckoutInScope(viewer, existing.staffId);

    const raw = req.body as {
      subtotal?: number;
      discount?: number;
      tipAmount?: number;
      paymentMethod?: CheckoutPaymentMethod;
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

    // Transaction'a alindi: tutar degisikligi ile odeme durumunun yeniden
    // hesaplanmasi ayni anda gorunmeli. Onceden okuma ve yazma ayri ayri
    // yapiliyordu ve paymentStatus hic guncellenmiyordu.
    const checkout = await prisma.$transaction(async (tx) => {
      const payments = await tx.checkoutPayment.findMany({
        where: { checkoutId, isCancelled: false },
        select: { amount: true },
      });
      const collected = sumPayments(payments);

      // KALEMLI ADISYONDA baslik tutari kalemlerden turer; elle degistirmek
      // kalem dokumunu (ve ondan okunan urun raporu + prim matrahini) basliktan
      // sessizce ayristirirdi. subtotal degisikligi reddedilir; adisyon geneli
      // indirim degisirse satirlara dusen pay (allocatedDiscount) ayni
      // dagiticiyla YENIDEN dagitilir — prim ve urun raporu dogru kalir.
      const lineItems = await tx.checkoutItem.findMany({
        where: { checkoutId },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, unitPrice: true, quantity: true },
      });
      if (lineItems.length > 0) {
        if (raw.subtotal !== undefined && raw.subtotal !== existing.subtotal) {
          throw new AppError(
            'Kalemli adisyonda tutar kalemlerden hesaplanır; tutarı değiştirmek için adisyonu iptal edip yeniden kesin.',
            409,
            ErrorCodes.CONFLICT,
          );
        }
        if (raw.discount !== undefined && raw.discount !== existing.discount) {
          const allocations = allocateOrderDiscount(
            lineItems.map((item) => ({ nameSnapshot: '', unitPrice: item.unitPrice, quantity: item.quantity, discount: 0 })),
            discount,
          );
          for (let i = 0; i < lineItems.length; i += 1) {
            await tx.checkoutItem.update({
              where: { id: lineItems[i]!.id },
              data: { allocatedDiscount: allocations[i] ?? 0 },
            });
          }
        }
      }

      // Kuponlu adisyonda tutar degisimi reddedilir: kupon indirimi kalem
      // dokumune ve o anki kurallara gore hesaplanmisti, elle degistirilen
      // tutarla birlikte indirim anlamsizlasir ve kasa tutmaz.
      if (raw.subtotal !== undefined || raw.discount !== undefined) {
        const redemption = await tx.couponRedemption.findFirst({
          where: { checkoutId, isCancelled: false },
          select: { id: true },
        });
        if (redemption) {
          throw new AppError(
            'Bu adisyonda kupon uygulanmış; tutarı değiştirmek için adisyonu iptal edip yeniden kesin.',
            409,
            ErrorCodes.CONFLICT,
          );
        }
      }

      // Tek kontrol `total < 0` idi; toplam tahsil edilenin ALTINA
      // dusurulebiliyordu. 1.000 TL adisyona 500 TL tahsilat girilip toplam
      // 400 TL yapilinca kasada izahsiz 100 TL fazla kaliyordu.
      if (total < collected) {
        // Tutarlar kurus; mesajda TL'ye cevriliyor.
        const collectedTL = (collected / 100).toLocaleString('tr-TR', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        throw new AppError(
          `Toplam, tahsil edilen tutarın (${collectedTL} TL) altına düşürülemez. Önce tahsilatı iptal edin.`,
          409,
          ErrorCodes.CONFLICT,
        );
      }

      const updated = await tx.checkout.update({
        where: { id: checkoutId },
        data: {
          subtotal,
          discount,
          tipAmount,
          total,
          paymentStatus: resolvePaymentStatus(total, payments) as never,
          updatedById: req.user!.userId,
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

      // PRIM YENIDEN TAHAKKUKU — para alanlari degistiyse.
      //
      // Onceden PATCH primi hic guncellemiyordu: 1.000 TL'lik adisyon 800'e
      // indirilse prim eski matrahtan kaliyor, hakedis carpani da eski
      // checkoutTotal'a boldugu icin personel tam tahsil edilmis satisin
      // primini hicbir zaman tam hak edemiyordu (100 x 800/1000 = 80).
      // Defter append-only: once ters kayit, sonra yeni tutarlarla tahakkuk.
      const moneyChanged = subtotal !== existing.subtotal
        || discount !== existing.discount
        || tipAmount !== existing.tipAmount;
      if (moneyChanged) {
        await revertCommissionsInTransaction(tx, checkoutId);
        await accrueCommissionsInTransaction(tx, { checkoutId, businessId });
      }

      return updated;
    }, { isolationLevel: 'Serializable' });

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
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.CHECKOUTS_CANCEL);

    const existing = await prisma.checkout.findFirst({
      where: { id: checkoutId, businessId },
      select: { id: true, staffId: true, isCancelled: true },
    });
    if (!existing) throw new AppError('Checkout bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Ikinci iptal reddedilir. Onceden kontrol yoktu: yan etkiler idempotent
    // oldugu icin cift sayim olmuyordu ama ikinci istek cancelledAt ve
    // cancelReason'i EZIP denetim izini bozuyordu.
    if (existing.isCancelled) {
      throw new AppError('Adisyon zaten iptal edilmiş', 409, ErrorCodes.CONFLICT);
    }

    assertCheckoutInScope(viewer, existing.staffId);

    // Hard delete degil iptal: satir denetim izi icin durur. (Kasa raporunda
    // iptalin GUNU nasil islendigi icin bkz. cash-report.routes.ts — iade,
    // tahsilatin gununden degil iptalin gununden duser.)
    //
    // Dizi formundaki transaction callback formuna alindi: yan etkiler
    // (paket seansi, stok, kupon, prim) sirali calismak ve okuma yapabilmek
    // zorunda.
    await prisma.$transaction(async (tx) => {
      await tx.checkout.update({
        where: { id: checkoutId },
        data: {
          isCancelled: true,
          cancelledAt: new Date(),
          cancelReason: (req.body as { reason?: string })?.reason?.trim() || null,
          updatedById: req.user!.userId,
        },
      });
      await revertCheckoutSideEffects(tx, checkoutId, { userId: req.user!.userId }, { scope: 'FULL' });
      // Bu adisyon bir PAKET SATISI ise paket de kapatilir: para kasadan
      // dusuyor, seanslar kullanilabilir kalirsa musteri parasi iade edilmis
      // paketi kullanmaya devam ederdi (K1b).
      await packagesService.revertSoldViaCheckoutInTransaction(
        tx, checkoutId, { userId: req.user!.userId },
      );
    }, { isolationLevel: 'Serializable' });
    sendSuccess(res, { id: checkoutId, isCancelled: true }, 200, 'Adisyon iptal edildi');
  }),
);
