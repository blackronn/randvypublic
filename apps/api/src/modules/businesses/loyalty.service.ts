/**
 * Sadakat Puanı Servisi
 *
 * Business sahipleri:
 *  - loyaltyEnabled toggle ile sistemi aç/kapat
 *  - loyaltyEarnRate ile 100₺ harcama başına kaç puan kazanılacağını belirler
 *
 * Müşteri puanları:
 *  - APPOINTMENT kaynaklı: randevu COMPLETED olduğunda otomatik eklenir
 *  - MANUAL_ADD / MANUAL_REDEEM: owner manuel ekleme/düşme
 */
import { prisma } from '@appointly/database';
import { LoyaltySource } from '@prisma/client';
import { assertBusinessMember, assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

class LoyaltyService {
  /** Bir işletmenin sadakat ayarlarını oku. */
  async getSettings(businessId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const b = await prisma.business.findUnique({
      where: { id: businessId },
      select: { loyaltyEnabled: true, loyaltyEarnRate: true },
    });
    if (!b) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    return {
      enabled: b.loyaltyEnabled,
      earnRate: b.loyaltyEarnRate, // 100₺ → bu kadar puan
      explanation: `Her 100₺ harcamada müşteri ${b.loyaltyEarnRate} puan kazanır.`,
    };
  }

  /** Ayarları güncelle (sadece owner). */
  async updateSettings(
    businessId: string,
    userId: string,
    role: string,
    input: { enabled?: boolean; earnRate?: number },
  ) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);
    if (input.earnRate !== undefined && (input.earnRate < 0 || input.earnRate > 100)) {
      throw new AppError('Puan oranı 0-100 arasında olmalı', 422, ErrorCodes.VALIDATION_ERROR);
    }
    const updated = await prisma.business.update({
      where: { id: businessId },
      data: {
        ...(input.enabled !== undefined && { loyaltyEnabled: input.enabled }),
        ...(input.earnRate !== undefined && { loyaltyEarnRate: input.earnRate }),
      },
      select: { loyaltyEnabled: true, loyaltyEarnRate: true },
    });
    return { enabled: updated.loyaltyEnabled, earnRate: updated.loyaltyEarnRate };
  }

  /** Bir randevudan kazanılacak puanı hesapla. */
  private calculatePoints(totalPrice: number, earnRate: number): number {
    // 100₺ → earnRate puan → 1₺ = earnRate/100 puan
    return Math.floor((totalPrice * earnRate) / 100);
  }

  /**
   * Randevu COMPLETED olduğunda çağrılır — appointments.service'den.
   * Idempotent: aynı randevu için 2 kere çağrılırsa duplicate eklemez.
   */
  async earnFromAppointment(appointmentId: string): Promise<{ earned: number } | null> {
    const appt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        businessId: true,
        customerId: true,
        walkInName: true,
        totalPrice: true,
        business: {
          select: { loyaltyEnabled: true, loyaltyEarnRate: true },
        },
      },
    });
    if (!appt || !appt.business.loyaltyEnabled) return null;

    const price = (appt.totalPrice as { toNumber: () => number }).toNumber();
    const points = this.calculatePoints(price, appt.business.loyaltyEarnRate);
    if (points <= 0) return null;

    // Idempotency — bu randevu için zaten kayıt var mı?
    const existing = await prisma.loyaltyTransaction.findFirst({
      where: { appointmentId: appt.id, source: LoyaltySource.APPOINTMENT },
    });
    if (existing) return { earned: 0 }; // zaten işlenmiş

    // ManualCustomer var mı (walkInName ile eşleşen)?
    let manualCustomerId: string | null = null;
    if (!appt.customerId && appt.walkInName) {
      const mc = await prisma.manualCustomer.findFirst({
        where: { businessId: appt.businessId, firstName: { startsWith: appt.walkInName.split(' ')[0] } },
        select: { id: true },
      });
      manualCustomerId = mc?.id ?? null;
    }

    if (!appt.customerId && !manualCustomerId) {
      // Hiçbir müşteriye bağlanamadı → atla
      return null;
    }

    // Loyalty account upsert
    const loyalty = await prisma.customerLoyalty.upsert({
      where: appt.customerId
        ? { businessId_userId: { businessId: appt.businessId, userId: appt.customerId } }
        : { businessId_manualCustomerId: { businessId: appt.businessId, manualCustomerId: manualCustomerId! } },
      update: { totalPoints: { increment: points } },
      create: {
        businessId: appt.businessId,
        userId: appt.customerId,
        manualCustomerId,
        totalPoints: points,
      },
    });

    await prisma.loyaltyTransaction.create({
      data: {
        loyaltyId: loyalty.id,
        businessId: appt.businessId,
        points,
        source: LoyaltySource.APPOINTMENT,
        appointmentId: appt.id,
        note: 'Tamamlanan randevu',
      },
    });

    return { earned: points };
  }

  /** Bir müşterinin puanını ve geçmişini getir. */
  async getCustomerLoyalty(
    businessId: string,
    customerKey: { userId?: string; manualCustomerId?: string },
    requestUserId: string,
    role: string,
  ) {
    await assertBusinessMember(businessId, requestUserId, role);
    if (!customerKey.userId && !customerKey.manualCustomerId) {
      throw new AppError('Müşteri kimliği gerekli', 400, ErrorCodes.BAD_REQUEST);
    }

    const account = await prisma.customerLoyalty.findFirst({
      where: {
        businessId,
        ...(customerKey.userId
          ? { userId: customerKey.userId }
          : { manualCustomerId: customerKey.manualCustomerId }),
      },
      include: {
        transactions: {
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: {
            id: true,
            points: true,
            source: true,
            note: true,
            createdAt: true,
            appointmentId: true,
          },
        },
      },
    });

    return {
      totalPoints: account?.totalPoints ?? 0,
      transactions: account?.transactions ?? [],
    };
  }

  /** Owner manuel puan ekler veya düşer (negatif değer = düş). */
  async manualAdjust(
    businessId: string,
    userId: string,
    role: string,
    input: {
      customerId?: string;
      manualCustomerId?: string;
      points: number;
      note?: string;
    },
  ) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);
    if (!input.customerId && !input.manualCustomerId) {
      throw new AppError('Müşteri kimliği gerekli', 400, ErrorCodes.BAD_REQUEST);
    }
    if (input.points === 0 || !Number.isInteger(input.points)) {
      throw new AppError('Geçerli (tamsayı, 0 olmayan) puan değeri gerekli', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const loyalty = await prisma.customerLoyalty.upsert({
      where: input.customerId
        ? { businessId_userId: { businessId, userId: input.customerId } }
        : { businessId_manualCustomerId: { businessId, manualCustomerId: input.manualCustomerId! } },
      update: { totalPoints: { increment: input.points } },
      create: {
        businessId,
        userId: input.customerId,
        manualCustomerId: input.manualCustomerId,
        totalPoints: input.points,
      },
    });

    // Negatif bakiyeye düşmesin
    if (loyalty.totalPoints < 0) {
      await prisma.customerLoyalty.update({
        where: { id: loyalty.id },
        data: { totalPoints: 0 },
      });
      throw new AppError('Yetersiz puan — düşülemez', 400, ErrorCodes.BAD_REQUEST);
    }

    await prisma.loyaltyTransaction.create({
      data: {
        loyaltyId: loyalty.id,
        businessId,
        points: input.points,
        source: input.points > 0 ? LoyaltySource.MANUAL_ADD : LoyaltySource.MANUAL_REDEEM,
        note: input.note,
      },
    });

    return { totalPoints: loyalty.totalPoints };
  }
}

export const loyaltyService = new LoyaltyService();
