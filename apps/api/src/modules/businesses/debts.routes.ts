import { Router } from 'express';
import { body, param } from 'express-validator';
import { prisma } from '@appointly/database';
import { CheckoutPaymentMethod } from '@prisma/client';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { canViewCustomerContact, customerContactFor } from '../../lib/customer-visibility.js';
import { remainingDue, sumPayments } from './sales-policy.js';
import { revertCheckoutSideEffects } from './checkout-side-effects.js';

export const debtsRouter = Router({ mergeParams: true });

const PAYMENT_METHODS = Object.values(CheckoutPaymentMethod);

/** Adisyondaki musterinin gorunen adi. Misafir adi kalici kaydi degistirmez. */
function displayName(checkout: {
  guestName: string | null;
  manualCustomer: { firstName: string; lastName: string | null } | null;
  customer: { firstName: string; lastName: string | null } | null;
}): string {
  if (checkout.manualCustomer) {
    return `${checkout.manualCustomer.firstName} ${checkout.manualCustomer.lastName ?? ''}`.trim();
  }
  if (checkout.customer) {
    return `${checkout.customer.firstName} ${checkout.customer.lastName ?? ''}`.trim();
  }
  return checkout.guestName?.trim() || 'İsimsiz müşteri';
}

/**
 * GET / — borcu olan musteriler.
 *
 * Borc = adisyon toplami - tahsilatlar. Iptal edilen adisyon ve tahsilatlar
 * hesaba katilmaz. Musterisi olmayan (yalnizca misafir adi girilmis) adisyonlar
 * da listelenir; onlar adisyon bazinda gruplanir.
 */
debtsRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.DEBTS_VIEW);

    const checkouts = await prisma.checkout.findMany({
      where: { businessId, isCancelled: false },
      select: {
        id: true,
        total: true,
        checkedOutAt: true,
        guestName: true,
        manualCustomerId: true,
        customerId: true,
        manualCustomer: { select: { firstName: true, lastName: true, phone: true } },
        customer: { select: { firstName: true, lastName: true, phone: true } },
        payments: { where: { isCancelled: false }, select: { amount: true } },
      },
      orderBy: { checkedOutAt: 'desc' },
    });

    // Borc listesi bir musteri listesidir: telefon customers.contact.view'e
    // baglidir. Yetki yoksa "phone" anahtari hic konmaz — null yazsaydik arayuz
    // bunu "numarasi yok" diye gosterirdi.
    const canSeeContact = canViewCustomerContact(viewer);

    // Musteri bazinda topla. Kaydi olmayan misafirler adisyon bazinda ayri satir.
    const groups = new Map<string, {
      key: string;
      manualCustomerId: string | null;
      customerId: string | null;
      name: string;
      phone?: string | null;
      debt: number;
      lastActivityAt: Date;
      checkoutCount: number;
    }>();

    for (const checkout of checkouts) {
      const due = remainingDue(checkout.total, checkout.payments);
      if (due <= 0) continue;

      const key = checkout.manualCustomerId
        ? `m:${checkout.manualCustomerId}`
        : checkout.customerId
          ? `u:${checkout.customerId}`
          : `c:${checkout.id}`;

      const existing = groups.get(key);
      if (existing) {
        existing.debt += due;
        existing.checkoutCount += 1;
        if (checkout.checkedOutAt > existing.lastActivityAt) {
          existing.lastActivityAt = checkout.checkedOutAt;
        }
        continue;
      }

      groups.set(key, {
        key,
        manualCustomerId: checkout.manualCustomerId,
        customerId: checkout.customerId,
        name: displayName(checkout),
        ...(canSeeContact
          ? { phone: checkout.manualCustomer?.phone ?? checkout.customer?.phone ?? null }
          : {}),
        debt: due,
        lastActivityAt: checkout.checkedOutAt,
        checkoutCount: 1,
      });
    }

    const debtors = [...groups.values()].sort((a, b) => b.debt - a.debt);
    sendSuccess(res, {
      debtors,
      totalDebt: debtors.reduce((sum, debtor) => sum + debtor.debt, 0),
    });
  }),
);

/** Musteri kimligini adisyon filtresine cevirir. */
function customerWhere(manualCustomerId?: string, customerId?: string, checkoutId?: string) {
  if (manualCustomerId) return { manualCustomerId };
  if (customerId) return { customerId };
  if (checkoutId) return { id: checkoutId };
  return null;
}

/**
 * GET /detail — bir musterinin borcunu olusturan adisyonlar ve tahsilatlari.
 * Musteri ya manualCustomerId/customerId ile ya da tek adisyonluk misafir icin
 * checkoutId ile belirtilir.
 */
debtsRouter.get(
  '/detail',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.DEBTS_VIEW);

    const where = customerWhere(
      req.query.manualCustomerId as string,
      req.query.customerId as string,
      req.query.checkoutId as string,
    );
    if (!where) throw new AppError('Müşteri bilgisi gerekli', 422, ErrorCodes.VALIDATION_ERROR);

    const checkouts = await prisma.checkout.findMany({
      where: { businessId, isCancelled: false, ...where },
      orderBy: { checkedOutAt: 'desc' },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        payments: { where: { isCancelled: false }, orderBy: { paidAt: 'desc' } },
        manualCustomer: { select: { id: true, firstName: true, lastName: true, phone: true } },
        customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
      },
    });

    const canSeeContact = canViewCustomerContact(viewer);
    const rows = checkouts.map((checkout) => ({
      ...checkout,
      // Borc dokumu de musteri telefonunu tasiyordu; ayni kural burada da gecerli.
      manualCustomer: customerContactFor(checkout.manualCustomer, canSeeContact),
      customer: customerContactFor(checkout.customer, canSeeContact),
      paidAmount: sumPayments(checkout.payments),
      dueAmount: remainingDue(checkout.total, checkout.payments),
    }));

    sendSuccess(res, {
      checkouts: rows,
      totalDebt: rows.reduce((sum, row) => sum + row.dueAmount, 0),
      totalPaid: rows.reduce((sum, row) => sum + row.paidAmount, 0),
    });
  }),
);

/**
 * POST /collect — borc tahsilati.
 *
 * Tahsilat, borcu olan adisyonlara eskiden yeniye dogru dagitilir. Kayit
 * checkout_payments'a yazildigi icin kasa raporuna TAHSILAT TARIHINDE yansir
 * ve satis geliriyle mukerrer sayilmaz.
 */
debtsRouter.post(
  '/collect',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    body('amount').isInt({ min: 1 }),
    body('method').isIn(PAYMENT_METHODS),
    body('note').optional({ values: 'falsy' }).isString().isLength({ max: 300 }),
    body('manualCustomerId').optional({ values: 'falsy' }).isUUID(),
    body('customerId').optional({ values: 'falsy' }).isUUID(),
    body('checkoutId').optional({ values: 'falsy' }).isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.DEBTS_COLLECT);

    const b = req.body as {
      amount: number; method: CheckoutPaymentMethod; note?: string;
      manualCustomerId?: string; customerId?: string; checkoutId?: string;
    };
    const where = customerWhere(b.manualCustomerId, b.customerId, b.checkoutId);
    if (!where) throw new AppError('Müşteri bilgisi gerekli', 422, ErrorCodes.VALIDATION_ERROR);

    const result = await prisma.$transaction(async (tx) => {
      const checkouts = await tx.checkout.findMany({
        where: { businessId, isCancelled: false, ...where },
        orderBy: { checkedOutAt: 'asc' },
        select: {
          id: true, total: true, customerId: true, manualCustomerId: true,
          payments: { where: { isCancelled: false }, select: { amount: true } },
        },
      });

      const totalDue = checkouts.reduce(
        (sum, checkout) => sum + remainingDue(checkout.total, checkout.payments),
        0,
      );
      if (totalDue <= 0) {
        throw new AppError('Bu müşterinin borcu bulunmuyor', 409, ErrorCodes.CONFLICT);
      }
      if (b.amount > totalDue) {
        throw new AppError(
          `Tahsilat kalan borçtan fazla olamaz (kalan: ${totalDue})`,
          422,
          ErrorCodes.VALIDATION_ERROR,
        );
      }

      // Eskiden yeniye dagit.
      let left = b.amount;
      const created = [];
      for (const checkout of checkouts) {
        if (left <= 0) break;
        const due = remainingDue(checkout.total, checkout.payments);
        if (due <= 0) continue;
        const portion = Math.min(due, left);
        left -= portion;

        created.push(await tx.checkoutPayment.create({
          data: {
            businessId,
            checkoutId: checkout.id,
            customerId: checkout.customerId,
            manualCustomerId: checkout.manualCustomerId,
            amount: portion,
            method: b.method,
            note: b.note?.trim() || 'Borç tahsilatı',
            createdById: req.user!.userId,
          },
        }));
      }

      return { payments: created, remainingDebt: totalDue - b.amount };
    });

    sendSuccess(res, result, 201, 'Tahsilat kaydedildi');
  }),
);

/**
 * DELETE /payments/:paymentId — tahsilat iptali.
 * Satir silinmez; kasa raporunun gecmise donuk tutarli kalmasi icin isCancelled
 * isaretlenir. Once yalnizca isletme sahibindeydi; artik yetkisi verilen
 * personel de yapabilir.
 */
debtsRouter.delete(
  '/payments/:paymentId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID(), param('paymentId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const viewer = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(viewer, STAFF_PERMISSIONS.DEBTS_PAYMENT_CANCEL);

    const existing = await prisma.checkoutPayment.findFirst({
      where: { id: req.params.paymentId, businessId },
      select: { id: true, checkoutId: true, isCancelled: true },
    });
    if (!existing) throw new AppError('Tahsilat bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (existing.isCancelled) {
      throw new AppError('Bu tahsilat zaten iptal edilmiş', 409, ErrorCodes.CONFLICT);
    }

    // Adisyona bagli tahsilat, adisyon iptaliyle AYNI yoldan geri alinir:
    // tahsilat iptal edilince adisyonun odeme durumu da yeniden hesaplanmali,
    // aksi halde adisyon "ödendi" kalir ve borc takibinde hic gorunmezdi.
    // (Manuel borc tahsilatinda checkoutId bos olabilir; o zaman yalnizca
    // tahsilat satiri iptal edilir.)
    await prisma.$transaction(async (tx) => {
      if (existing.checkoutId) {
        await revertCheckoutSideEffects(
          tx,
          existing.checkoutId,
          { userId: req.user!.userId },
          { scope: 'PAYMENT', paymentId: existing.id },
        );
      } else {
        await tx.checkoutPayment.update({
          where: { id: existing.id },
          data: { isCancelled: true },
        });
      }
    }, { isolationLevel: 'Serializable' });

    sendSuccess(res, { payment: { id: existing.id, isCancelled: true } }, 200, 'Tahsilat iptal edildi');
  }),
);
