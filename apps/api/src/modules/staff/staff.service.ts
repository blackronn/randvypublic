import { prisma } from '@appointly/database';
import { AppointmentStatus, type Prisma } from '@prisma/client';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { isValidPermission } from '../../lib/staff-permissions.js';
import { hashPassword } from '../../utils/hash.js';
import { normalizePhone } from '../../utils/phone.js';
import { randomInt } from 'node:crypto';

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
    // STAFF can only see themselves
    if (role === 'STAFF') {
      const me = await prisma.staff.findFirst({
        where: { businessId, userId, isActive: true },
        include: {
          staffServices: {
            include: {
              service: {
                select: { id: true, name: true, durationMinutes: true, price: true, maxPrice: true, currency: true, isActive: true },
              },
            },
          },
          workHours: { orderBy: { dayOfWeek: 'asc' } },
        },
      });
      if (!me) return [];
      return [{
        id: me.id,
        userId: me.userId,
        firstName: me.firstName,
        lastName: me.lastName,
        avatarUrl: me.avatarUrl,
        bio: me.bio,
        color: me.color,
        isActive: me.isActive,
        isAvailable: me.isAvailable,
        autoConfirmAppointments: me.autoConfirmAppointments,
        workHours: me.workHours,
        services: me.staffServices.map((ss) => ({
          ...ss.service!,
          price: decimalToNumber(ss.service!.price),
          maxPrice: ss.service!.maxPrice == null ? null : decimalToNumber(ss.service!.maxPrice),
        })),
      }];
    }

    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    // Owner kim? Owner'a ait staff kaydı varsa en üste alacağız.
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: { ownerId: true },
    });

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
      isOwner: !!business && member.userId === business.ownerId,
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
    await assertBusinessOwnerOrAdmin(businessId, userId, role);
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
          ...(data.permissions !== undefined && {
            permissions: data.permissions.filter(isValidPermission),
          }),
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
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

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
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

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
    // STAFF can only get their own hours
    if (role === 'STAFF') {
      const me = await prisma.staff.findFirst({ where: { businessId, userId, isActive: true } });
      if (!me || me.id !== staffId) {
        throw new AppError('Yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
      }
    } else {
      await assertBusinessOwnerOrAdmin(businessId, userId, role);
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
    // STAFF can only update their own hours
    if (role === 'STAFF') {
      const me = await prisma.staff.findFirst({ where: { businessId, userId, isActive: true } });
      if (!me || me.id !== staffId) {
        throw new AppError('Yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
      }
    } else {
      await assertBusinessOwnerOrAdmin(businessId, userId, role);
    }

    const existing = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
    if (!existing) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await prisma.$transaction(
      hours.map((h) =>
        prisma.staffWorkHour.upsert({
          where: { staffId_dayOfWeek: { staffId, dayOfWeek: h.dayOfWeek } },
          update: { openTime: h.openTime, closeTime: h.closeTime, isClosed: h.isClosed },
          create: { staffId, dayOfWeek: h.dayOfWeek, openTime: h.openTime, closeTime: h.closeTime, isClosed: h.isClosed },
        }),
      ),
    );

    return prisma.staffWorkHour.findMany({
      where: { staffId },
      orderBy: { dayOfWeek: 'asc' },
    });
  }

  /**
   * Staff can update their own services; owner can update any staff's services.
   */
  async updateServices(
    businessId: string,
    staffId: string,
    userId: string,
    role: string,
    serviceIds: string[],
  ) {
    if (role === 'STAFF') {
      const me = await prisma.staff.findFirst({ where: { businessId, userId, isActive: true } });
      if (!me || me.id !== staffId) {
        throw new AppError('Sadece kendi hizmetlerinizi güncelleyebilirsiniz', 403, ErrorCodes.FORBIDDEN);
      }
    } else {
      await assertBusinessOwnerOrAdmin(businessId, userId, role);
    }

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
   * Staff can update own avatar; owner can update any staff's avatar.
   * Pass `avatarUrl = null` to remove.
   */
  async updateAvatar(
    businessId: string,
    staffId: string,
    userId: string,
    role: string,
    avatarUrl: string | null,
  ) {
    if (role === 'STAFF') {
      const me = await prisma.staff.findFirst({ where: { businessId, userId, isActive: true } });
      if (!me || me.id !== staffId) {
        throw new AppError('Sadece kendi fotoğrafınızı güncelleyebilirsiniz', 403, ErrorCodes.FORBIDDEN);
      }
    } else {
      await assertBusinessOwnerOrAdmin(businessId, userId, role);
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
    // STAFF can toggle own; owner can toggle any
    if (role === 'STAFF') {
      const me = await prisma.staff.findFirst({ where: { businessId, userId, isActive: true } });
      if (!me || me.id !== staffId) {
        throw new AppError('Yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
      }
    } else {
      await assertBusinessOwnerOrAdmin(businessId, userId, role);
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
