import { prisma } from '@appointly/database';
import {
  AppointmentStatus,
  Prisma,
  type Appointment,
} from '@prisma/client';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import {
  assertAssignedStaffOrAdmin,
  assertCanViewAppointment,
  getAppointmentOrThrow,
} from '../../lib/appointment-access.js';
import { assertBusinessMember, isBusinessCustomer } from '../../lib/business-access.js';
import { deliverAppointmentConfirmation } from '../../utils/appointment-confirmation.js';
import {
  dispatchInAppNotification,
  notifyAppointmentCancelled,
} from '../../utils/notify.helpers.js';
import {
  appointmentRequestedSMS,
  sendSMS,
} from '../../utils/sms.service.js';
import {
  formatIstanbulDateTimeTR,
  formatIstanbulDateTR,
  formatIstanbulTimeTR,
  getIstanbulDateRange,
  getLocalDayOfWeek,
  getLocalDateString,
  getLocalMinutesFromDate,
  parseDateOnlyUtc,
  parseTimeToMinutes,
} from '../../utils/time.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { normalizePhone, phoneVariants, upsertManualCustomerForUser } from '../../utils/phone.js';
import { sendGuestAppointmentVerificationWhatsApp } from '../../utils/whatsapp.service.js';
import { syncAppointmentToGoogleCalendar } from '../calendar/google-calendar.service.js';
import { assertNotNoShowBanned } from './no-show-policy.js';

const ACTIVE_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFIRMED,
];

const CANCELLATION_MIN_HOURS = 2;
export const GUEST_OTP_WHATSAPP_DELAY_MS = 5_000;
const GUEST_PHONE_VERIFICATION_TTL_DAYS = 30;
const GUEST_TOKEN_AUDIENCE = 'randvy-guest-booking';
const GUEST_TOKEN_ISSUER = 'randvy-api';
const MAX_GUEST_OTP_ATTEMPTS = 5;

function positiveIntegerEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 100 ? parsed : fallback;
}

const MAX_ACTIVE_CUSTOMER_APPOINTMENTS = positiveIntegerEnv('MAX_ACTIVE_CUSTOMER_APPOINTMENTS', 8);
const MAX_ACTIVE_GUEST_APPOINTMENTS = positiveIntegerEnv('MAX_ACTIVE_GUEST_APPOINTMENTS', 5);

function syncGoogleCalendarAsync(appointmentId: string): void {
  setImmediate(() => {
    void syncAppointmentToGoogleCalendar(appointmentId).catch(() => {
      // Google takvim entegrasyonu randevu akışını bloke etmesin.
    });
  });
}

const appointmentInclude = {
  service: {
    select: { id: true, name: true, durationMinutes: true, price: true, maxPrice: true, currency: true },
  },
  staff: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
  business: {
    select: {
      id: true,
      name: true,
      slug: true,
      avatarUrl: true,
      coverUrl: true,
      phone: true,
      images: {
        orderBy: { sortOrder: 'asc' },
        take: 1,
        select: { url: true },
      },
      address: {
        select: {
          street: true,
          district: true,
          city: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  },
  customer: {
    select: { id: true, firstName: true, lastName: true, email: true, phone: true, avatarUrl: true },
  },
  manualCustomer: {
    select: { id: true, firstName: true, lastName: true, email: true, phone: true },
  },
  review: true,
} as const;

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

type AppointmentBusinessImageSource = {
  avatarUrl?: string | null;
  coverUrl?: string | null;
  images?: Array<{ url?: string | null }> | null;
};

export function resolveBusinessAppointmentImage(business: AppointmentBusinessImageSource): string | null {
  return business.avatarUrl ?? business.coverUrl ?? business.images?.find((image) => !!image.url)?.url ?? null;
}

function formatAppointment(appointment: Appointment & Record<string, unknown>) {
  const service = appointment.service as {
    id: string;
    name: string;
    durationMinutes: number;
    price: { toNumber(): number };
    maxPrice: { toNumber(): number } | null;
    currency: string;
  };
  const business = appointment.business as (AppointmentBusinessImageSource & Record<string, unknown>) | undefined;
  const businessImageUrl = business ? resolveBusinessAppointmentImage(business) : null;

  return {
    id: appointment.id,
    customerId: appointment.customerId,
    businessId: appointment.businessId,
    staffId: appointment.staffId,
    serviceId: appointment.serviceId,
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    status: appointment.status,
    notes: appointment.notes,
    walkInName: appointment.walkInName,
    isManual: appointment.isManual,
    cancellationReason: appointment.cancellationReason,
    totalPrice: decimalToNumber(appointment.totalPrice as { toNumber(): number }),
    currency: appointment.currency,
    createdAt: appointment.createdAt,
    updatedAt: appointment.updatedAt,
    service: service
      ? {
          ...service,
          price: decimalToNumber(service.price),
          maxPrice: service.maxPrice == null ? null : decimalToNumber(service.maxPrice),
        }
      : undefined,
    staff: appointment.staff,
    business: business
      ? {
        ...business,
        avatarUrl: businessImageUrl,
        coverUrl: businessImageUrl,
      }
      : undefined,
    customer: appointment.customer,
    review: appointment.review,
  };
}

export interface CreateAppointmentInput {
  businessId: string;
  staffId: string;
  serviceId: string;
  startTime: string;
  notes?: string;
}

export interface CreateAppointmentOptions {
  source?: 'web' | 'mobile';
}

export interface CreateManualAppointmentInput {
  staffId: string;
  serviceId: string;
  startTime: string;
  customerId?: string;
  manualCustomerId?: string;
  walkInName?: string;
  notes?: string;
  /** İşletme/staff bilerek çakışan saate randevu ekleyebilir (manuel override). */
  allowOverlap?: boolean;
  /** Manuel süre (dk) — verilirse hizmetin varsayılan süresi yerine bu kullanılır. */
  durationMinutes?: number;
  /** Çoklu hizmet (basit mod): fiyatlar toplanır, isimler nota eklenir. serviceId birincil kalır. */
  serviceIds?: string[];
}

export interface CreateGuestAppointmentInput {
  businessId: string;
  staffId: string;
  serviceId: string;
  startTime: string;
  firstName: string;
  lastName?: string;
  phone: string;
  email?: string;
  notes?: string;
  verificationToken?: string;
}

export interface ConfirmGuestAppointmentInput {
  verificationId: string;
  token: string;
}

function generateGuestOtp(): string {
  return String(randomInt(100000, 999999));
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function guestPhoneVerificationExpiry(now = new Date()): Date {
  return new Date(now.getTime() + GUEST_PHONE_VERIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000);
}

function getGuestTokenSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is required');
  return secret;
}

function issueGuestVerificationToken(phone: string): string {
  return jwt.sign(
    { purpose: 'guest-phone-verification', phone },
    getGuestTokenSecret(),
    {
      algorithm: 'HS256',
      audience: GUEST_TOKEN_AUDIENCE,
      issuer: GUEST_TOKEN_ISSUER,
      expiresIn: `${GUEST_PHONE_VERIFICATION_TTL_DAYS}d`,
    },
  );
}

function hasValidGuestVerificationToken(token: string | undefined, phone: string): boolean {
  if (!token) return false;
  try {
    const payload = jwt.verify(token, getGuestTokenSecret(), {
      algorithms: ['HS256'],
      audience: GUEST_TOKEN_AUDIENCE,
      issuer: GUEST_TOKEN_ISSUER,
    }) as { purpose?: string; phone?: string };
    return payload.purpose === 'guest-phone-verification' && payload.phone === phone;
  } catch {
    return false;
  }
}

function safeTokenEquals(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function hashGuestOtp(token: string): string {
  return createHmac('sha256', getGuestTokenSecret()).update(token).digest('hex');
}

async function findValidGuestPhoneVerification(phone: string): Promise<{ expiresAt: Date } | null> {
  return prisma.guestPhoneVerification.findFirst({
    where: { phone, expiresAt: { gt: new Date() } },
    select: { expiresAt: true },
  });
}

export function shouldAutoConfirmAppointment(input: {
  assignedStaffAutoConfirm?: boolean | null;
}): boolean {
  return input.assignedStaffAutoConfirm === true;
}

export class AppointmentsService {
  private async assertRegisteredCustomerQuota(
    customerId: string,
    db: Prisma.TransactionClient | typeof prisma = prisma,
  ) {
    const activeCount = await db.appointment.count({
      where: {
        customerId,
        startTime: { gt: new Date() },
        status: { in: ACTIVE_STATUSES },
      },
    });
    if (activeCount >= MAX_ACTIVE_CUSTOMER_APPOINTMENTS) {
      throw new AppError(
        'Aynı anda çok fazla aktif randevunuz var. Yeni randevu almadan önce mevcut randevularınızı yönetin.',
        429,
        ErrorCodes.TOO_MANY_REQUESTS,
      );
    }
  }

  private async assertGuestQuota(
    phone: string,
    db: Prisma.TransactionClient | typeof prisma = prisma,
  ) {
    const activeCount = await db.appointment.count({
      where: {
        startTime: { gt: new Date() },
        status: { in: ACTIVE_STATUSES },
        manualCustomer: { phone: { in: phoneVariants(phone) } },
      },
    });
    if (activeCount >= MAX_ACTIVE_GUEST_APPOINTMENTS) {
      throw new AppError(
        'Bu telefon numarasıyla çok fazla aktif randevu bulunuyor.',
        429,
        ErrorCodes.TOO_MANY_REQUESTS,
      );
    }
  }

  private async validateTimeOff(businessId: string, staffId: string, startTime: Date) {
    const appointmentDate = parseDateOnlyUtc(getLocalDateString(startTime));
    const blockingTimeOff = await prisma.timeOff.findFirst({
      where: {
        businessId,
        OR: [{ staffId: null }, { staffId }],
        startDate: { lte: appointmentDate },
        endDate: { gte: appointmentDate },
      },
      select: { id: true, staffId: true },
    });

    if (blockingTimeOff) {
      throw new AppError(
        blockingTimeOff.staffId
          ? 'Seçilen personel bu tarihte izinli'
          : 'İşletme bu tarihte tatil veya izin nedeniyle kapalı',
        409,
        ErrorCodes.CONFLICT,
      );
    }
  }

  private validateWorkingHours(
    startTime: Date,
    endTime: Date,
    hours: { openTime: string; closeTime: string; isClosed: boolean } | null,
  ) {
    if (!hours || hours.isClosed) {
      throw new AppError('İşletme bu gün kapalı', 400, ErrorCodes.BAD_REQUEST);
    }

    const openMin = parseTimeToMinutes(hours.openTime);
    const closeMin = parseTimeToMinutes(hours.closeTime);
    const startMin = getLocalMinutesFromDate(startTime);
    const endMin = getLocalMinutesFromDate(endTime);

    if (startMin < openMin || endMin > closeMin) {
      throw new AppError('Randevu saati çalışma saatleri dışında', 400, ErrorCodes.BAD_REQUEST);
    }
  }

  async create(customerId: string, data: CreateAppointmentInput, options: CreateAppointmentOptions = {}) {
    const startTime = new Date(data.startTime);
    if (Number.isNaN(startTime.getTime())) {
      throw new AppError('Geçersiz başlangıç zamanı', 422, ErrorCodes.VALIDATION_ERROR);
    }

    if (startTime <= new Date()) {
      throw new AppError('Randevu geçmiş bir zamana alınamaz', 400, ErrorCodes.BAD_REQUEST);
    }

    await assertNotNoShowBanned({ businessId: data.businessId, customerId });

    const [business, service, staff, staffService] = await Promise.all([
      prisma.business.findFirst({
        where: { id: data.businessId, isActive: true },
        include: { owner: { select: { id: true } } },
      }) as Promise<({ autoConfirmAppointments?: boolean; owner: { id: string }; name: string; id: string } | null)>,
      prisma.service.findFirst({
        where: { id: data.serviceId, businessId: data.businessId, isActive: true },
      }),
      prisma.staff.findFirst({
        where: { id: data.staffId, businessId: data.businessId, isActive: true },
      }),
      prisma.staffService.findUnique({
        where: {
          staffId_serviceId: { staffId: data.staffId, serviceId: data.serviceId },
        },
      }),
    ]);

    if (!business) {
      throw new AppError('İşletme bulunamadı veya aktif değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (!service) {
      throw new AppError('Hizmet bulunamadı veya bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (!staff) {
      throw new AppError('Personel bulunamadı veya bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (!staffService) {
      throw new AppError('Bu personel seçilen hizmeti vermiyor', 400, ErrorCodes.BAD_REQUEST);
    }

    const endTime = new Date(startTime.getTime() + service.durationMinutes * 60 * 1000);

    const dayHours = await prisma.businessHour.findUnique({
      where: {
        businessId_dayOfWeek: {
          businessId: data.businessId,
          dayOfWeek: getLocalDayOfWeek(startTime),
        },
      },
    });

    this.validateWorkingHours(startTime, endTime, dayHours);
    await this.validateTimeOff(data.businessId, data.staffId, startTime);

    const appointment = await prisma.$transaction(
      async (tx) => {
        // Kota kontrolu ve create ayni Serializable transaction'da: paralel
        // isteklerle once sayip sonra limiti asma yarisi engellenir.
        await this.assertRegisteredCustomerQuota(customerId, tx);

        const staffConflicts = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM appointments
          WHERE staff_id = ${data.staffId}::uuid
          AND status IN ('PENDING', 'CONFIRMED')
          AND NOT (end_time <= ${startTime} OR start_time >= ${endTime})
          FOR UPDATE
        `;

        if (staffConflicts.length > 0) {
          throw new AppError(
            'Seçilen personel bu saat diliminde müsait değil',
            409,
            ErrorCodes.CONFLICT,
          );
        }

        const customerConflicts = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM appointments
          WHERE customer_id = ${customerId}::uuid
          AND status IN ('PENDING', 'CONFIRMED')
          AND NOT (end_time <= ${startTime} OR start_time >= ${endTime})
          FOR UPDATE
        `;

        if (customerConflicts.length > 0) {
          throw new AppError(
            'Bu saat diliminde başka bir randevunuz var',
            409,
            ErrorCodes.CONFLICT,
          );
        }

        // Otomatik onay atanan personelin kendi tercihidir. İşletme sahibi de
        // oluşturulurken açılan kendi staff kaydı üzerinden aynı kurala tabidir.
        const autoConfirm = shouldAutoConfirmAppointment({
          assignedStaffAutoConfirm: staff.autoConfirmAppointments,
        });

        return tx.appointment.create({
          data: {
            customerId,
            businessId: data.businessId,
            staffId: data.staffId,
            serviceId: data.serviceId,
            startTime,
            endTime,
            notes: data.notes,
            totalPrice: service.price,
            currency: service.currency,
            status: autoConfirm ? AppointmentStatus.CONFIRMED : AppointmentStatus.PENDING,
          },
          include: appointmentInclude,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    const wasAutoConfirmed = appointment.status === AppointmentStatus.CONFIRMED;
    syncGoogleCalendarAsync(appointment.id);

    // Üyeyi işletmenin "Müşteriler" listesine ekle/bağla (misafir akışıyla aynı davranış).
    // Böylece panelde müşteri görünür + takvimden "Kayıtlı Müşteri" seçilebilir. Best-effort.
    await upsertManualCustomerForUser(data.businessId, {
      id: customerId,
      firstName: appointment.customer?.firstName ?? null,
      lastName: appointment.customer?.lastName ?? null,
      phone: appointment.customer?.phone ?? null,
      email: appointment.customer?.email ?? null,
    });

    // Randevu hangi personele alındıysa bildirim/onay sorumluluğu o personele düşer.
    // Owner sadece kendisi atanmış staff ise bildirim alır; başka personele gelen
    // randevular owner'ın bildirim/onay kuyruğuna düşmez.
    if (staff.userId) {
      dispatchInAppNotification({
        userId: staff.userId,
        type: 'SYSTEM',
        title: wasAutoConfirmed ? 'Yeni randevunuz var' : 'Yeni randevu isteği',
        body: `${appointment.customer?.firstName ?? ''} ${appointment.customer?.lastName ?? ''} — ${service.name} (${formatIstanbulDateTimeTR(startTime)})`,
        data: { appointmentId: appointment.id, businessId: business.id },
      });
    }

    // Müşteriye bildirim — onaylandı veya bekleniyor durumuna göre
    dispatchInAppNotification({
      userId: customerId,
      type: 'APPOINTMENT_CONFIRMED',
      title: wasAutoConfirmed ? 'Randevunuz onaylandı!' : 'Randevunuz alındı',
      body: wasAutoConfirmed
        ? `${business.name} işletmesindeki randevunuz otomatik olarak onaylandı.`
        : `${business.name} işletmesindeki randevu talebiniz oluşturuldu. Onay bekleniyor.`,
      data: { appointmentId: appointment.id },
    });

    if (wasAutoConfirmed) {
      // Onaylandı → Güvenli C (WhatsApp veya e-posta/SMS yedeği)
      setImmediate(() => {
        void deliverAppointmentConfirmation({
          businessId: business.id,
          businessName: business.name,
          businessPhone: appointment.business?.phone ?? null,
          customerId,
          customerEmail: appointment.customer?.email ?? null,
          customerPhone: appointment.customer?.phone ?? null,
          customerName: appointment.customer?.firstName ?? '',
          serviceName: service.name,
          staffName: `${staff.firstName} ${staff.lastName}`,
          startTime,
          endTime,
          appointmentId: appointment.id,
          suppressPaidCustomerChannels: options.source === 'mobile',
        });
      });
    } else {
      // Onay bekliyor → mevcut "talep alındı" SMS'i
      setImmediate(() => {
        void (async () => {
          const phone = appointment.customer?.phone;
          if (!phone) return;
          const dateStr = formatIstanbulDateTR(startTime, {});
          const timeStr = formatIstanbulTimeTR(startTime);
          await sendSMS(phone, appointmentRequestedSMS(business.name, dateStr, timeStr, service.name));
        })();
      });
    }

    return { appointment: formatAppointment(appointment as Appointment & Record<string, unknown>) };
  }

  /**
   * Misafir (üyeliği olmayan) kullanıcı için randevu oluşturma.
   * Hesap yok → ad/soyad/telefon ile randevu açılır.
   * Backend manualCustomer kaydı oluşturur ve appointment.walkInName set eder.
   */
  async requestGuestOtp(data: CreateGuestAppointmentInput) {
    if (!data.firstName?.trim()) {
      throw new AppError('Ad zorunlu', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const phone = normalizePhone(data.phone) ?? data.phone?.trim();
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      throw new AppError('Gecerli telefon zorunlu (en az 10 hane)', 422, ErrorCodes.VALIDATION_ERROR);
    }

    await assertNotNoShowBanned({ businessId: data.businessId, phone });

    const otp = generateGuestOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const payload = {
      ...data,
      verificationToken: undefined,
      phone,
      firstName: data.firstName.trim(),
      lastName: data.lastName?.trim() || undefined,
      email: data.email?.trim() || undefined,
      notes: data.notes?.trim() || undefined,
    } satisfies CreateGuestAppointmentInput;

    const existingVerification = await findValidGuestPhoneVerification(phone);

    if (
      existingVerification
      && hasValidGuestVerificationToken(data.verificationToken, phone)
    ) {
      const result = await this.createGuest(payload);
      return {
        ...result,
        otpRequired: false,
        phoneVerifiedUntil: existingVerification.expiresAt,
        verificationToken: data.verificationToken,
      };
    }

    await wait(GUEST_OTP_WHATSAPP_DELAY_MS);
    const sent = await sendGuestAppointmentVerificationWhatsApp(phone, otp);
    if (!sent) {
      throw new AppError('WhatsApp dogrulama kodu gonderilemedi', 502, ErrorCodes.SERVICE_UNAVAILABLE);
    }

    await prisma.guestAppointmentVerification.updateMany({
      where: { phone, usedAt: null },
      data: { usedAt: new Date() },
    });

    const verification = await prisma.guestAppointmentVerification.create({
      data: {
        phone,
        // OTP'yi duz metin saklama. DB sizintisinda aktif kod dogrudan kullanilamasin.
        token: hashGuestOtp(otp),
        payload: payload as unknown as Prisma.InputJsonValue,
        expiresAt,
      },
      select: { id: true, phone: true, expiresAt: true },
    });

    return { verification, otpRequired: true };
  }

  async confirmGuestOtp(data: ConfirmGuestAppointmentInput) {
    const verification = await prisma.guestAppointmentVerification.findUnique({
      where: { id: data.verificationId },
    });

    if (
      !verification
      || verification.usedAt
      || verification.expiresAt <= new Date()
      || verification.attemptCount >= MAX_GUEST_OTP_ATTEMPTS
    ) {
      throw new AppError('Gecersiz veya suresi dolmus dogrulama kodu', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const submittedHash = hashGuestOtp(data.token);
    const isValidToken = safeTokenEquals(verification.token, submittedHash)
      // Deploy oncesinde uretilmis, en fazla 10 dakika yasayan eski kayitlar.
      || safeTokenEquals(verification.token, data.token);
    if (!isValidToken) {
      const nextAttemptCount = verification.attemptCount + 1;
      await prisma.guestAppointmentVerification.updateMany({
        where: { id: verification.id, usedAt: null },
        data: {
          attemptCount: { increment: 1 },
          ...(nextAttemptCount >= MAX_GUEST_OTP_ATTEMPTS ? { usedAt: new Date() } : {}),
        },
      });
      throw new AppError('Gecersiz veya suresi dolmus dogrulama kodu', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const claimed = await prisma.guestAppointmentVerification.updateMany({
      where: {
        id: verification.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
        attemptCount: { lt: MAX_GUEST_OTP_ATTEMPTS },
      },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new AppError('Gecersiz veya suresi dolmus dogrulama kodu', 400, ErrorCodes.VALIDATION_ERROR);
    }

    await prisma.guestPhoneVerification.upsert({
      where: { phone: verification.phone },
      update: {
        verifiedAt: new Date(),
        expiresAt: guestPhoneVerificationExpiry(),
      },
      create: {
        phone: verification.phone,
        expiresAt: guestPhoneVerificationExpiry(),
      },
    });

    const result = await this.createGuest(verification.payload as unknown as CreateGuestAppointmentInput);
    return {
      ...result,
      verificationToken: issueGuestVerificationToken(verification.phone),
      phoneVerifiedUntil: guestPhoneVerificationExpiry(),
    };
  }

  async createGuestForVerifiedPhone(data: CreateGuestAppointmentInput) {
    const phone = normalizePhone(data.phone) ?? data.phone?.trim();
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      throw new AppError('Gecerli telefon zorunlu (en az 10 hane)', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const existingVerification = await findValidGuestPhoneVerification(phone);
    if (
      !existingVerification
      || !hasValidGuestVerificationToken(data.verificationToken, phone)
    ) {
      throw new AppError('Telefon dogrulamasi gerekli', 403, ErrorCodes.FORBIDDEN);
    }

    return this.createGuest({ ...data, phone, verificationToken: undefined });
  }

  async createGuest(data: CreateGuestAppointmentInput) {
    const startTime = new Date(data.startTime);
    if (Number.isNaN(startTime.getTime())) {
      throw new AppError('Geçersiz başlangıç zamanı', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if (startTime <= new Date()) {
      throw new AppError('Randevu geçmiş bir zamana alınamaz', 400, ErrorCodes.BAD_REQUEST);
    }
    if (!data.firstName?.trim()) {
      throw new AppError('Ad zorunlu', 422, ErrorCodes.VALIDATION_ERROR);
    }
    const phone = data.phone?.trim();
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      throw new AppError('Geçerli telefon zorunlu (en az 10 hane)', 422, ErrorCodes.VALIDATION_ERROR);
    }

    await assertNotNoShowBanned({ businessId: data.businessId, phone });

    const [business, service, staff, staffService] = await Promise.all([
      prisma.business.findFirst({
        where: { id: data.businessId, isActive: true },
        include: { owner: { select: { id: true } } },
      }) as Promise<({ autoConfirmAppointments?: boolean; owner: { id: string }; name: string; id: string } | null)>,
      prisma.service.findFirst({
        where: { id: data.serviceId, businessId: data.businessId, isActive: true },
      }),
      prisma.staff.findFirst({
        where: { id: data.staffId, businessId: data.businessId, isActive: true },
      }),
      prisma.staffService.findUnique({
        where: { staffId_serviceId: { staffId: data.staffId, serviceId: data.serviceId } },
      }),
    ]);

    if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (!service) throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (!staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (!staffService) throw new AppError('Bu personel seçilen hizmeti vermiyor', 400, ErrorCodes.BAD_REQUEST);

    const endTime = new Date(startTime.getTime() + service.durationMinutes * 60 * 1000);

    const dayHours = await prisma.businessHour.findUnique({
      where: {
        businessId_dayOfWeek: {
          businessId: data.businessId,
          dayOfWeek: getLocalDayOfWeek(startTime),
        },
      },
    });
    this.validateWorkingHours(startTime, endTime, dayHours);
    await this.validateTimeOff(data.businessId, data.staffId, startTime);

    const fullName = `${data.firstName.trim()} ${(data.lastName ?? '').trim()}`.trim();

    const appointment = await prisma.$transaction(
      async (tx) => {
        await this.assertGuestQuota(normalizePhone(phone) ?? phone, tx);

        // Çakışma kontrolü
        const conflicts = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM appointments
          WHERE staff_id = ${data.staffId}::uuid
          AND status IN ('PENDING', 'CONFIRMED')
          AND NOT (end_time <= ${startTime} OR start_time >= ${endTime})
          FOR UPDATE
        `;
        if (conflicts.length > 0) {
          throw new AppError(
            'Seçilen personel bu saat diliminde müsait değil',
            409,
            ErrorCodes.CONFLICT,
          );
        }

        // Telefon ile mevcut ManualCustomer var mı? Var olan phone format varyantlarını da ara.
        const phoneNormalized = normalizePhone(phone) ?? phone;
        const phoneVars = phoneVariants(phoneNormalized);

        let manualCustomer = await tx.manualCustomer.findFirst({
          where: {
            businessId: data.businessId,
            phone: { in: phoneVars },
            isActive: true,
          },
        });
        if (!manualCustomer) {
          manualCustomer = await tx.manualCustomer.create({
            data: {
              businessId: data.businessId,
              firstName: data.firstName.trim(),
              lastName: data.lastName?.trim() || null,
              phone: phoneNormalized, // standart +90XXXXXXXXXX formatında sakla
              email: data.email?.trim() || null,
              notes: 'Misafir kanalından (web) randevu',
              isActive: true,
            },
          });
          console.log('[createGuest] Yeni misafir müşteri oluşturuldu:', manualCustomer.id);
        } else {
          console.log('[createGuest] Mevcut müşteri kullanıldı:', manualCustomer.id);
        }

        // Otomatik onay atanan personelin kendi tercihidir. İşletme sahibi de
        // oluşturulurken açılan kendi staff kaydı üzerinden aynı kurala tabidir.
        const autoConfirm = shouldAutoConfirmAppointment({
          assignedStaffAutoConfirm: staff.autoConfirmAppointments,
        });

        return tx.appointment.create({
          data: {
            businessId: data.businessId,
            staffId: data.staffId,
            serviceId: data.serviceId,
            startTime,
            endTime,
            notes: data.notes,
            walkInName: fullName,
            manualCustomerId: manualCustomer.id,
            isManual: false, // online kanaldan ama misafir
            totalPrice: service.price,
            currency: service.currency,
            status: autoConfirm ? AppointmentStatus.CONFIRMED : AppointmentStatus.PENDING,
          },
          include: appointmentInclude,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    // Misafir/web randevuda da bildirim/onay sorumluluğu sadece atanan personele düşer.
    // Owner sadece kendisi atanmış staff ise bildirim alır.
    if (staff.userId) {
      dispatchInAppNotification({
        userId: staff.userId,
        type: 'SYSTEM',
        title: appointment.status === AppointmentStatus.CONFIRMED
          ? 'Yeni misafir randevunuz var'
          : 'Yeni misafir randevu isteği',
        body: `${fullName} — ${service.name} (${formatIstanbulDateTimeTR(startTime)})`,
        data: { appointmentId: appointment.id, businessId: business.id },
      });
    }

    const guestPhoneE164 = normalizePhone(phone) ?? phone;
    syncGoogleCalendarAsync(appointment.id);
    if (appointment.status === AppointmentStatus.CONFIRMED) {
      // Onaylandı → Güvenli C. Misafirde customerId/email yok → yedek SMS olur.
      setImmediate(() => {
        void deliverAppointmentConfirmation({
          businessId: business.id,
          businessName: business.name,
          businessPhone: appointment.business?.phone ?? null,
          customerId: null,
          customerEmail: data.email?.trim() || null,
          customerPhone: guestPhoneE164,
          customerName: data.firstName.trim(),
          serviceName: service.name,
          staffName: `${staff.firstName} ${staff.lastName}`,
          startTime,
          endTime,
          appointmentId: appointment.id,
        });
      });
    }

    return {
      appointment: formatAppointment(appointment as Appointment & Record<string, unknown>),
      // Misafir için takip bilgisi — sonradan görebilmesi için
      trackingInfo: {
        appointmentId: appointment.id,
        phone,
        startTime: appointment.startTime,
      },
    };
  }

  async createManual(
    businessId: string,
    userId: string,
    role: string,
    data: CreateManualAppointmentInput,
  ) {
    // Yetki: çağıran, bu işletmenin sahibi / bağlı personeli / admin olmalı.
    // (Aksi halde herhangi bir BUSINESS_OWNER başka işletmenin takvimine randevu enjekte edebilirdi.)
    await assertBusinessMember(businessId, userId, role);

    // Business owner can assign to any staff; staff can only assign to themselves
    let staffId = data.staffId;

    if (role === 'STAFF') {
      const staffProfile = await prisma.staff.findFirst({
        where: { businessId, userId, isActive: true },
      });
      if (!staffProfile) {
        throw new AppError('Personel profili bulunamadı', 403, ErrorCodes.FORBIDDEN);
      }
      // Staff can only create for themselves
      if (staffProfile.id !== data.staffId) {
        throw new AppError('Sadece kendiniz için randevu ekleyebilirsiniz', 403, ErrorCodes.FORBIDDEN);
      }
      staffId = staffProfile.id;
    }

    const startTime = new Date(data.startTime);
    if (Number.isNaN(startTime.getTime())) {
      throw new AppError('Geçersiz başlangıç zamanı', 422, ErrorCodes.VALIDATION_ERROR);
    }

    // customerId geldiyse, bu kullanıcı gerçekten bu işletmenin müşterisi olmalı.
    // Aksi halde owner, rastgele bir User UUID'sini "kayıtlı müşteri" olarak bağlayıp
    // kurbanın "randevularım" listesine sahte CONFIRMED randevu enjekte edebilir ve
    // takvim include'u üzerinden kurbanın e-posta/telefonunu okuyabilirdi.
    if (data.customerId && !(await isBusinessCustomer(data.customerId, businessId))) {
      throw new AppError('Seçilen müşteri bu işletmeye ait değil', 403, ErrorCodes.FORBIDDEN);
    }
    let manualCustomer: {
      id: string;
      firstName: string;
      lastName: string | null;
      phone: string | null;
      email: string | null;
      linkedUserId: string | null;
      linkedUser: {
        id: string;
        firstName: string;
        lastName: string;
        email: string;
        phone: string | null;
      } | null;
    } | null = null;

    if (data.manualCustomerId) {
      manualCustomer = await prisma.manualCustomer.findFirst({
        where: { id: data.manualCustomerId, businessId, isActive: true },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
          linkedUserId: true,
          linkedUser: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
            },
          },
        },
      });
      if (!manualCustomer) {
        throw new AppError('Seçilen müşteri bu işletmeye ait değil', 403, ErrorCodes.FORBIDDEN);
      }
      if (!manualCustomer.phone) {
        throw new AppError(
          'Manuel randevu için müşterinin telefon numarası zorunludur',
          422,
          ErrorCodes.VALIDATION_ERROR,
        );
      }
    }

    const appointmentCustomerId = data.customerId ?? manualCustomer?.linkedUserId ?? undefined;
    const appointmentCustomer =
      data.customerId
        ? await prisma.user.findUnique({
          where: { id: data.customerId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        })
        : manualCustomer?.linkedUser ?? null;

    const customerName = [
      appointmentCustomer?.firstName ?? manualCustomer?.firstName,
      appointmentCustomer?.lastName ?? manualCustomer?.lastName,
    ]
      .filter(Boolean)
      .join(' ')
      || data.walkInName
      || 'Müşteri';
    const customerEmail = appointmentCustomer?.email ?? manualCustomer?.email ?? null;
    const rawCustomerPhone = appointmentCustomer?.phone ?? manualCustomer?.phone ?? null;
    const customerPhone = rawCustomerPhone
      ? (normalizePhone(rawCustomerPhone) ?? rawCustomerPhone)
      : null;

    const [service, staff, staffService] = await Promise.all([
      prisma.service.findFirst({
        where: { id: data.serviceId, businessId, isActive: true },
      }),
      prisma.staff.findFirst({
        where: { id: staffId, businessId, isActive: true },
      }),
      prisma.staffService.findUnique({
        where: { staffId_serviceId: { staffId, serviceId: data.serviceId } },
      }),
    ]);

    if (!service) throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (!staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (!staffService) throw new AppError('Bu personel seçilen hizmeti vermiyor', 400, ErrorCodes.BAD_REQUEST);

    // Çoklu hizmet (basit mod): seçili tüm hizmetlerin fiyatını topla + isimleri nota ekle.
    let finalPrice: number | typeof service.price = service.price;
    let multiNote = '';
    if (data.serviceIds && data.serviceIds.length > 1) {
      const allServices = await prisma.service.findMany({
        where: { id: { in: data.serviceIds }, businessId, isActive: true },
      });
      if (allServices.length > 1) {
        finalPrice = allServices.reduce((sum, s) => sum + Number(s.price), 0);
        multiNote = 'Hizmetler: ' + allServices.map((s) => s.name).join(', ');
      }
    }
    const finalNotes = [data.notes, multiNote].filter(Boolean).join(' — ') || undefined;

    const endTime = new Date(startTime.getTime() + (data.durationMinutes ?? service.durationMinutes) * 60 * 1000);

    const appointment = await prisma.$transaction(
      async (tx) => {
        const conflicts = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM appointments
          WHERE staff_id = ${staffId}::uuid
          AND status IN ('PENDING', 'CONFIRMED')
          AND NOT (end_time <= ${startTime} OR start_time >= ${endTime})
          FOR UPDATE
        `;
        // Manuel randevuda işletme/staff bilerek üst üste randevu ekleyebilir (allowOverlap)
        if (conflicts.length > 0 && !data.allowOverlap) {
          throw new AppError('Bu saat diliminde çakışan bir randevu var', 409, ErrorCodes.CONFLICT);
        }

        return tx.appointment.create({
          data: {
            businessId,
            staffId,
            serviceId: data.serviceId,
            startTime,
            endTime,
            notes: finalNotes,
            walkInName: data.walkInName,
            isManual: true,
            totalPrice: finalPrice,
            currency: service.currency,
            status: AppointmentStatus.CONFIRMED,
            ...(appointmentCustomerId ? { customerId: appointmentCustomerId } : {}),
            ...(data.manualCustomerId ? { manualCustomerId: data.manualCustomerId } : {}),
          },
          include: appointmentInclude,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    // Atanan personele bildirim — owner başkasına atadıysa (kendine atayan staff'a gönderme)
    if (staff.userId && staff.userId !== userId) {
      dispatchInAppNotification({
        userId: staff.userId,
        type: 'SYSTEM',
        title: 'Size yeni randevu atandı',
        body: `${customerName} — ${service.name} (${formatIstanbulDateTimeTR(startTime)})`,
        data: { appointmentId: appointment.id, businessId },
      });
    }

    if (appointment.customerId) {
      dispatchInAppNotification({
        userId: appointment.customerId,
        type: 'APPOINTMENT_CONFIRMED',
        title: 'Randevunuz onaylandı',
        body: `${appointment.business.name} işletmesindeki randevunuz onaylandı.`,
        data: { appointmentId: appointment.id },
      });
    }

    if (appointment.customerId || customerPhone) {
      setImmediate(() => {
        void deliverAppointmentConfirmation({
          businessId: appointment.businessId,
          businessName: appointment.business.name,
          businessPhone: appointment.business.phone,
          customerId: appointment.customerId,
          customerEmail,
          customerPhone,
          customerName,
          serviceName: appointment.service.name,
          staffName: `${appointment.staff.firstName} ${appointment.staff.lastName}`,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          appointmentId: appointment.id,
          // İşletme takvimden manuel eklediyse, ayar açıksa müşterinin
          // telefonuna WhatsApp gönder; bağlı hesap push alıyor olsa da atlama.
          sendWhatsAppAlongsidePush: true,
        });
      });
    }

    syncGoogleCalendarAsync(appointment.id);

    return { appointment: formatAppointment(appointment as Appointment & Record<string, unknown>) };
  }

  async listMine(
    userId: string,
    role: string,
    query: {
      status?: AppointmentStatus;
      filter?: 'upcoming' | 'past' | 'all';
      page?: number;
      limit?: number;
    },
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    let where: Prisma.AppointmentWhereInput = {};

    // /api/appointments/my → her zaman KULLANICININ KENDİ müşteri randevularını döner.
    // İşletme randevuları için /api/businesses/:id/appointments endpoint'i kullanılmalı.
    if (role === 'ADMIN') {
      where = {}; // Admin tüm randevuları görebilir
    } else {
      // CUSTOMER, BUSINESS_OWNER, STAFF → hepsi kendi kişisel müşteri randevularını görür
      where = { customerId: userId };
    }

    if (query.status) {
      where.status = query.status;
    }

    // Tarih filtresi: upcoming = aktif/gelecek; past = bitmiş/iptal/no-show
    const now = new Date();
    if (query.filter === 'upcoming') {
      where.AND = [
        { startTime: { gte: now } },
        {
          status: {
            in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED],
          },
        },
      ];
    } else if (query.filter === 'past') {
      where.OR = [
        { startTime: { lt: now } },
        {
          status: {
            in: [
              AppointmentStatus.COMPLETED,
              AppointmentStatus.CANCELLED_BY_CUSTOMER,
              AppointmentStatus.CANCELLED_BY_BUSINESS,
              AppointmentStatus.NO_SHOW,
            ],
          },
        },
      ];
    }

    // Sıralama: upcoming → en yakın önce; past/all → en yeni önce
    const orderBy: Prisma.AppointmentOrderByWithRelationInput =
      query.filter === 'upcoming' ? { startTime: 'asc' } : { startTime: 'desc' };

    const [items, total] = await Promise.all([
      prisma.appointment.findMany({
        where,
        include: appointmentInclude,
        orderBy,
        skip,
        take: limit,
      }),
      prisma.appointment.count({ where }),
    ]);

    return {
      items: items.map((a) => formatAppointment(a as Appointment & Record<string, unknown>)),
      total,
      page,
      limit,
      hasNext: skip + limit < total,
    };
  }

  async getById(appointmentId: string, userId: string, role: string) {
    const appointment = await getAppointmentOrThrow(appointmentId);
    await assertCanViewAppointment(appointment, userId, role);
    const full = await prisma.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: appointmentInclude,
    });
    return formatAppointment(full as Appointment & Record<string, unknown>);
  }

  async confirm(appointmentId: string, userId: string, role: string) {
    const appointment = await getAppointmentOrThrow(appointmentId);
    // Sadece atanan personel (veya owner, kendine atanmışsa) onaylayabilir
    await assertAssignedStaffOrAdmin(appointment, userId, role);

    if (appointment.status !== AppointmentStatus.PENDING) {
      throw new AppError('Yalnızca bekleyen randevular onaylanabilir', 400, ErrorCodes.BAD_REQUEST);
    }

    const updated = await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: AppointmentStatus.CONFIRMED },
      include: appointmentInclude,
    });
    syncGoogleCalendarAsync(updated.id);

    if (updated.customerId) {
      dispatchInAppNotification({
        userId: updated.customerId,
        type: 'APPOINTMENT_CONFIRMED',
        title: 'Randevunuz onaylandı',
        body: `${updated.business.name} işletmesindeki randevunuz onaylandı.`,
        data: { appointmentId: updated.id },
      });
    }

    setImmediate(() => {
      const contact = updated.customer ?? updated.manualCustomer;
      void deliverAppointmentConfirmation({
        businessId: updated.businessId,
        businessName: updated.business.name,
        businessPhone: updated.business.phone,
        customerId: updated.customerId,
        customerEmail: contact?.email ?? null,
        customerPhone: contact?.phone ?? null,
        customerName: contact?.firstName ?? updated.walkInName ?? 'Musteri',
        serviceName: updated.service.name,
        staffName: `${updated.staff.firstName} ${updated.staff.lastName}`,
        startTime: updated.startTime,
        endTime: updated.endTime,
        appointmentId: updated.id,
      });
    });

    return formatAppointment(updated as Appointment & Record<string, unknown>);
  }

  async cancel(
    appointmentId: string,
    userId: string,
    role: string,
    cancellationReason: string,
  ) {
    const appointment = await getAppointmentOrThrow(appointmentId);

    if (!ACTIVE_STATUSES.includes(appointment.status)) {
      throw new AppError('Bu randevu iptal edilemez', 400, ErrorCodes.BAD_REQUEST);
    }

    const isCustomer = appointment.customerId === userId;
    const isAdmin = role === 'ADMIN';

    // İşletme tarafı: SADECE bu randevuya ATANAN staff veya admin iptal edebilir.
    // Owner kendi staff kaydı ile atanmışsa iptal edebilir.
    // Diğer staff'a atanmış randevuyu owner bile iptal EDEMEZ — bu yetki o staff'a aittir.
    const isAssignedStaff = appointment.staff.userId === userId;
    const isBusinessSide = isAdmin || isAssignedStaff;

    if (!isCustomer && !isBusinessSide) {
      throw new AppError(
        'Bu randevuyu iptal etme yetkiniz yok. Sadece atanan personel iptal edebilir.',
        403,
        ErrorCodes.FORBIDDEN,
      );
    }

    // Zaman kısıtı SADECE müşteri iptallerinde geçerli; işletme tarafı her zaman iptal edebilir
    if (isCustomer && !isBusinessSide) {
      const hoursUntil =
        (appointment.startTime.getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursUntil < CANCELLATION_MIN_HOURS) {
        throw new AppError(
          `Randevuya ${CANCELLATION_MIN_HOURS} saatten az kaldığı için iptal edilemez`,
          400,
          ErrorCodes.BAD_REQUEST,
        );
      }
    }

    const status = isCustomer && !isBusinessSide
      ? AppointmentStatus.CANCELLED_BY_CUSTOMER
      : AppointmentStatus.CANCELLED_BY_BUSINESS;

    const updated = await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status, cancellationReason },
      include: appointmentInclude,
    });
    syncGoogleCalendarAsync(updated.id);

    // Manuel/kapıdan randevularda customerId null olabilir → null'a bildirim gönderilmez
    // Müşteri iptal ettiyse → işletmeye (atanan staff veya owner) bildir
    // İşletme iptal ettiyse → müşteriye bildir
    const notifyUserId = isCustomer
      ? (appointment.staff.userId ?? appointment.business.ownerId)
      : appointment.customerId;

    if (notifyUserId) {
      dispatchInAppNotification({
        userId: notifyUserId,
        type: 'APPOINTMENT_CANCELLED',
        title: 'Randevu iptal edildi',
        body: `${updated.business.name} randevusu iptal edildi: ${cancellationReason}`,
        data: { appointmentId: updated.id },
      });
    }

    setImmediate(() => {
      void (async () => {
        if (!notifyUserId) return; // kapıdan müşteri → bildirim yok
        const recipient = await prisma.user.findUnique({
          where: { id: notifyUserId },
          select: { id: true, email: true, phone: true, firstName: true },
        });
        if (!recipient?.email) return;
        await notifyAppointmentCancelled({
          recipientUserId: recipient.id,
          recipientEmail: recipient.email,
          recipientPhone: recipient.phone,
          recipientName: recipient.firstName,
          businessName: updated.business.name,
          appointmentDate: formatIstanbulDateTR(updated.startTime, {}),
          reason: cancellationReason,
        });
      })();
    });

    return formatAppointment(updated as Appointment & Record<string, unknown>);
  }

  async complete(appointmentId: string, userId: string, role: string) {
    const appointment = await getAppointmentOrThrow(appointmentId);
    // Sadece atanan personel (veya owner, kendine atanmışsa) tamamlayabilir
    await assertAssignedStaffOrAdmin(appointment, userId, role);

    if (appointment.status !== AppointmentStatus.CONFIRMED) {
      throw new AppError('Yalnızca onaylanmış randevular tamamlanabilir', 400, ErrorCodes.BAD_REQUEST);
    }

    if (appointment.startTime > new Date()) {
      throw new AppError('Randevu başlamadan tamamlanamaz', 400, ErrorCodes.BAD_REQUEST);
    }

    const updated = await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: AppointmentStatus.COMPLETED },
      include: appointmentInclude,
    });
    syncGoogleCalendarAsync(updated.id);

    if (updated.customerId) {
      dispatchInAppNotification({
        userId: updated.customerId,
        type: 'SYSTEM',
        title: 'Randevun nasıldı?',
        body: `${updated.business.name} deneyimini değerlendirerek diğer müşterilere yardımcı ol.`,
        data: { appointmentId: updated.id, inviteReview: true, action: 'REVIEW_REQUEST' },
      });
    }

    return formatAppointment(updated as Appointment & Record<string, unknown>);
  }

  async markNoShow(appointmentId: string, userId: string, role: string) {
    const appointment = await getAppointmentOrThrow(appointmentId);
    await assertAssignedStaffOrAdmin(appointment, userId, role);

    if (appointment.status !== AppointmentStatus.CONFIRMED) {
      throw new AppError('Yalnızca onaylanmış randevular için no-show işaretlenebilir', 400, ErrorCodes.BAD_REQUEST);
    }

    if (appointment.startTime > new Date()) {
      throw new AppError('Randevu başlamadan müşteri gelmedi olarak işaretlenemez', 400, ErrorCodes.BAD_REQUEST);
    }

    const changed = await prisma.appointment.updateMany({
      where: { id: appointmentId, status: AppointmentStatus.CONFIRMED },
      data: { status: AppointmentStatus.NO_SHOW, noShowMarkedAt: new Date() },
    });
    if (changed.count !== 1) {
      throw new AppError('Randevu durumu başka bir işlem tarafından değiştirildi', 409, ErrorCodes.CONFLICT);
    }

    const updated = await prisma.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: appointmentInclude,
    });
    syncGoogleCalendarAsync(updated.id);

    return formatAppointment(updated as Appointment & Record<string, unknown>);
  }

  async listBusinessCalendar(
    businessId: string,
    userId: string,
    role: string,
    query: {
      date?: string;
      dateFrom?: string;
      dateTo?: string;
      staffId?: string;
      status?: AppointmentStatus;
      page?: number;
      limit?: number;
      /**
       * true ise SADECE giriş yapan kullanıcıya atanmış randevular döner.
       * - STAFF: zaten kendi randevularıyla sınırlı (mine yok-saysın aynı sonuç)
       * - OWNER: kendi staff profili varsa onun randevuları; yoksa boş liste
       * Today/Bugün ekranı ve onay queue için kullanılır (kişisel görünüm).
       */
      mine?: boolean;
    },
  ) {
    await assertBusinessMember(businessId, userId, role);

    // STAFF her zaman sadece kendi randevularını görür
    let effectiveStaffId = query.staffId;
    if (role === 'STAFF') {
      const staffProfile = await prisma.staff.findFirst({
        where: { businessId, userId, isActive: true },
      });
      if (!staffProfile) return { items: [], total: 0, page: 1, limit: 50, hasNext: false };
      effectiveStaffId = staffProfile.id;
    }

    // OWNER + mine=true → sadece owner'ın kendi staff profilinin randevuları
    if (role === 'BUSINESS_OWNER' && query.mine) {
      const ownerStaff = await prisma.staff.findFirst({
        where: { businessId, userId, isActive: true },
      });
      if (!ownerStaff) {
        // Owner staff değil → kişisel queue boş
        // (Gerçek işletmelerde owner kayıtta otomatik staff yapılır; bu durum oluşmaz.)
        return { items: [], total: 0, page: 1, limit: query.limit ?? 200, hasNext: false };
      }
      effectiveStaffId = ownerStaff.id;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 200;
    const skip = (page - 1) * limit;

    const where: Prisma.AppointmentWhereInput = {
      businessId,
      ...(effectiveStaffId && { staffId: effectiveStaffId }),
      ...(query.status && { status: query.status }),
    };

    if (query.dateFrom && query.dateTo) {
      const from = getIstanbulDateRange(query.dateFrom).start;
      const to = getIstanbulDateRange(query.dateTo).end;
      where.startTime = {
        gte: from,
        lte: to,
      };
    } else if (query.date) {
      const { start, end } = getIstanbulDateRange(query.date);
      where.startTime = {
        gte: start,
        lte: end,
      };
    }

    const [items, total] = await Promise.all([
      prisma.appointment.findMany({
        where,
        include: appointmentInclude,
        orderBy: { startTime: 'asc' },
        skip,
        take: limit,
      }),
      prisma.appointment.count({ where }),
    ]);

    return {
      items: items.map((a) => formatAppointment(a as Appointment & Record<string, unknown>)),
      total,
      page,
      limit,
      hasNext: skip + limit < total,
      date: query.date ?? null,
    };
  }
}

export const appointmentsService = new AppointmentsService();
