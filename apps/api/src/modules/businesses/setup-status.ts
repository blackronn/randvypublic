import { prisma } from '@appointly/database';

/**
 * ISLETME KURULUM DURUMU — panel menusundeki "Isletmeni tamamla" karti.
 *
 * Adimlarin SIRASI kullanicinin akisi (ve mantiksal bagimlilik): once hizmet
 * kurulur, sonra o hizmetleri verecek personel eklenir, sonra calisma saati
 * girilir, en son fotograf. Sunucu sirayi verir; arayuz listeyi bu sirayla
 * cizer ve ilk tamamlanmamis adimi "siradaki" olarak vurgular.
 *
 * "Online randevu linki paylasildi / goruntulendi" adimi BILEREK YOK: link
 * goruntuleme ya da paylasim kaydi tutulmuyor (QrCode/QrScan admin'in
 * dagittigi basili afis icin, panel linki icin degil). Olculemeyen bir
 * adim uydurmak yerine adim hic konmadi; veri tutulmaya baslanirsa buraya
 * `online` olarak eklenir, arayuz anahtari zaten taniyor.
 */
export const SETUP_STEP_KEYS = ['services', 'staff', 'hours', 'photos'] as const;
export type SetupStepKey = (typeof SETUP_STEP_KEYS)[number];

export interface SetupStep {
  key: SetupStepKey;
  done: boolean;
}

export interface SetupStatus {
  steps: SetupStep[];
  completed: number;
  total: number;
  allDone: boolean;
}

/** Sayimlardan adim durumuna. Sorgudan ayri tutuldu ki tek basina test edilsin. */
export interface SetupCounts {
  /** Aktif hizmet sayisi. */
  activeServices: number;
  /** Sahibin KENDI kaydi haric aktif personel sayisi. */
  activeStaffExcludingOwner: number;
  /** Calisma saati girilmis (kapali isaretlenmemis) gun sayisi. */
  openDays: number;
  /** Galeri fotografi sayisi. */
  galleryImages: number;
  /** Kapak fotografi var mi? Galeri bos olsa da kapak, fotograf adimini tamamlar. */
  hasCover: boolean;
}

export function buildSetupStatus(counts: SetupCounts): SetupStatus {
  const done: Record<SetupStepKey, boolean> = {
    services: counts.activeServices > 0,
    staff: counts.activeStaffExcludingOwner > 0,
    hours: counts.openDays > 0,
    photos: counts.galleryImages > 0 || counts.hasCover,
  };
  const steps = SETUP_STEP_KEYS.map((key) => ({ key, done: done[key] }));
  const completed = steps.filter((step) => step.done).length;
  return {
    steps,
    completed,
    total: steps.length,
    allDone: completed === steps.length,
  };
}

/**
 * Menu her acilista cagiriyor: sayimlar tek Promise.all icinde ve YALNIZCA
 * count() ile — liste cekilmez. Isletme kaydi (ownerId, coverUrl) zaten
 * uyelik kontrolunden elde geliyor; ikinci kez okunmaz.
 */
export async function getBusinessSetupStatus(business: {
  id: string;
  ownerId: string;
  coverUrl: string | null;
}): Promise<SetupStatus> {
  const [activeServices, activeStaffExcludingOwner, openDays, galleryImages] = await Promise.all([
    prisma.service.count({ where: { businessId: business.id, isActive: true } }),
    // Sahip isletme acilirken otomatik bir personel kaydi alir; o kayit
    // "personel eklendi" SAYILMAZ. Hesapsiz (userId null) personel ise sayilir:
    // `not` tek basina NULL satirlari da eledigi icin OR ile acikca yazildi.
    prisma.staff.count({
      where: {
        businessId: business.id,
        isActive: true,
        OR: [{ userId: null }, { userId: { not: business.ownerId } }],
      },
    }),
    // Kapali isaretlenmis gun "saat girilmis" sayilmaz; musteri o gune randevu
    // alamaz. En az bir acik gun gerekir.
    prisma.businessHour.count({ where: { businessId: business.id, isClosed: false } }),
    prisma.businessImage.count({ where: { businessId: business.id } }),
  ]);

  return buildSetupStatus({
    activeServices,
    activeStaffExcludingOwner,
    openDays,
    galleryImages,
    hasCover: !!business.coverUrl,
  });
}
