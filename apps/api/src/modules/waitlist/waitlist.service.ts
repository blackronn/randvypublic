import { prisma } from '@appointly/database';
import { CustomerNameSource, type Prisma } from '@prisma/client';
import { assertBusinessMember, isBusinessCustomer } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { canViewCustomerContact, stripCustomerContact } from '../../lib/customer-visibility.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { getLocalMinutesFromDate } from '../../utils/time.js';
import { dispatchInAppNotification } from '../../utils/notify.helpers.js';
import { linkManualToExistingUser, normalizePhone, phoneVariants } from '../../utils/phone.js';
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
  /**
   * Elle girilen kisi (guestName + guestPhone) musteri defterine de yazilsin mi?
   * Yalnizca defterden secim YAPILMAMISKEN anlamli; secim varsa yok sayilir.
   */
  saveToCustomers?: boolean;
}

/**
 * "Ayse Yilmaz" -> { firstName: 'Ayse', lastName: 'Yilmaz' }
 * Bekleme listesi tek bir ad alani tutuyor, ManualCustomer ise ikiye ayirir.
 */
export function splitPersonName(fullName: string): { firstName: string; lastName: string | null } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') || null };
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
    // Once uyelik, sonra yetki. Kapsam bir kez cozulur: asagida telefon
    // gizleme kararinda da ayni kapsam kullaniliyor.
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.WAITLIST_VIEW);

    const entries = await prisma.waitlistEntry.findMany({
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

    // BEKLEME LISTESI EN GENIS TELEFON SIZINTISIYDI: her personel, siradaki
    // TUM musterilerin numarasini tek istekte okuyabiliyordu. Yetki yoksa
    // numara yanittan cikarilir; misafir kaydinda numara entry'nin kendi
    // alanindadir (guestPhone), o da ayni kurala tabidir.
    if (canViewCustomerContact(scope)) return entries;
    return entries.map(({ guestPhone: _guestPhone, ...entry }) => ({
      ...entry,
      customer: stripCustomerContact(entry.customer),
      manualCustomer: stripCustomerContact(entry.manualCustomer),
    }));
  }

  async create(
    businessId: string,
    userId: string,
    role: string,
    data: CreateWaitlistEntryInput,
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.WAITLIST_MANAGE);

    // Kaydi dogrudan sirada one almak ayri bir yetki. Aksi halde sira
    // degistirme yetkisi olmayan personel kaydi -100 oncelikle acip ayni
    // sonuca ulasirdi.
    if (data.priority !== undefined && data.priority !== 0) {
      assertPermission(scope, STAFF_PERMISSIONS.WAITLIST_PRIORITY);
    }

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

    // MUSTERI KIMLIGI DE DOGRULANMALI.
    //
    // Onceden serviceId ve staffId isletme kapsaminda kontrol ediliyor ama
    // customerId ile manualCustomerId dogrudan yaziliyordu. list() bu kayitlari
    // musterinin ADI ve TELEFONUYLA donduruyor; yani bir isletme, baska bir
    // isletmenin defterindeki kaydin kimligini bekleme listesine yazip o kisinin
    // iletisim bilgisini okuyabilirdi. Adisyon olusturmada ayni kural zaten
    // uygulaniyor (checkout.routes.ts), bekleme listesinde eksikti.
    if (data.manualCustomerId) {
      const manual = await prisma.manualCustomer.findFirst({
        where: { id: data.manualCustomerId, businessId },
        select: { id: true },
      });
      if (!manual) throw new AppError('Müşteri bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (data.customerId && !(await isBusinessCustomer(data.customerId, businessId))) {
      throw new AppError('Müşteri bu işletmeye ait değil', 403, ErrorCodes.FORBIDDEN);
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

    // Defterden zaten biri secilmisse bayrak anlamsiz: sessizce yok sayilir.
    const saveToDirectory =
      data.saveToCustomers === true && !data.customerId && !data.manualCustomerId;

    // Dogrulamalar islem disinda yapilir; transaction icinde erken patlamak yerine
    // istegi hic baslatmadan reddetmek daha ucuz.
    let directoryPhone: string | null = null;
    let directoryName = { firstName: '', lastName: null as string | null };
    if (saveToDirectory) {
      // Elle musteri eklemeyle AYNI kural: daima +90XXXXXXXXXX, 10-15 rakam.
      // Aksi halde defterde iki farkli telefon standardi olusurdu.
      directoryPhone = normalizePhone(data.guestPhone);
      const digits = directoryPhone?.replace(/\D/g, '') ?? '';
      if (!directoryPhone || digits.length < 10 || digits.length > 15) {
        throw new AppError('Geçerli bir telefon numarası girin', 422, ErrorCodes.VALIDATION_ERROR);
      }
      directoryName = splitPersonName(data.guestName ?? '');
      if (!directoryName.firstName) {
        throw new AppError(
          'Müşteri defterine eklemek için ad soyad gerekli',
          422,
          ErrorCodes.VALIDATION_ERROR,
        );
      }
    }

    // Musteri ile bekleme kaydi TEK islemde yazilir: kayit patlarsa defterde
    // sahipsiz bir musteri kalmamali.
    const { entry, createdCustomerId } = await prisma.$transaction(async (tx) => {
      let manualCustomerId = data.manualCustomerId ?? null;
      let createdCustomerId: string | null = null;

      if (saveToDirectory && directoryPhone) {
        // Ayni telefon defterde varsa YENI KAYIT ACILMAZ: kutucuk her
        // isaretlendiginde ayni kisi cogalirdi. Eski format varyantlari da aranir.
        const existing = await tx.manualCustomer.findFirst({
          where: { businessId, isActive: true, phone: { in: phoneVariants(directoryPhone) } },
          select: { id: true },
        });
        if (existing) {
          manualCustomerId = existing.id;
        } else {
          const created = await tx.manualCustomer.create({
            data: {
              businessId,
              firstName: directoryName.firstName,
              lastName: directoryName.lastName,
              phone: directoryPhone,
              notes: 'Bekleme listesinden eklendi',
              // Panelden elle girildi: web randevusu bu ismi ezemesin.
              nameSource: CustomerNameSource.MANUAL,
            },
            select: { id: true },
          });
          manualCustomerId = created.id;
          createdCustomerId = created.id;
        }
      }

      const created = await tx.waitlistEntry.create({
        data: {
          businessId,
          serviceId: data.serviceId,
          staffId: data.staffId ?? null,
          customerId: data.customerId ?? null,
          manualCustomerId,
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

      return { entry: created, createdCustomerId };
    });

    // Ayni telefonlu uygulama kullanicisi varsa baglanir. Elle eklemedeki ile
    // ayni sessiz adim; islem disinda, kaydi bloklamadan calisir.
    if (createdCustomerId && directoryPhone) {
      await linkManualToExistingUser(createdCustomerId, directoryPhone);
    }

    return entry;
  }

  async cancel(businessId: string, entryId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.WAITLIST_MANAGE);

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
    // Once yalnizca isletme sahibindeydi; artik yetkisi olan personel de
    // sirayi degistirebilir.
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.WAITLIST_PRIORITY);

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
