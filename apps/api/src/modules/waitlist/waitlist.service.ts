import { prisma } from '@appointly/database';
import type { Prisma } from '@prisma/client';
import { assertBusinessMember, assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { getLocalMinutesFromDate } from '../../utils/time.js';
import { dispatchInAppNotification } from '../../utils/notify.helpers.js';
import { pickWaitlistCandidate, type OpenSlot } from './waitlist-policy.js';

/** Teklifin gecerlilik suresi. Dolunca slot siradaki kisiye acilir. */
const OFFER_TTL_MINUTES = 120;

const localMinutes = (date: Date) => getLocalMinutesFromDate(date);
/** Istanbul takvim gununun baslangici. */
const localDayStart = (date: Date) => {
  const local = new Date(date.toLocaleString('en-US', { timeZone: 'Europe/Istanbul' }));
  return new Date(local.getFullYear(), local.getMonth(), local.getDate());
};

export interface CreateWaitlistEntryInput {
  serviceId: string;
  staffId?: string | null;
  customerId?: string | null;
  manualCustomerId?: string | null;
  guestName?: string | null;
  guestPhone?: string | null;
  fromDate: Date;
  toDate: Date;
  earliestTime?: string | null;
  latestTime?: string | null;
  priority?: number;
  note?: string | null;
}

/**
 * Bosalan slot icin siradaki kisiye teklif gonderir.
 *
 * Randevu iptal edildiginde ve ertelendiginde cagrilir. Teklif gonderilemezse
 * (uygun aday yok, slot zaten teklif edilmis) sessizce gecer: bu bir yan
 * ozellik, ana islemi (iptal/erteleme) HICBIR KOSULDA bloklamamali.
 */
export async function offerOpenSlot(slot: OpenSlot): Promise<{ offered: boolean }> {
  try {
    const candidates = await prisma.waitlistEntry.findMany({
      where: {
        serviceId: slot.serviceId,
        status: 'WAITING',
        // Gecmis tarihli kayitlar bosuna degerlendirilmesin.
        toDate: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      select: {
        id: true, serviceId: true, staffId: true, fromDate: true, toDate: true,
        earliestTime: true, latestTime: true, priority: true, createdAt: true,
        customerId: true, businessId: true,
      },
    });

    const picked = pickWaitlistCandidate(candidates, slot, localMinutes, localDayStart);
    if (!picked) return { offered: false };

    const entry = candidates.find((item) => item.id === picked.id)!;

    const offer = await prisma.$transaction(async (tx) => {
      const created = await tx.waitlistOffer.create({
        data: {
          entryId: picked.id,
          staffId: slot.staffId,
          startTime: slot.startTime,
          endTime: slot.endTime,
          expiresAt: new Date(Date.now() + OFFER_TTL_MINUTES * 60_000),
        },
      });
      await tx.waitlistEntry.update({
        where: { id: picked.id },
        data: { status: 'OFFERED' },
      });
      return created;
    });

    if (entry.customerId) {
      dispatchInAppNotification({
        userId: entry.customerId,
        type: 'SYSTEM',
        title: 'Bekleme listesinden yer açıldı',
        body: 'Beklediğiniz saat için yer açıldı. Teklifi kabul etmek için dokunun.',
        data: { waitlistOfferId: offer.id, action: 'WAITLIST_OFFER' },
      });
    }

    return { offered: true };
  } catch (error) {
    // Ayni slot icin baska bir supurge zaten teklif olusturmus olabilir
    // (kismi benzersiz indeks P2002 verir). Bu bir hata degil, yaris kaybi.
    if ((error as { code?: string }).code === 'P2002') return { offered: false };
    // Teklif gonderilemedi diye iptal/erteleme geri alinmamali.
    console.error('[bekleme-listesi] teklif gonderilemedi', error);
    return { offered: false };
  }
}

/**
 * Suresi dolan teklifleri dusurur ve kaydi tekrar siraya alir.
 * Cron tarafindan cagrilir.
 */
export async function expireStaleOffers(): Promise<{ expired: number }> {
  const stale = await prisma.waitlistOffer.findMany({
    where: { status: 'OFFERED', expiresAt: { lt: new Date() } },
    select: { id: true, entryId: true },
  });
  if (stale.length === 0) return { expired: 0 };

  await prisma.$transaction(async (tx) => {
    await tx.waitlistOffer.updateMany({
      where: { id: { in: stale.map((offer) => offer.id) } },
      data: { status: 'EXPIRED', respondedAt: new Date() },
    });
    // Kayit tekrar WAITING'e doner; siradaki bos slotta yeniden degerlendirilir.
    await tx.waitlistEntry.updateMany({
      where: { id: { in: stale.map((offer) => offer.entryId) }, status: 'OFFERED' },
      data: { status: 'WAITING' },
    });
  });

  return { expired: stale.length };
}

export class WaitlistService {
  async list(businessId: string, userId: string, role: string, status?: string) {
    await assertBusinessMember(businessId, userId, role);
    return prisma.waitlistEntry.findMany({
      where: { businessId, ...(status ? { status: status as never } : {}) },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      include: {
        service: { select: { id: true, name: true } },
        staff: { select: { id: true, firstName: true, lastName: true } },
        customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
        manualCustomer: { select: { id: true, firstName: true, lastName: true, phone: true } },
        offers: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
  }

  async create(
    businessId: string,
    userId: string,
    role: string,
    data: CreateWaitlistEntryInput,
  ) {
    await assertBusinessMember(businessId, userId, role);

    const service = await prisma.service.findFirst({
      where: { id: data.serviceId, businessId, isActive: true },
      select: { id: true },
    });
    if (!service) throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);

    if (data.staffId) {
      const staff = await prisma.staff.findFirst({
        where: { id: data.staffId, businessId, isActive: true },
        select: { id: true },
      });
      if (!staff) throw new AppError('Personel bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }

    if (data.toDate < data.fromDate) {
      throw new AppError('Bitiş tarihi başlangıçtan önce olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if (!data.customerId && !data.manualCustomerId && !data.guestPhone) {
      throw new AppError(
        'Müşteri veya telefon bilgisi gerekli; aksi halde yer açıldığında haber verilemez',
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }

    return prisma.waitlistEntry.create({
      data: {
        businessId,
        serviceId: data.serviceId,
        staffId: data.staffId ?? null,
        customerId: data.customerId ?? null,
        manualCustomerId: data.manualCustomerId ?? null,
        guestName: data.guestName ?? null,
        guestPhone: data.guestPhone ?? null,
        fromDate: data.fromDate,
        toDate: data.toDate,
        earliestTime: data.earliestTime ?? null,
        latestTime: data.latestTime ?? null,
        priority: data.priority ?? 0,
        note: data.note ?? null,
      },
    });
  }

  async cancel(businessId: string, entryId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const entry = await prisma.waitlistEntry.findFirst({
      where: { id: entryId, businessId },
      select: { id: true },
    });
    if (!entry) throw new AppError('Bekleme kaydı bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await prisma.$transaction(async (tx) => {
      await tx.waitlistOffer.updateMany({
        where: { entryId, status: 'OFFERED' },
        data: { status: 'DECLINED', respondedAt: new Date() },
      });
      await tx.waitlistEntry.update({ where: { id: entryId }, data: { status: 'CANCELLED' } });
    });
  }

  async setPriority(
    businessId: string,
    entryId: string,
    userId: string,
    role: string,
    priority: number,
  ) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);
    const entry = await prisma.waitlistEntry.findFirst({
      where: { id: entryId, businessId },
      select: { id: true },
    });
    if (!entry) throw new AppError('Bekleme kaydı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    return prisma.waitlistEntry.update({ where: { id: entryId }, data: { priority } });
  }

  /**
   * Teklifi reddet. Kayit tekrar siraya girer ve slot bir sonraki taramada
   * baskasina teklif edilebilir.
   */
  async declineOffer(offerId: string, userId: string) {
    const offer = await prisma.waitlistOffer.findUnique({
      where: { id: offerId },
      include: { entry: { select: { id: true, customerId: true } } },
    });
    if (!offer) throw new AppError('Teklif bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (offer.entry.customerId && offer.entry.customerId !== userId) {
      throw new AppError('Bu teklif size ait değil', 403, ErrorCodes.FORBIDDEN);
    }
    if (offer.status !== 'OFFERED') {
      throw new AppError('Bu teklif artık geçerli değil', 409, ErrorCodes.CONFLICT);
    }

    await prisma.$transaction(async (tx) => {
      await tx.waitlistOffer.update({
        where: { id: offerId },
        data: { status: 'DECLINED', respondedAt: new Date() },
      });
      await tx.waitlistEntry.update({
        where: { id: offer.entry.id },
        data: { status: 'WAITING' },
      });
    });
  }

  /**
   * Teklifi kabul et.
   *
   * Randevu olusturma isini CAGIRAN yapar; bu metot yalnizca teklifin hala
   * gecerli oldugunu dogrular ve isaretler. Boylece kabul akisi, panelin
   * "kendi kisitini bilerek del" semantigini degil PUBLIC randevu
   * semantigini kullanir: calisma saati, izin ve kaynak kontrolu calisir.
   */
  async acceptOfferInTransaction(
    tx: Prisma.TransactionClient,
    offerId: string,
    appointmentId: string,
  ) {
    const offer = await tx.waitlistOffer.findUnique({
      where: { id: offerId },
      select: { id: true, status: true, expiresAt: true, entryId: true },
    });
    if (!offer) throw new AppError('Teklif bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (offer.status !== 'OFFERED') {
      throw new AppError('Bu teklif artık geçerli değil', 409, ErrorCodes.CONFLICT);
    }
    if (offer.expiresAt < new Date()) {
      throw new AppError('Teklifin süresi doldu', 409, ErrorCodes.CONFLICT);
    }

    await tx.waitlistOffer.update({
      where: { id: offerId },
      data: { status: 'ACCEPTED', respondedAt: new Date(), appointmentId },
    });
    await tx.waitlistEntry.update({
      where: { id: offer.entryId },
      data: { status: 'FULFILLED' },
    });
  }
}

export const waitlistService = new WaitlistService();
