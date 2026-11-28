import { prisma } from '@appointly/database';
import { AppointmentStatus, type Prisma } from '@prisma/client';
import { assertBusinessMember, assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import {
  DEFAULT_STAFF_PERMISSIONS,
  STAFF_PERMISSIONS,
  assertCanGrant,
  assertPermission,
  hasPermission,
  isValidPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { hashPassword } from '../../utils/hash.js';
import { normalizePhone } from '../../utils/phone.js';
import { randomInt } from 'node:crypto';
import { hoursSnapshot, recordBusinessChange, resolveAuditActor } from '../../lib/business-audit.js';

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

const STAFF_COLORS = [
  '#6C47FF', '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4',
  '#FFEAA7', '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE',
];

async function pickStaffColor(businessId: string): Promise<string> {
  const existing = await prisma.staff.findMany({
    where: { businessId, isActive: true },
    select: { color: true },
  });
  const usedColors = new Set(existing.map((s) => s.color).filter(Boolean));
  const free = STAFF_COLORS.find((c) => !usedColors.has(c));
  return free ?? STAFF_COLORS[existing.length % STAFF_COLORS.length];
}

export interface CreateStaffInput {
  firstName: string;
  lastName: string;
  bio?: string;
  avatarUrl?: string;
  color?: string;
  serviceIds: string[];
  /** NULL/bos = personel tum bolumlerde calisir. */
  sectionId?: string | null;
  /** Ek yetkiler. Bos = temel personel yetkisi. */
  permissions?: string[];
  // Opsiyonel: hesap oluşturma — email verilirse User yaratılır + geçici şifre döner
  email?: string;
  phone?: string;
}

function generateTempPassword(): string {
  // Kriptografik RNG: personel geçici şifresi Math.random ile tahmin edilemez.
  const upper = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const all = upper + lower + digits + symbols;
  const pick = (source: string) => source[randomInt(source.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < 14) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export interface UpdateStaffInput {
  firstName?: string;
  lastName?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  color?: string | null;
  serviceIds?: string[];
  isActive?: boolean;
  isAvailable?: boolean;
  sectionId?: string | null;
  permissions?: string[];
  slotIntervalMinutes?: number | null;
  /** Kisinin kendi tercihi; yalnizca kendisi degistirebilir. */
  showEarnings?: boolean;
}

export interface StaffHourInput {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

export class StaffService {
  async listActive(businessId: string) {
    const staff = await prisma.staff.findMany({
      where: { businessId, isActive: true },
      include: {
        staffServices: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                durationMinutes: true,
                price: true,
                maxPrice: true,
                currency: true,
                isActive: true,
              },
            },
          },
        },
      },
      orderBy: { firstName: 'asc' },
    });

    return staff.map((member) => ({
      id: member.id,
      firstName: member.firstName,
      lastName: member.lastName,
      avatarUrl: member.avatarUrl,
      bio: member.bio,
      color: member.color,
      services: member.staffServices
        .filter((ss) => ss.service?.isActive)
        .map((ss) => ({
          ...ss.service!,
          price: decimalToNumber(ss.service!.price),
          maxPrice: ss.service!.maxPrice == null ? null : decimalToNumber(ss.service!.maxPrice),
        })),
    }));
  }

  async listAll(businessId: string, userId: string, role: string) {
    // Once uyelik, sonra yetki.
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);

    // Ekibin tamamini gormek staff.view ister. Yetkisi olmayan personel yine
    // KENDI kaydini gorur: kendi profil ekrani (calisma saati, otomatik onay,
    // fotograf) yetkiye bagli degildir ve arayuz bu uctan kendini bulur.
    const tumEkibiGorur = hasPermission(scope, STAFF_PERMISSIONS.STAFF_VIEW);
    // Baskasinin yetki listesi ayri bir anahtar; yoksa alan yanittan cikar.
    const yetkileriGorur = hasPermission(scope, STAFF_PERMISSIONS.STAFF_PERMISSIONS_VIEW);

    // Owner kim? Owner'a ait staff kaydı varsa en üste alacağız.
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: { ownerId: true },
    });

    const staff = await prisma.staff.findMany({
      where: {
        businessId,
        isActive: true,
        // Genis yetki yoksa sorgu kendi kaydina daralir. staffId null ise
        // (kaydi olmayan admin) bos dize hicbir satirla eslesmez.
        ...(tumEkibiGorur ? {} : { id: scope.staffId ?? '' }),
      },
      include: {
        staffServices: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                durationMinutes: true,
                price: true,
                maxPrice: true,
                currency: true,
                isActive: true,
              },
            },
          },
        },
        workHours: { orderBy: { dayOfWeek: 'asc' } },
      },
      orderBy: { firstName: 'asc' },
    });

    const items = staff.map((member) => ({
      id: member.id,
      userId: member.userId,
      firstName: member.firstName,
      lastName: member.lastName,
      avatarUrl: member.avatarUrl,
      bio: member.bio,
      color: member.color,
      isActive: member.isActive,
      isAvailable: member.isAvailable,
      autoConfirmAppointments: member.autoConfirmAppointments,
      slotIntervalMinutes: member.slotIntervalMinutes,
      showEarnings: member.showEarnings,
      isOwner: !!business && member.userId === business.ownerId,
      // Yetki ekrani icin. Isletme sahibinin yetkisi kisitlanamadigi icin
      // onun listesi anlamsizdir; arayuz isOwner'a bakip ekrani hic acmaz.
      //
      // Gecersiz anahtarlar (katalogdan cikarilmis eski kayitlar) elenir; aksi
      // halde arayuz tanimadigi bir anahtari cizmeye calisir.
      //
      // staff.permissions.view yoksa alan hic gonderilmez. Kendi listesi
      // istisnadir: kisi neye yetkili oldugunu her zaman gorur, arayuz ekranlari
      // buna gore gizler.
      permissions:
        yetkileriGorur || member.id === scope.staffId
          ? (member.permissions ?? []).filter(isValidPermission)
          : undefined,
      workHours: member.workHours,
      services: member.staffServices.map((ss) => ({
        ...ss.service!,
        price: decimalToNumber(ss.service!.price),
        maxPrice: ss.service!.maxPrice == null ? null : decimalToNumber(ss.service!.maxPrice),
      })),
    }));

    // Owner'ı en üste taşı, geri kalan alfabetik (zaten sıralı geliyor)
    return items.sort((a, b) => {
      if (a.isOwner && !b.isOwner) return -1;
      if (!a.isOwner && b.isOwner) return 1;
      return 0;
    });
  }

  private async validateServiceIds(businessId: string, serviceIds: string[]) {
    const services = await prisma.service.findMany({
      where: { businessId, id: { in: serviceIds }, isActive: true },
    });
    if (services.length !== serviceIds.length) {
      throw new AppError(
        'Geçersiz veya pasif hizmet ID\'leri var',
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }
  }

  /** Bolum bu isletmeye mi ait? Baska isletmenin bolumu personele yazilamamali. */
  private async validateSectionId(businessId: string, sectionId?: string | null) {
    if (!sectionId) return;
    const section = await prisma.section.findFirst({
      where: { id: sectionId, businessId },
      select: { id: true },
    });
    if (!section) throw new AppError('Bölüm bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
  }

  async create(businessId: string, userId: string, role: string, data: CreateStaffInput) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.STAFF_MANAGE);

    // Yetki dagitmak ayri bir anahtar. Ayrica yeni kayit gecici sifresiyle
    // birlikte donuyor; govdeye yetki yazabilen kisi kendinde olmayan bir
    // yetkiyle hesap acip o hesaba girebilirdi. assertCanGrant bunu keser:
    // hedef henuz yaratilmadigi icin id yerine bos dize gecilir (kimsenin
    // staffId'si bos dize olamaz, "kendi kaydi" dali tetiklenmez).
    if (data.permissions !== undefined) {
      assertPermission(scope, STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE);
      assertCanGrant(scope, '', [], data.permissions.filter(isValidPermission));
    }

    await this.validateServiceIds(businessId, data.serviceIds);
    await this.validateSectionId(businessId, data.sectionId);

    const color = data.color ?? await pickStaffColor(businessId);
    const email = data.email?.trim().toLowerCase() || undefined;
    const normalizedPhone = data.phone ? (normalizePhone(data.phone) ?? undefined) : undefined;

    // Email verilmişse hesap oluştur — varsa hata
    let tempPassword: string | undefined;
    let createdUserId: string | undefined;

    if (email) {
      const existing = await prisma.user.findFirst({
        where: { OR: [{ email }, ...(normalizedPhone ? [{ phone: normalizedPhone }] : [])] },
      });
      if (existing) {
        // Yalnızca e-posta/telefonu bilmek bir hesabı başka işletmeye personel
        // olarak bağlamak için yeterli kanıt değildir. Güvenli davet/kabul akışı
        // gelene kadar mevcut hesapları otomatik bağlama.
        throw new AppError(
          'Bu e-posta veya telefon başka bir hesaba ait. Mevcut kullanıcılar güvenli davet akışıyla eklenmelidir.',
          409,
          ErrorCodes.CONFLICT,
        );
      } else {
        tempPassword = generateTempPassword();
        const passwordHash = await hashPassword(tempPassword);
        const newUser = await prisma.user.create({
          data: {
            email,
            phone: normalizedPhone,
            passwordHash,
            firstName: data.firstName,
            lastName: data.lastName,
            role: 'STAFF',
            isVerified: true,
            isActive: true,
            mustChangePassword: true,
          },
        });
        createdUserId = newUser.id;
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const member = await tx.staff.create({
        data: {
          businessId,
          userId: createdUserId,
          firstName: data.firstName,
          lastName: data.lastName,
          bio: data.bio,
          avatarUrl: data.avatarUrl,
          color,
          ...(data.sectionId !== undefined && { sectionId: data.sectionId }),
          // VARSAYILAN SET SART. Prisma alani `@default([])`; istemci
          // gondermezse personel BOS yetkiyle acilir ve yeni modelde bos dizi
          // "hicbir sey yapamaz" demektir — ise baslayan kuafor kendi
          // takvimini bile goremezdi. Backfill migration'i yalnizca GECMISI
          // dolduruyor (`WHERE permissions = ARRAY[]::TEXT[]`), bundan sonra
          // eklenen kayitlari degil.
          permissions:
            data.permissions !== undefined
              ? data.permissions.filter(isValidPermission)
              : [...DEFAULT_STAFF_PERMISSIONS],
        },
      });

      await tx.staffService.createMany({
        data: data.serviceIds.map((serviceId) => ({
          staffId: member.id,
          serviceId,
        })),
      });

      return this.getStaffWithServices(tx, member.id);
    });

    return { ...result, tempPassword, email };
  }

  private async getStaffWithServices(
    client: Prisma.TransactionClient,
    staffId: string,
  ) {
    const member = await client.staff.findUniqueOrThrow({
      where: { id: staffId },
      include: {
        staffServices: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                durationMinutes: true,
                price: true,
                maxPrice: true,
                currency: true,
              },
            },
          },
        },
      },
    });

    return {
      id: member.id,
      firstName: member.firstName,
      lastName: member.lastName,
      avatarUrl: member.avatarUrl,
      bio: member.bio,
      color: member.color,
      isActive: member.isActive,
      slotIntervalMinutes: member.slotIntervalMinutes,
      services: member.staffServices.map((ss) => ({
        ...ss.service,
        price: decimalToNumber(ss.service.price),
        maxPrice: ss.service.maxPrice == null ? null : decimalToNumber(ss.service.maxPrice),
      })),
    };
  }

  async update(
    businessId: string,
    staffId: string,
    userId: string,
    role: string,
    data: UpdateStaffInput,
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);

    // YALNIZCA YETKI DEGISIYORSA staff.manage ARANMAZ (STAFF_PERMISSIONS_MANAGE bakılır).
    // Personel kendi randevu aralığını (slotIntervalMinutes) değiştiriyorsa da staff.manage aranmaz.
    // Diğer alanlar (ad, soyad, bölüm, aktiflik vb.) her zaman STAFF_MANAGE ister.
    const isSelf = staffId === scope.staffId;
    if (data.slotIntervalMinutes !== undefined && !isSelf && role !== 'ADMIN') {
      throw new AppError('Randevu başlangıç aralığını yalnızca personelin kendisi değiştirebilir', 403, ErrorCodes.FORBIDDEN);
    }
    // Kazanc gosterimi kisisel bir tercih: sahip dahil kimse baskasininkini
    // acip kapatamaz.
    if (data.showEarnings !== undefined && !isSelf && role !== 'ADMIN') {
      throw new AppError('Kazanç gösterimini yalnızca personelin kendisi değiştirebilir', 403, ErrorCodes.FORBIDDEN);
    }
    const yalnizcaYetki =
      data.permissions !== undefined &&
      Object.entries(data).every(([anahtar, deger]) => anahtar === 'permissions' || deger === undefined);
    // Kisinin yalnizca KENDI tercihlerini degistirdigi istek staff.manage
    // istemez (randevu araligi, kazanc gosterimi).
    const KENDI_AYARLARI = new Set(['slotIntervalMinutes', 'showEarnings']);
    const kendiAyarlari =
      isSelf &&
      Object.entries(data).some(([anahtar, deger]) => KENDI_AYARLARI.has(anahtar) && deger !== undefined) &&
      Object.entries(data).every(
        ([anahtar, deger]) => KENDI_AYARLARI.has(anahtar) || deger === undefined,
      );

    if (!yalnizcaYetki && !kendiAyarlari) {
      assertPermission(scope, STAFF_PERMISSIONS.STAFF_MANAGE);
    }

    const existing = await prisma.staff.findFirst({
      where: { id: staffId, businessId },
    });
    if (!existing) {
      throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    if (data.serviceIds) {
      await this.validateServiceIds(businessId, data.serviceIds);
    }
    await this.validateSectionId(businessId, data.sectionId);

    // YETKI YUKSELME DELIGI. Yetki dagitabilen bir personel, kendisinde
    // OLMAYAN bir yetkiyi baskasina veremez ve kendi yetkisini duzenleyemez;
    // aksi halde bu yetkiyi bir kez alan kisi kendini sahip seviyesine
    // cikarabilirdi. Isletme sahibi bu kisitlarin disindadir.
    //
    // staff.manage yetki dagitmaya yetmez: yetki ekrani ayri anahtarla acilir.
    if (data.permissions !== undefined) {
      assertPermission(scope, STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE);
      assertCanGrant(
        scope,
        staffId,
        existing.permissions ?? [],
        data.permissions.filter(isValidPermission),
      );
    }

    return prisma.$transaction(async (tx) => {
      await tx.staff.update({
        where: { id: staffId },
        data: {
          ...(data.firstName !== undefined && { firstName: data.firstName }),
          ...(data.lastName !== undefined && { lastName: data.lastName }),
          ...(data.bio !== undefined && { bio: data.bio }),
          ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
          ...(data.color !== undefined && { color: data.color }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
          ...(data.isAvailable !== undefined && { isAvailable: data.isAvailable }),
          ...(data.sectionId !== undefined && { sectionId: data.sectionId }),
          ...(data.slotIntervalMinutes !== undefined && { slotIntervalMinutes: data.slotIntervalMinutes }),
          ...(data.showEarnings !== undefined && { showEarnings: data.showEarnings }),
          // Gecersiz anahtarlar sessizce atilir; katalog disi bir dize
          // veritabaninda birikmemeli.
          ...(data.permissions !== undefined && {
            permissions: data.permissions.filter(isValidPermission),
          }),
        },
      });

      if (data.serviceIds) {
        await tx.staffService.deleteMany({ where: { staffId } });
        await tx.staffService.createMany({
          data: data.serviceIds.map((serviceId) => ({ staffId, serviceId })),
        });
      }

      return this.getStaffWithServices(tx, staffId);
    });
  }

  async softDelete(businessId: string, staffId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.STAFF_MANAGE);

    const existing = await prisma.staff.findFirst({
      where: { id: staffId, businessId },
    });
    if (!existing) {
      throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    // Owner kendi staff kaydını silemez — pasifleştirilirse işletme
    // sahibi takvimden de kalkar, bu çok büyük bir hata olurdu.
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: { ownerId: true },
    });
    if (business && existing.userId === business.ownerId) {
      throw new AppError(
        'İşletme sahibinin personel kaydı silinemez',
        400,
        ErrorCodes.BAD_REQUEST,
      );
    }

    const futureAppointments = await prisma.appointment.findMany({
      where: {
        staffId,
        startTime: { gt: new Date() },
        status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
      },
      select: {
        id: true,
        startTime: true,
        endTime: true,
        status: true,
        service: { select: { name: true } },
      },
      orderBy: { startTime: 'asc' },
    });

    if (futureAppointments.length > 0) {
      throw new AppError(
        'Bu personele bağlı gelecek randevular var. Önce randevuları iptal edin veya başka personele aktarın.',
        400,
        ErrorCodes.BAD_REQUEST,
        { appointments: futureAppointments },
      );
    }

    const member = await prisma.staff.update({
      where: { id: staffId },
      data: { isActive: false },
    });

    return member;
  }

  async getStaffHours(businessId: string, staffId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    // Kendi saatini herkes gorur. Baskasininki ekip listesiyle ayni kapida:
    // staff.view olan zaten personel listesinde workHours'u goruyor.
    if (staffId !== scope.staffId) {
      assertPermission(scope, STAFF_PERMISSIONS.STAFF_VIEW);
    }
    // staffId bu işletmeye bağlı olmalı — aksi halde owner, rakip işletmenin
    // (public listeden bilinen) staffId'siyle başka tenant'ın çalışma saatlerini okuyabilirdi.
    const staffMember = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
    if (!staffMember) {
      throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    return prisma.staffWorkHour.findMany({
      where: { staffId },
      orderBy: { dayOfWeek: 'asc' },
    });
  }

  async updateStaffHours(
    businessId: string,
    staffId: string,
    userId: string,
    role: string,
    hours: StaffHourInput[],
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    // Kişisel çalışma saatlerini yalnızca ilgili kişi değiştirebilir.
    if (staffId !== scope.staffId && role !== 'ADMIN') {
      throw new AppError('Çalışma saatlerini yalnızca personelin kendisi değiştirebilir', 403, ErrorCodes.FORBIDDEN);
    }

    const existing = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
    if (!existing) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Denetim: 7 gunluk tablo once/sonra tamami tutulur (kim degistirdi sorusu
    // ozellikle personelin kendi saatini kisaltmasinda onemli).
    const previousHours = await prisma.staffWorkHour.findMany({ where: { staffId } });

    await prisma.$transaction(
      hours.map((h) =>
        prisma.staffWorkHour.upsert({
          where: { staffId_dayOfWeek: { staffId, dayOfWeek: h.dayOfWeek } },
          update: { openTime: h.openTime, closeTime: h.closeTime, isClosed: h.isClosed },
          create: { staffId, dayOfWeek: h.dayOfWeek, openTime: h.openTime, closeTime: h.closeTime, isClosed: h.isClosed },
        }),
      ),
    );

    const nextHours = await prisma.staffWorkHour.findMany({
      where: { staffId },
      orderBy: { dayOfWeek: 'asc' },
    });

    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'staff_hours.update',
      entityType: 'staff_hours',
      entityId: staffId,
      entityLabel: `${existing.firstName} ${existing.lastName}`.trim(),
      before: hoursSnapshot(previousHours),
      after: hoursSnapshot(nextHours),
      diff: false,
    });

    return nextHours;
  }

  async resetStaffHours(businessId: string, staffId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    if (staffId !== scope.staffId && role !== 'ADMIN') {
      throw new AppError('Çalışma saatlerini yalnızca personelin kendisi değiştirebilir', 403, ErrorCodes.FORBIDDEN);
    }
    const existing = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
    if (!existing) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    const previousHours = await prisma.staffWorkHour.findMany({ where: { staffId } });
    await prisma.staffWorkHour.deleteMany({ where: { staffId } });
    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'staff_hours.update',
      entityType: 'staff_hours',
      entityId: staffId,
      entityLabel: `${existing.firstName} ${existing.lastName}`.trim(),
      before: hoursSnapshot(previousHours),
      after: hoursSnapshot([]),
      diff: false,
    });
    return [];
  }

  /**
   * Bir personelin verdigi hizmetler.
   *
   * KENDI KAYDI ISTISNA DEGIL: hangi hizmetin satildigi isletmenin karari,
   * kisisel bir ayar degil. Personel kendi listesini de ancak
   * staff.services.manage yetkisiyle degistirebilir.
   */
  async updateServices(
    businessId: string,
    staffId: string,
    userId: string,
    role: string,
    serviceIds: string[],
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.STAFF_SERVICES_MANAGE);

    const existing = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
    if (!existing) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await this.validateServiceIds(businessId, serviceIds);

    return prisma.$transaction(async (tx) => {
      await tx.staffService.deleteMany({ where: { staffId } });
      if (serviceIds.length > 0) {
        await tx.staffService.createMany({
          data: serviceIds.map((serviceId) => ({ staffId, serviceId })),
        });
      }
      return this.getStaffWithServices(tx, staffId);
    });
  }

  /**
   * Personel fotografi. Kendi fotografini herkes degistirir; baskasininki
   * personel yonetimidir. `avatarUrl = null` fotografi siler.
   */
  async updateAvatar(
    businessId: string,
    staffId: string,
    userId: string,
    role: string,
    avatarUrl: string | null,
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    if (staffId !== scope.staffId) {
      assertPermission(scope, STAFF_PERMISSIONS.STAFF_MANAGE);
    }

    const existing = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
    if (!existing) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const updated = await prisma.staff.update({
      where: { id: staffId },
      data: { avatarUrl },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
        updatedAt: true,
      },
    });

    return updated;
  }

  async toggleAvailability(businessId: string, staffId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    // "Musait degilim" kendi gununu kapatmaktir; baskasini kapatmak yonetimdir.
    if (staffId !== scope.staffId) {
      assertPermission(scope, STAFF_PERMISSIONS.STAFF_MANAGE);
    }

    const current = await prisma.staff.findFirstOrThrow({ where: { id: staffId, businessId } });
    return prisma.staff.update({
      where: { id: staffId },
      data: { isAvailable: !current.isAvailable },
    });
  }

  /**
   * Personel bazlı otomatik randevu onayı ayarı.
   * Owner ve STAFF sadece KENDİ ayarını; admin herhangi bir personelinkini değiştirebilir.
   *
   * YETKI ARANMAZ: kendi randevusunu elle mi onaylayacagi kisinin kendi
   * calisma tarzidir, isletme yetkisi degil.
   */
  async setAutoConfirm(
    businessId: string,
    staffId: string,
    userId: string,
    role: string,
    enabled: boolean,
  ) {
    if (role !== 'ADMIN') {
      const me = await prisma.staff.findFirst({ where: { businessId, userId, isActive: true } });
      if (!me || me.id !== staffId) {
        throw new AppError('Sadece kendi ayarınızı değiştirebilirsiniz', 403, ErrorCodes.FORBIDDEN);
      }
    } else {
      await assertBusinessOwnerOrAdmin(businessId, userId, role);
    }

    const existing = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
    if (!existing) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);

    return prisma.staff.update({
      where: { id: staffId },
      data: { autoConfirmAppointments: enabled },
      select: { id: true, autoConfirmAppointments: true },
    });
  }
}

export const staffService = new StaffService();
