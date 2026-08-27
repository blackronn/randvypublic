import { Router } from 'express';
import { param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import {
  assertPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { getIstanbulDateRange, getLocalDateString } from '../../utils/time.js';
import { buildCashReport, type CashMethod } from './cash-report-policy.js';

export const cashReportRouter = Router({ mergeParams: true });

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET /api/businesses/:businessId/cash-report?from=&to=
 *
 * Gelir YALNIZCA checkout_payments'tan hesaplanir; adisyonun kendi tutarindan
 * degil. Boylece:
 *  - Veresiye satista sadece tahsil edilen tutar gelir sayilir.
 *  - Sonradan yapilan borc tahsilati kendi tarihine duser.
 *  - Ayni para hem satis geliri hem tahsilat olarak iki kez sayilmaz.
 *
 * IPTAL/IADE MODELI: gelir tahsilatin gunune, iade iptalin gunune yazilir.
 * Iptal edilen tahsilat gecmis gunun gelirinden SILINMEZ — o gun para fiilen
 * kasadaydi; kapanmis gun sonu sayimiyla rapor tutmali. Ayni tahsilat iptal
 * gununde "iade" olarak eksiye yazilir; iki gunun toplami dogal olarak sifirlanir.
 * Rapor gormek izinli personele aciktir.
 */
cashReportRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    query('from').optional().matches(datePattern),
    query('to').optional().matches(datePattern),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    // Once yalnizca isletme sahibindeydi; artik izin verilen personel de
    // gorebilir (resepsiyonist gunluk kasayi kapatiyor).
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.CASH_REPORT_VIEW);

    // "Bugun" Istanbul gunudur. Onceden UTC gunu aliniyordu; gece 00:00-03:00
    // arasinda varsayilan rapor bir onceki gune dusuyordu ve asagidaki gecmis
    // kontrolu de o yanlis gunu esas alirdi.
    const today = getLocalDateString(new Date());
    const fromStr = (req.query.from as string) || today;
    const toStr = (req.query.to as string) || today;

    // Gecmis gunlerin kasasi ayri yetki: gunluk kasayi kapatan personelin
    // isletmenin butun gecmisini gormesi gerekmez. Tarihler YYYY-MM-DD
    // oldugundan metin karsilastirmasi kronolojiktir.
    if (fromStr < today || toStr < today) {
      assertPermission(scope, STAFF_PERMISSIONS.CASH_REPORT_HISTORY);
    }

    const start = getIstanbulDateRange(fromStr).start;
    const end = getIstanbulDateRange(toStr).end;

    // GELIR = o gun FIILEN kasaya giren para. Iptal edilmis tahsilat da
    // dahildir: fiziksel kasa o gun o parayi gordu. Iptal, tahsilatin gununden
    // GERIYE DONUK silinmez; asagida IADE olarak iptalin gunune yazilir.
    // Boylece kapanmis gunun kasa raporu sonradan degismez.
    //
    // cancelledAt vekili: payment satirina yalnizca iptal aninda dokunulur
    // (checkout-side-effects.ts:58-67, debts.routes.ts:322 — baska update
    // yolu yok), dolayisiyla iptalli satirda updatedAt = iptal ani.
    // Negatif satirlar paket iadeleridir (packages.service lifecycleAction);
    // gelire degil iadeye yazilir.
    const [paymentRows, refundCancelRows, expenses] = await Promise.all([
      prisma.checkoutPayment.findMany({
        where: {
          businessId,
          paidAt: { gte: start, lte: end },
          amount: { gt: 0 },
        },
        select: { amount: true, method: true },
      }),
      prisma.checkoutPayment.findMany({
        where: {
          businessId,
          isCancelled: true,
          updatedAt: { gte: start, lte: end },
          amount: { gt: 0 },
        },
        select: { amount: true, method: true },
      }),
      prisma.expense.findMany({
        where: {
          businessId,
          isCancelled: false,
          expenseDate: { gte: start, lte: end },
        },
        select: { amount: true, paymentMethod: true },
      }),
    ]);
    // Paket iadesi: negatif tahsilat satiri, iadenin gununde (paidAt).
    const packageRefundRows = await prisma.checkoutPayment.findMany({
      where: {
        businessId,
        paidAt: { gte: start, lte: end },
        amount: { lt: 0 },
      },
      select: { amount: true, method: true },
    });

    const report = buildCashReport(
      paymentRows.map((payment) => ({
        method: payment.method as CashMethod,
        amount: payment.amount,
      })),
      expenses.map((expense) => ({
        method: expense.paymentMethod as CashMethod,
        amount: expense.amount,
      })),
      [
        ...refundCancelRows.map((payment) => ({
          method: payment.method as CashMethod,
          amount: payment.amount,
        })),
        ...packageRefundRows.map((payment) => ({
          method: payment.method as CashMethod,
          amount: -payment.amount,
        })),
      ],
    );

    sendSuccess(res, {
      ...report,
      from: fromStr,
      to: toStr,
      counts: {
        payments: paymentRows.length,
        expenses: expenses.length,
        refunds: refundCancelRows.length + packageRefundRows.length,
      },
    });
  }),
);
