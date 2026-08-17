import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { CheckoutPaymentMethod } from '@prisma/client';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import {
  assertPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import { getIstanbulDateRange } from '../../utils/time.js';

export const expensesRouter = Router({ mergeParams: true });

const PAYMENT_METHODS = Object.values(CheckoutPaymentMethod);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Tarih araligi. Verilmezse icinde bulunulan ay.
 * Tum hesaplar Istanbul gunune gore; Randvy'nin mevcut yaklasimiyla ayni.
 */
function resolveRange(from?: string, to?: string): { start: Date; end: Date } {
  const now = new Date();
  const fallbackFrom = new Date(now.getFullYear(), now.getMonth(), 1)
    .toISOString().slice(0, 10);
  const fallbackTo = now.toISOString().slice(0, 10);
  return {
    start: getIstanbulDateRange(from && datePattern.test(from) ? from : fallbackFrom).start,
    end: getIstanbulDateRange(to && datePattern.test(to) ? to : fallbackTo).end,
  };
}

// ─── Kategoriler ─────────────────────────────────────────────────────────────

/**
 * GET /categories
 * Sistem varsayilanlari (business_id NULL) + isletmenin kendi kategorileri.
 */
expensesRouter.get(
  '/categories',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);

    const categories = await prisma.expenseCategory.findMany({
      where: { isActive: true, OR: [{ businessId: null }, { businessId }] },
      orderBy: [{ businessId: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, businessId: true },
    });

    sendSuccess(res, {
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
        isCustom: category.businessId !== null,
      })),
    });
  }),
);

/**
 * POST /categories — isletmeye ozel kategori.
 * Once yalnizca sahibindeydi; artik yetkisi verilen personel de ekleyebilir.
 */
expensesRouter.post(
  '/categories',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID(), body('name').isString().trim().isLength({ min: 2, max: 60 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.EXPENSES_CATEGORIES_MANAGE);
    const name = (req.body.name as string).trim();

    // Ayni isim sistem varsayilanlarinda varsa yeni kayit acmaya gerek yok.
    const existing = await prisma.expenseCategory.findFirst({
      where: { name, OR: [{ businessId: null }, { businessId }] },
      select: { id: true, name: true, businessId: true },
    });
    if (existing) {
      sendSuccess(res, { category: { ...existing, isCustom: existing.businessId !== null } }, 200);
      return;
    }

    const category = await prisma.expenseCategory.create({
      data: { businessId, name },
      select: { id: true, name: true },
    });
    sendSuccess(res, { category: { ...category, isCustom: true } }, 201, 'Kategori eklendi');
  }),
);

// ─── Masraflar ───────────────────────────────────────────────────────────────

/** GET / — tarih araligindaki masraflar + toplam. */
expensesRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    query('from').optional().matches(datePattern),
    query('to').optional().matches(datePattern),
    query('includeCancelled').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    // Masraf listesi her personele acikti. Prim odemeleri de masraf olarak
    // yazildigi icin personel is arkadasinin kazancini buradan okuyabiliyordu.
    //
    // GORME ile EKLEME ayri anahtar: burasi EXPENSES_MANAGE ariyordu, yani
    // masraf girebilen herkes listeyi de goruyordu. Liste artik dogru anahtara
    // (EXPENSES_VIEW) bagli.
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.EXPENSES_VIEW);

    const range = resolveRange(req.query.from as string, req.query.to as string);
    const includeCancelled = req.query.includeCancelled === 'true';

    const expenses = await prisma.expense.findMany({
      where: {
        businessId,
        expenseDate: { gte: range.start, lte: range.end },
        ...(includeCancelled ? {} : { isCancelled: false }),
      },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        category: { select: { id: true, name: true } },
        staff: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    const total = expenses
      .filter((expense) => !expense.isCancelled)
      .reduce((sum, expense) => sum + expense.amount, 0);

    sendSuccess(res, { expenses, total, from: range.start, to: range.end });
  }),
);

const expenseBody = [
  body('description').isString().trim().isLength({ min: 1, max: 300 }),
  body('amount').isInt({ min: 1 }),
  body('expenseDate').matches(datePattern),
  body('paymentMethod').isIn(PAYMENT_METHODS),
  body('categoryId').optional({ values: 'falsy' }).isUUID(),
  body('staffId').optional({ values: 'falsy' }).isUUID(),
  body('notes').optional({ values: 'falsy' }).isString().isLength({ max: 1000 }),
  body('receiptUrl').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
];

/** Kategori ve personelin bu isletmeye ait oldugunu dogrular. */
async function assertExpenseRefs(businessId: string, categoryId?: string, staffId?: string) {
  if (categoryId) {
    const category = await prisma.expenseCategory.findFirst({
      where: { id: categoryId, OR: [{ businessId: null }, { businessId }] },
      select: { id: true },
    });
    if (!category) throw new AppError('Masraf kategorisi bulunamadı', 404, ErrorCodes.NOT_FOUND);
  }
  if (staffId) {
    const staff = await prisma.staff.findFirst({
      where: { id: staffId, businessId },
      select: { id: true },
    });
    if (!staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
  }
}

expensesRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID(), ...expenseBody],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.EXPENSES_MANAGE);

    const b = req.body as Record<string, string | number | undefined>;
    const categoryId = (b.categoryId as string) || undefined;
    const staffId = (b.staffId as string) || undefined;
    await assertExpenseRefs(businessId, categoryId, staffId);

    const expense = await prisma.expense.create({
      data: {
        businessId,
        categoryId: categoryId ?? null,
        description: String(b.description).trim(),
        amount: Number(b.amount),
        // Gunun basi (Istanbul) — saat bilgisi raporlari kaydirmasin.
        expenseDate: getIstanbulDateRange(String(b.expenseDate)).start,
        paymentMethod: b.paymentMethod as CheckoutPaymentMethod,
        staffId: staffId ?? null,
        notes: (b.notes as string) || null,
        receiptUrl: (b.receiptUrl as string) || null,
        createdById: req.user!.userId,
      },
      include: {
        category: { select: { id: true, name: true } },
        staff: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    sendSuccess(res, { expense }, 201, 'Masraf eklendi');
  }),
);

expensesRouter.patch(
  '/:expenseId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    param('expenseId').isUUID(),
    body('description').optional().isString().trim().isLength({ min: 1, max: 300 }),
    body('amount').optional().isInt({ min: 1 }),
    body('expenseDate').optional().matches(datePattern),
    body('paymentMethod').optional().isIn(PAYMENT_METHODS),
    body('categoryId').optional({ values: 'null' }).isUUID(),
    body('staffId').optional({ values: 'null' }).isUUID(),
    body('notes').optional({ values: 'null' }).isString().isLength({ max: 1000 }),
    body('receiptUrl').optional({ values: 'null' }).isString().isLength({ max: 500 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.EXPENSES_MANAGE);

    const existing = await prisma.expense.findFirst({
      where: { id: req.params.expenseId, businessId },
      select: { id: true, isCancelled: true },
    });
    if (!existing) throw new AppError('Masraf bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (existing.isCancelled) {
      throw new AppError('İptal edilmiş masraf düzenlenemez', 409, ErrorCodes.CONFLICT);
    }

    const b = req.body as Record<string, unknown>;
    await assertExpenseRefs(businessId, b.categoryId as string, b.staffId as string);

    const expense = await prisma.expense.update({
      where: { id: existing.id },
      data: {
        ...(b.description !== undefined && { description: String(b.description).trim() }),
        ...(b.amount !== undefined && { amount: Number(b.amount) }),
        ...(b.expenseDate !== undefined && {
          expenseDate: getIstanbulDateRange(String(b.expenseDate)).start,
        }),
        ...(b.paymentMethod !== undefined && {
          paymentMethod: b.paymentMethod as CheckoutPaymentMethod,
        }),
        ...(b.categoryId !== undefined && { categoryId: (b.categoryId as string) || null }),
        ...(b.staffId !== undefined && { staffId: (b.staffId as string) || null }),
        ...(b.notes !== undefined && { notes: (b.notes as string) || null }),
        ...(b.receiptUrl !== undefined && { receiptUrl: (b.receiptUrl as string) || null }),
        updatedById: req.user!.userId,
      },
      include: {
        category: { select: { id: true, name: true } },
        staff: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    sendSuccess(res, { expense }, 200, 'Masraf güncellendi');
  }),
);

/**
 * DELETE — iptal (soft delete).
 * Kayit silinmiyor: gecmis kasa raporlarinin yeniden hesaplanabilir kalmasi ve
 * denetim izinin korunmasi icin yalnizca isCancelled isaretleniyor.
 * Once yalnizca isletme sahibindeydi; artik yetkisi verilen personel de
 * iptal edebilir.
 */
expensesRouter.delete(
  '/:expenseId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [param('businessId').isUUID(), param('expenseId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.EXPENSES_CANCEL);

    const existing = await prisma.expense.findFirst({
      where: { id: req.params.expenseId, businessId },
      select: { id: true },
    });
    if (!existing) throw new AppError('Masraf bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const expense = await prisma.expense.update({
      where: { id: existing.id },
      data: { isCancelled: true, cancelledAt: new Date(), updatedById: req.user!.userId },
      select: { id: true, isCancelled: true },
    });

    sendSuccess(res, { expense }, 200, 'Masraf iptal edildi');
  }),
);
