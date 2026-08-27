import { prisma } from '@appointly/database';
import type { Prisma } from '@prisma/client';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  hasPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import {
  calculateLineCommission,
  earnedPortion,
  type CommissionRule,
} from './commission-policy.js';

/** Prim odemesinin kasaya yazildigi masraf kategorisi. */
export const PAYOUT_EXPENSE_CATEGORY = 'Personel ödemeleri';

/**
 * Adisyon kesilirken prim tahakkuk ettirir.
 *
 * Adisyon olusturma transaction'inin SON adimi: matrah, kendinden onceki tum
 * yan etkilerin sonucundan turer (urun maliyeti, kupon indiriminin satira
 * dagitilmis payi).
 */
export async function accrueCommissionsInTransaction(
  tx: Prisma.TransactionClient,
  input: { checkoutId: string; businessId: string },
): Promise<void> {
  const checkout = await tx.checkout.findUniqueOrThrow({
    where: { id: input.checkoutId },
    select: { id: true, saleType: true, total: true, staffId: true, checkedOutAt: true },
  });

  // PAKET SATISINDA PRIM DOGMAZ. Paket satisi da bir Checkout uretiyor; bu
  // kontrol olmazsa satista bir kez, seanslar hizmet adisyonlarinda
  // tuketilince ikinci kez prim doger — ayni is icin CIFT PRIM.
  if (checkout.saleType !== 'SERVICE') return;

  const items = await tx.checkoutItem.findMany({
    where: { checkoutId: input.checkoutId },
    select: {
      id: true, itemType: true, serviceId: true, staffId: true,
      unitPrice: true, unitCost: true, quantity: true,
      discount: true, allocatedDiscount: true,
    },
  });
  if (items.length === 0) return;

  const rules = await tx.staffCommissionRule.findMany({
    where: { businessId: input.businessId, isActive: true },
  });
  if (rules.length === 0) return;

  // Kademeli kurallar icin donem cirosu: icinde bulunulan ayin basindan beri.
  const periodStart = new Date(checkout.checkedOutAt);
  periodStart.setDate(1);
  periodStart.setHours(0, 0, 0, 0);

  const revenueByStaff = new Map<string, number>();
  for (const item of items) {
    const staffId = item.staffId ?? checkout.staffId;
    if (!staffId || revenueByStaff.has(staffId)) continue;
    const aggregate = await tx.checkout.aggregate({
      where: {
        businessId: input.businessId,
        staffId,
        isCancelled: false,
        checkedOutAt: { gte: periodStart, lte: checkout.checkedOutAt },
      },
      _sum: { total: true },
    });
    revenueByStaff.set(staffId, aggregate._sum.total ?? 0);
  }

  for (const item of items) {
    const staffId = item.staffId ?? checkout.staffId;
    const result = calculateLineCommission(
      rules as unknown as CommissionRule[],
      {
        itemType: item.itemType,
        serviceId: item.serviceId,
        staffId,
        unitPrice: item.unitPrice,
        unitCost: item.unitCost,
        quantity: item.quantity,
        discount: item.discount,
        allocatedDiscount: item.allocatedDiscount,
      },
      revenueByStaff.get(staffId ?? '') ?? 0,
    );
    if (!result) continue;

    await tx.staffCommissionEntry.create({
      data: {
        businessId: input.businessId,
        staffId: result.staffId,
        checkoutId: input.checkoutId,
        checkoutItemId: item.id,
        baseAmount: result.baseAmount,
        amount: result.amount,
        checkoutTotal: checkout.total,
        ruleId: result.ruleId,
      },
    });
  }
}

/**
 * Adisyon iptalinde primi TERS KAYITLA geri alir.
 *
 * Defter append-only: satir silinemez, guncellenemez. Duzeltme daima yeni bir
 * satirla yapilir — paket defteriyle ayni felsefe.
 */
export async function revertCommissionsInTransaction(
  tx: Prisma.TransactionClient,
  checkoutId: string,
): Promise<void> {
  const entries = await tx.staffCommissionEntry.findMany({
    where: { checkoutId },
  });
  // Zaten ters kaydi yazilmissa (toplami sifirsa) tekrar yazma.
  const net = entries.reduce((sum, entry) => sum + entry.amount, 0);
  if (entries.length === 0 || net === 0) return;

  for (const entry of entries.filter((row) => row.amount > 0)) {
    await tx.staffCommissionEntry.create({
      data: {
        businessId: entry.businessId,
        staffId: entry.staffId,
        checkoutId: entry.checkoutId,
        checkoutItemId: entry.checkoutItemId,
        baseAmount: -entry.baseAmount,
        amount: -entry.amount,
        checkoutTotal: entry.checkoutTotal,
        ruleId: entry.ruleId,
        note: 'Adisyon iptali',
      },
    });
  }
}

export class CommissionsService {
  /**
   * KURALLAR — prim oranlari.
   *
   * Once yalnizca isletme sahibindeydi; artik gorme ve yonetme ayri yetkiler
   * olarak dagitilabiliyor. Yetkisi olmayan personel oranlari goremez.
   */
  async listRules(businessId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.COMMISSIONS_RULES_VIEW);
    return prisma.staffCommissionRule.findMany({
      where: { businessId },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
      include: {
        staff: { select: { id: true, firstName: true, lastName: true } },
        service: { select: { id: true, name: true } },
      },
    });
  }

  async createRule(
    businessId: string,
    userId: string,
    role: string,
    data: {
      staffId?: string | null; serviceId?: string | null;
      basis?: 'SERVICE' | 'PRODUCT' | 'PACKAGE';
      basisAmount?: 'LINE_NET' | 'GROSS_PROFIT';
      rateType?: 'PERCENTAGE' | 'FIXED_AMOUNT';
      rateValue: number; thresholdAmount?: number | null;
    },
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.COMMISSIONS_RULES_MANAGE);

    if (data.staffId) {
      const staff = await prisma.staff.findFirst({
        where: { id: data.staffId, businessId }, select: { id: true },
      });
      if (!staff) throw new AppError('Personel bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (data.serviceId) {
      const service = await prisma.service.findFirst({
        where: { id: data.serviceId, businessId }, select: { id: true },
      });
      if (!service) throw new AppError('Hizmet bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }

    return prisma.staffCommissionRule.create({
      data: {
        businessId,
        staffId: data.staffId ?? null,
        serviceId: data.serviceId ?? null,
        basis: data.basis ?? 'SERVICE',
        // Urun priminde varsayilan KAR uzerinden: satis fiyati uzerinden prim,
        // dusuk marjli urunde isletmeyi zarara sokar.
        basisAmount: data.basisAmount ?? (data.basis === 'PRODUCT' ? 'GROSS_PROFIT' : 'LINE_NET'),
        rateType: data.rateType ?? 'PERCENTAGE',
        rateValue: data.rateValue,
        thresholdAmount: data.thresholdAmount ?? null,
      },
    });
  }

  async updateRule(
    businessId: string, ruleId: string, userId: string, role: string,
    data: Record<string, unknown>,
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.COMMISSIONS_RULES_MANAGE);
    const existing = await prisma.staffCommissionRule.findFirst({
      where: { id: ruleId, businessId }, select: { id: true },
    });
    if (!existing) throw new AppError('Kural bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // ALAN BEYAZ LISTESI — ham govde prisma'ya BASILMAZ.
    //
    // express-validator yalnizca listeledigi alanlari DOGRULAR, fazlaligi
    // ayiklamaz. Onceden govde oldugu gibi update'e gidiyordu; yetkili bir
    // personel PATCH govdesine staffId/serviceId/basis hatta businessId
    // koyarak kuralin kapsamini degistirebilir, kurali baska isletmeye
    // tasiyabilirdi (aidiyet kontrolu ESKI degerler uzerinde yapiliyor).
    // Kapsam alanlari bilerek listede YOK: kapsami degistirmek = kurali
    // silip yenisini tanimlamak.
    const patch: Record<string, unknown> = {};
    for (const key of ['rateValue', 'basisAmount', 'rateType', 'thresholdAmount', 'isActive'] as const) {
      if (data[key] !== undefined) patch[key] = data[key];
    }
    return prisma.staffCommissionRule.update({ where: { id: ruleId }, data: patch as never });
  }

  async removeRule(businessId: string, ruleId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.COMMISSIONS_RULES_MANAGE);
    const existing = await prisma.staffCommissionRule.findFirst({
      where: { id: ruleId, businessId }, select: { id: true },
    });
    if (!existing) throw new AppError('Kural bulunamadı', 404, ErrorCodes.NOT_FOUND);
    await prisma.staffCommissionRule.delete({ where: { id: ruleId } });
  }

  /**
   * Prim ozeti.
   *
   * YETKI: isletme sahibi herkesi gorur; personel YALNIZCA kendini. Personelin
   * is arkadasinin kazancini gormesi kabul edilemez.
   */
  async summary(
    businessId: string, userId: string, role: string,
    from: Date, to: Date, requestedStaffId?: string,
  ) {
    await assertBusinessMember(businessId, userId, role);

    // Personel varsayilan olarak yalnizca kendi primini gorur; "tum primler"
    // izni verilmisse baskasininkini de gorebilir. Isletme sahibi her zaman
    // herkesi gorur.
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.COMMISSIONS_VIEW_OWN);
    let staffFilter = requestedStaffId;
    if (!hasPermission(scope, STAFF_PERMISSIONS.COMMISSIONS_VIEW_ALL)) {
      if (!scope.staffId) {
        throw new AppError('Personel kaydınız bulunamadı', 403, ErrorCodes.FORBIDDEN);
      }
      // Istegi yok say: izinsiz personel baskasinin primini goremez.
      staffFilter = scope.staffId;
    }

    const entries = await prisma.staffCommissionEntry.findMany({
      where: {
        businessId,
        ...(staffFilter ? { staffId: staffFilter } : {}),
        createdAt: { gte: from, lte: to },
      },
      include: {
        staff: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    // Hakedis okuma aninda hesaplanir: defter append-only oldugu icin
    // guncellenebilir bir alan tutulamiyor.
    const checkoutIds = [...new Set(entries.map((entry) => entry.checkoutId).filter(Boolean))] as string[];
    const payments = checkoutIds.length > 0
      ? await prisma.checkoutPayment.findMany({
          where: { checkoutId: { in: checkoutIds }, isCancelled: false },
          select: { checkoutId: true, amount: true },
        })
      : [];
    const collectedByCheckout = new Map<string, number>();
    for (const payment of payments) {
      if (!payment.checkoutId) continue;
      collectedByCheckout.set(
        payment.checkoutId,
        (collectedByCheckout.get(payment.checkoutId) ?? 0) + payment.amount,
      );
    }

    const byStaff = new Map<string, { name: string; accrued: number; earned: number }>();
    for (const entry of entries) {
      const key = entry.staffId;
      if (!byStaff.has(key)) {
        byStaff.set(key, {
          name: `${entry.staff.firstName} ${entry.staff.lastName}`.trim(),
          accrued: 0,
          earned: 0,
        });
      }
      const row = byStaff.get(key)!;
      row.accrued += entry.amount;
      const collected = entry.checkoutId ? collectedByCheckout.get(entry.checkoutId) ?? 0 : 0;
      row.earned += earnedPortion(entry.amount, entry.checkoutTotal, collected);
    }

    const paidOut = await prisma.staffCommissionPayout.groupBy({
      by: ['staffId'],
      where: {
        businessId,
        ...(staffFilter ? { staffId: staffFilter } : {}),
        createdAt: { gte: from, lte: to },
      },
      _sum: { amount: true },
    });
    const paidByStaff = new Map(paidOut.map((row) => [row.staffId, row._sum.amount ?? 0]));

    return {
      from,
      to,
      rows: Array.from(byStaff.entries()).map(([staffId, row]) => ({
        staffId,
        name: row.name,
        accrued: row.accrued,
        earned: row.earned,
        paid: paidByStaff.get(staffId) ?? 0,
        balance: row.earned - (paidByStaff.get(staffId) ?? 0),
      })).sort((a, b) => b.earned - a.earned),
    };
  }

  /**
   * Prim odemesi. Kasaya gider olarak da yazilir.
   *
   * Gider aciklamasina personel adi YAZILMAZ: masraf listesi ayri bir yetkiyle
   * (expenses.view) personele acilabiliyor; ad yazilsaydi o yetkiyi alan
   * personel is arkadasinin kazancini masraf listesinden okurdu.
   */
  async payout(
    businessId: string, userId: string, role: string,
    data: { staffId: string; amount: number; periodFrom: Date; periodTo: Date; note?: string | null },
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.COMMISSIONS_PAYOUT);

    const staff = await prisma.staff.findFirst({
      where: { id: data.staffId, businessId }, select: { id: true },
    });
    if (!staff) throw new AppError('Personel bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    if (data.amount <= 0) {
      throw new AppError('Ödeme tutarı sıfırdan büyük olmalı', 422, ErrorCodes.VALIDATION_ERROR);
    }

    return prisma.$transaction(async (tx) => {
      // CIFT ODEME KORUMASI — bakiye TUM ZAMANLAR uzerinden.
      //
      // Onceden hicbir kontrol yoktu: ayni donemin primi iki kez odenebiliyor,
      // sistem "bu kadar hak edilmis, fazlasi odenemez" demiyordu. Bakiye
      // donem penceresiyle DEGIL tum zamanlarla hesaplanir; pencereyle
      // hesaplansaydi ayni tutar farkli donem araliklariyla tekrar odenebilirdi.
      // Hesap ozetle ayni: hak edis = tahakkuk x (tahsilat / adisyon toplami).
      const allEntries = await tx.staffCommissionEntry.findMany({
        where: { businessId, staffId: data.staffId },
        select: { amount: true, checkoutTotal: true, checkoutId: true },
      });
      const entryCheckoutIds = [...new Set(allEntries.map((e) => e.checkoutId).filter(Boolean))] as string[];
      const activePayments = entryCheckoutIds.length > 0
        ? await tx.checkoutPayment.findMany({
            where: { checkoutId: { in: entryCheckoutIds }, isCancelled: false },
            select: { checkoutId: true, amount: true },
          })
        : [];
      const collectedByCheckout = new Map<string, number>();
      for (const payment of activePayments) {
        if (!payment.checkoutId) continue;
        collectedByCheckout.set(
          payment.checkoutId,
          (collectedByCheckout.get(payment.checkoutId) ?? 0) + payment.amount,
        );
      }
      let totalEarned = 0;
      for (const entry of allEntries) {
        const collected = entry.checkoutId ? collectedByCheckout.get(entry.checkoutId) ?? 0 : 0;
        totalEarned += earnedPortion(entry.amount, entry.checkoutTotal, collected);
      }
      const paidAggregate = await tx.staffCommissionPayout.aggregate({
        where: { businessId, staffId: data.staffId },
        _sum: { amount: true },
      });
      const balance = totalEarned - (paidAggregate._sum.amount ?? 0);
      if (data.amount > balance) {
        const balanceTL = (Math.max(0, balance) / 100).toLocaleString('tr-TR', {
          minimumFractionDigits: 2, maximumFractionDigits: 2,
        });
        throw new AppError(
          `Ödenebilir prim bakiyesi ${balanceTL} TL; daha fazlası ödenemez.`,
          422,
          ErrorCodes.VALIDATION_ERROR,
        );
      }
      const category = await tx.expenseCategory.findFirst({
        where: { businessId, name: PAYOUT_EXPENSE_CATEGORY },
        select: { id: true },
      }) ?? await tx.expenseCategory.create({
        data: { businessId, name: PAYOUT_EXPENSE_CATEGORY },
        select: { id: true },
      });

      const expense = await tx.expense.create({
        data: {
          businessId,
          categoryId: category.id,
          amount: data.amount,
          expenseDate: new Date(),
          // Nakit varsayilan; isletme kasadan odemeyi baska yontemle yaptiysa
          // masraf ekranindan duzeltebilir.
          paymentMethod: 'CASH',
          // Personel adi BILINCLI olarak yok; bkz. metot aciklamasi.
          description: 'Personel prim ödemesi',
          createdById: userId,
        },
      });

      return tx.staffCommissionPayout.create({
        data: {
          businessId,
          staffId: data.staffId,
          amount: data.amount,
          periodFrom: data.periodFrom,
          periodTo: data.periodTo,
          expenseId: expense.id,
          note: data.note ?? null,
          createdById: userId,
        },
      });
    });
  }
}

export const commissionsService = new CommissionsService();
