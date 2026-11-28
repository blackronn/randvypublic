import { prisma } from '@appointly/database';
import {
  AppointmentStatus,
  CustomerNameSource,
  Prisma,
  type Appointment,
} from '@prisma/client';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import {
  appointmentManageKey,
  assertCanManageAppointment,
  assertCanViewAppointment,
  getAppointmentOrThrow,
  resolveBusinessScopeOrNull,
} from '../../lib/appointment-access.js';
import { assertBusinessMember, isBusinessCustomer } from '../../lib/business-access.js';
import { recordBusinessChange } from '../../lib/business-audit.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  hasPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { normalizeCouponCode } from '../coupons/coupon-policy.js';
import { resolveEffectiveHours } from '../businesses/effective-hours.js';
import { canViewCustomerContact, stripCustomerContact } from '../../lib/customer-visibility.js';
import { deliverAppointmentConfirmation } from '../../utils/appointment-confirmation.js';
import { deliverAppointmentCancellation } from '../../utils/appointment-cancellation.js';
import { deliverAppointmentReschedule } from '../../utils/appointment-reschedule.js';
import {
  dispatchInAppNotification,
  notifyAppointmentCancelled,
  notifyGuestAppointmentOtpEmail,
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
  getLocalMinutesFromDate,
  parseTimeToMinutes,
} from '../../utils/time.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { normalizePhone, phoneVariants, upsertManualCustomerForUser } from '../../utils/phone.js';
import { sendGuestAppointmentVerificationWhatsApp } from '../../utils/whatsapp.service.js';
import { syncAppointmentToGoogleCalendar } from '../calendar/google-calendar.service.js';
import { assertNotNoShowBanned } from './no-show-policy.js';
import { resolveCampaignPrice } from '../campaigns/campaign-pricing.js';
import { isWithinPublicBookingWindow } from './booking-window.js';
import { packagesService } from '../packages/packages.service.js';
import { allocateResourcesInTransaction } from '../resources/resources.service.js';
import { offerOpenSlot } from '../waitlist/waitlist.service.js';
import { consumeAppointmentServiceProducts } from '../products/stock.service.js';

const ACTIVE_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFIRMED,
];

const CANCELLATION_MIN_HOURS = 2;

/**
 * Gecmis tarihe randevu yazmak ayri bir yetki, AMA kapidan gelen musteriyi
 * yazarken saat kacinilmaz olarak birkac dakika geride kalir: panel takvimdeki
 * dilimin baslangicini gonderiyor, personel de o dilim basladiktan sonra
 * kaydediyor. Bu pencere icindeki kayit "gecmise yazma" degil, gunluk is.
 */
const BACKDATE_GRACE_MINUTES = 15;
export const GUEST_OTP_WHATSAPP_DELAY_MS = 5_000;
const GUEST_PHONE_VERIFICATION_TTL_DAYS = 30;
const GUEST_TOKEN_AUDIENCE = 'randvy-guest-booking';
const GUEST_TOKEN_ISSUER = 'randvy-api';
const MAX_GUEST_OTP_ATTEMPTS = 5;

/**
 * Web/misafir randevusundan gelen isim mevcut musteri ismini ezebilir mi?
 *
 * Oncelik: CONTACT > MANUAL > WEB. Web en dusuk oncelikli kaynak oldugu icin
 * yalnizca ismi yine webden gelmis bir musterinin ismini tazeleyebilir.
 * Rehberden secilmis veya isletmenin elle duzelttigi isim kilitlidir.
 */
export function shouldRefreshGuestCustomerName(customer: {
  nameSource: CustomerNameSource;
}): boolean {
  return customer.nameSource === CustomerNameSource.WEB;
}

export function assertCustomerBookingAllowed(customer: { isBlocked: boolean } | null): void {
  if (!customer?.isBlocked) return;
  throw new AppError(
    'Bu işletmeden online randevu alamazsınız. İşletmeyle iletişime geçin.',
    403,
    ErrorCodes.FORBIDDEN,
  );
}

function positiveIntegerEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 100 ? parsed : fallback;
}

const MAX_ACTIVE_CUSTOMER_APPOINTMENTS = positiveIntegerEnv('MAX_ACTIVE_CUSTOMER_APPOINTMENTS', 8);
const MAX_ACTIVE_GUEST_APPOINTMENTS = positiveIntegerEnv('MAX_ACTIVE_GUEST_APPOINTMENTS', 5);
const MAX_APPOINTMENT_SERVICES = 5;

function syncGoogleCalendarAsync(appointmentId: string): void {
  setImmediate(() => {
    void syncAppointmentToGoogleCalendar(appointmentId).catch(() => {
      // Google takvim entegrasyonu randevu akışını bloke etmesin.
    });
  });
}

const appointmentInclude = {
  service: {
    select: { id: true, name: true, durationMinutes: true, price: true, maxPrice: true, isPriceHidden: true, currency: true },
  },
  services: {
    orderBy: { sortOrder: 'asc' },
    include: {
      service: {
        select: { id: true, name: true, durationMinutes: true, price: true, maxPrice: true, isPriceHidden: true, currency: true },
      },
    },
  },
  // color SART: Bugun ekrani randevu kartinin sol seridini ve personel
  // noktasini bu alandan boyuyor. Secilmedigi surece istemci rengi hic
  // gormuyor ve sahibin personel yonetiminden atadigi renk ise yaramiyordu.
  staff: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, color: true } },
  business: {
    select: {
      id: true,
      name: true,
      slug: true,
      avatarUrl: true,
      coverUrl: true,
      phone: true,
      cancellationMinHours: true,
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

/**
 * @param hideCustomerContact  customers.contact.view yetkisi olmayan ISLETME
 *   tarafi cagiran icin true. Musteri kendi randevusuna bakarken DAIMA false:
 *   kendi telefonunu gizlemek anlamsiz olurdu.
 */
export function formatAppointment(
  appointment: Appointment & Record<string, unknown>,
  hideCustomerContact = false,
) {
  const service = appointment.service as {
    id: string;
    name: string;
    durationMinutes: number;
    price: { toNumber(): number };
    maxPrice: { toNumber(): number } | null;
    isPriceHidden?: boolean;
    currency: string;
  };
  const business = appointment.business as (AppointmentBusinessImageSource & Record<string, unknown>) | undefined;
  const businessImageUrl = business ? resolveBusinessAppointmentImage(business) : null;
  const appointmentServices = Array.isArray(appointment.services)
    ? (appointment.services as Array<{
        id: string;
        serviceId: string;
        sortOrder: number;
        durationMinutesSnapshot: number;
        priceSnapshot: { toNumber(): number } | number;
        maxPriceSnapshot: { toNumber(): number } | number | null;
        priceHiddenSnapshot?: boolean;
        currency: string;
        startTime: Date;
        endTime: Date;
        service?: {
          id: string;
          name: string;
          durationMinutes: number;
          price: { toNumber(): number } | number;
          maxPrice: { toNumber(): number } | number | null;
          currency: string;
        };
      }>)
    : [];
  const formattedServices = appointmentServices.length > 0
    ? appointmentServices.map((item) => ({
        id: item.serviceId,
        appointmentServiceId: item.id,
        name: item.service?.name ?? 'Hizmet',
        sortOrder: item.sortOrder,
        durationMinutes: item.durationMinutesSnapshot,
        price: decimalToNumber(item.priceSnapshot),
        maxPrice: item.maxPriceSnapshot == null ? null : decimalToNumber(item.maxPriceSnapshot),
        isPriceHidden: item.priceHiddenSnapshot ?? false,
        currency: item.currency,
        startTime: item.startTime,
        endTime: item.endTime,
      }))
    : service
      ? [{
          id: service.id,
          name: service.name,
          sortOrder: 0,
          durationMinutes: service.durationMinutes,
          price: decimalToNumber(service.price),
          maxPrice: service.maxPrice == null ? null : decimalToNumber(service.maxPrice),
          isPriceHidden: service.isPriceHidden ?? false,
          currency: service.currency,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
        }]
      : [];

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
    // Fiyati gizli hizmet iceren randevuda istemciler toplami gostermez;
    // "Fiyat işletmede belirlenecek" yazar (gizli hizmetler toplama 0 katar).
    hasHiddenPrice: formattedServices.some((item) => item.isPriceHidden),
    totalDurationMinutes: Math.max(0, Math.round((appointment.endTime.getTime() - appointment.startTime.getTime()) / 60000)),
    totalMaxPrice: formattedServices.some((item) => item.maxPrice != null)
      ? formattedServices.reduce((sum, item) => sum + (item.maxPrice ?? item.price), 0)
      : decimalToNumber(appointment.totalPrice as { toNumber(): number }),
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
    services: formattedServices,
    staff: appointment.staff,
    business: business
      ? {
        ...business,
        avatarUrl: businessImageUrl,
        coverUrl: businessImageUrl,
      }
      : undefined,
    // Telefon randevu detayindan da sizabiliyordu: musteri defterinde
    // kisitlanan personel ayni numarayi buradan okuyordu.
    customer: hideCustomerContact
      ? stripCustomerContact(appointment.customer as { phone?: unknown; email?: unknown } | null)
      : appointment.customer,
    manualCustomer: hideCustomerContact
      ? stripCustomerContact(appointment.manualCustomer as { phone?: unknown; email?: unknown } | null)
      : appointment.manualCustomer,
    review: appointment.review,
  };
}

function appointmentServiceNames(appointment: Record<string, unknown>): string {
  const services = Array.isArray(appointment.services)
    ? (appointment.services as Array<{ service?: { name?: string | null } | null; serviceName?: string | null }>)
    : [];
  const names = services
    .map((item) => item.service?.name ?? item.serviceName)
    .filter((name): name is string => !!name);
  if (names.length > 0) return names.join(', ');
  const service = appointment.service as { name?: string } | undefined;
  return service?.name ?? 'Hizmet';
}

export interface CreateAppointmentInput {
  businessId: string;
  staffId: string;
  serviceId: string;
  serviceIds?: string[];
  startTime: string;
  notes?: string;
  /**
   * Musterinin girdigi kupon kodu. Burada DOGRULANMAZ ve hakki DUSMEZ —
   * yalnizca kasaya tasinir; son soz adisyonundur.
   */
  couponCode?: string | null;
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
  serviceIds?: string[];
  startTime: string;
  firstName: string;
  lastName?: string;
  phone: string;
  email?: string;
  notes?: string;
  couponCode?: string | null;
  verificationToken?: string;
  notificationChannel?: 'WHATSAPP' | 'EMAIL';
}

export function shouldDispatchGuestConfirmation(input: { skipCustomerConfirmation?: boolean }): boolean {
  return input.skipCustomerConfirmation !== true;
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

type ResolvedAppointmentService = {
  id: string;
  name: string;
  durationMinutes: number;
  price: Prisma.Decimal;
  maxPrice: Prisma.Decimal | null;
  /** "Fiyat belirtmek istemiyorum" — randevuya damgalanir. */
  isPriceHidden: boolean;
  currency: string;
  /** Randevuya damgalanacak bolum. Bolum tanimlamayan isletmede null. */
  sectionId: string | null;
};

function orderedUniqueServiceIds(primaryServiceId: string, serviceIds?: string[]): string[] {
  const ordered = [primaryServiceId, ...(serviceIds ?? [])].filter(Boolean);
  const unique: string[] = [];
  for (const id of ordered) {
    if (!unique.includes(id)) unique.push(id);
  }
  if (unique.length < 1) {
    throw new AppError('En az bir hizmet seçilmelidir', 422, ErrorCodes.VALIDATION_ERROR);
  }
  if (unique.length > MAX_APPOINTMENT_SERVICES) {
    throw new AppError(
      `Bir randevuya en fazla ${MAX_APPOINTMENT_SERVICES} hizmet eklenebilir`,
      422,
      ErrorCodes.VALIDATION_ERROR,
    );
  }
  return unique;
}

async function resolveAppointmentServices(input: {
  businessId: string;
  staffId: string;
  serviceId: string;
  serviceIds?: string[];
}): Promise<ResolvedAppointmentService[]> {
  const ids = orderedUniqueServiceIds(input.serviceId, input.serviceIds);
  const services = await prisma.service.findMany({
    where: { id: { in: ids }, businessId: input.businessId, isActive: true },
  });
  if (services.length !== ids.length) {
    throw new AppError('Hizmet bulunamadı veya bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
  }

  const staffServices = await prisma.staffService.findMany({
    where: {
      staffId: input.staffId,
      serviceId: { in: ids },
    },
    select: { serviceId: true },
  });
  const allowed = new Set(staffServices.map((item) => item.serviceId));
  if (ids.some((id) => !allowed.has(id))) {
    throw new AppError('Bu personel seçilen hizmetlerden birini vermiyor', 400, ErrorCodes.BAD_REQUEST);
  }

  const byId = new Map(services.map((service) => [service.id, service]));
  const now = new Date();
  const campaigns = await prisma.campaign.findMany({
    where: {
      businessId: input.businessId,
      isActive: true,
      startAt: { lte: now },
      endAt: { gte: now },
      OR: [
        { appliesToAllServices: true },
        { services: { some: { serviceId: { in: ids } } } },
      ],
    },
    include: { services: { select: { serviceId: true } } },
  });
  return ids.map((id) => {
    const service = byId.get(id)!;
    const pricing = resolveCampaignPrice(
      {
        id: service.id,
        price: decimalToNumber(service.price),
        maxPrice: service.maxPrice == null ? null : decimalToNumber(service.maxPrice),
      },
      campaigns,
    );
    return {
      ...service,
      price: new Prisma.Decimal(pricing.price),
      maxPrice: pricing.maxPrice == null ? null : new Prisma.Decimal(pricing.maxPrice),
    };
  });
}

function buildAppointmentServiceSnapshots(input: {
  services: ResolvedAppointmentService[];
  staffId: string;
  startTime: Date;
}) {
  let cursor = new Date(input.startTime);
  const rows = input.services.map((service, index) => {
    const startTime = cursor;
    const endTime = new Date(startTime.getTime() + service.durationMinutes * 60 * 1000);
    cursor = endTime;
    return {
      serviceId: service.id,
      staffId: input.staffId,
      sortOrder: index,
      durationMinutesSnapshot: service.durationMinutes,
      priceSnapshot: service.price,
      maxPriceSnapshot: service.maxPrice,
      priceHiddenSnapshot: service.isPriceHidden,
      currency: service.currency,
      startTime,
      endTime,
    };
  });
  const totalPrice = input.services.reduce((sum, service) => sum + decimalToNumber(service.price), 0);
  const serviceNames = input.services.map((service) => service.name).join(', ');
  // Bolum damgasi. Randevu kaydina KOPYALANIR, hizmet->kategori zincirinden
  // turetilmez: Service.categoryId onDelete SetNull oldugu icin kategori
  // silindiginde gecmis raporun bolum kirilimi kaybolurdu.
  // Birden fazla hizmet varsa birincil hizmetin bolumu gecerlidir.
  const sectionId = input.services[0]?.sectionId ?? null;
  return { rows, endTime: cursor, totalPrice, serviceNames, sectionId };
}

export class AppointmentsService {
  private async assertCustomerNotBlocked(input: {
    businessId: string;
    customerId?: string;
    phone?: string;
  }) {
    let phone = input.phone;
    if (!phone && input.customerId) {
      const customer = await prisma.user.findUnique({
        where: { id: input.customerId },
        select: { phone: true },
      });
      phone = customer?.phone ?? undefined;
    }

    const identities: Prisma.ManualCustomerWhereInput[] = [];
    if (input.customerId) identities.push({ linkedUserId: input.customerId });
    if (phone) identities.push({ phone: { in: phoneVariants(phone) } });
    if (identities.length === 0) return;

    const blockedCustomer = await prisma.manualCustomer.findFirst({
      where: {
        businessId: input.businessId,
        isActive: true,
        isBlocked: true,
        OR: identities,
      },
      select: { isBlocked: true },
    });
    assertCustomerBookingAllowed(blockedCustomer);
  }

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

  private async validateTimeOff(
    businessId: string,
    staffId: string,
    startTime: Date,
    endTime: Date,
  ) {
    const blockingTimeOff = await prisma.timeOff.findFirst({
      where: {
        businessId,
        OR: [{ staffId: null }, { staffId }],
        startDate: { lt: endTime },
        endDate: { gt: startTime },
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
    staffHours: { openTime: string; closeTime: string; isClosed: boolean } | null,
    businessHours: { openTime: string; closeTime: string; isClosed: boolean } | null,
  ) {
    const hours = resolveEffectiveHours(businessHours, staffHours);
    if (!hours) {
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
    if (!isWithinPublicBookingWindow(startTime)) {
      throw new AppError('Randevu en fazla 30 gün sonrasına alınabilir', 400, ErrorCodes.BAD_REQUEST);
    }

    await Promise.all([
      assertNotNoShowBanned({ businessId: data.businessId, customerId }),
      this.assertCustomerNotBlocked({ businessId: data.businessId, customerId }),
    ]);

    const [business, staff, appointmentServices] = await Promise.all([
      prisma.business.findFirst({
        where: { id: data.businessId, isActive: true },
        include: { owner: { select: { id: true } } },
      }) as Promise<({ autoConfirmAppointments?: boolean; owner: { id: string }; name: string; id: string } | null)>,
      prisma.staff.findFirst({
        where: { id: data.staffId, businessId: data.businessId, isActive: true },
      }),
      resolveAppointmentServices(data),
    ]);

    if (!business) {
      throw new AppError('İşletme bulunamadı veya aktif değil', 404, ErrorCodes.NOT_FOUND);
    }
    if (!staff) {
      throw new AppError('Personel bulunamadı veya bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }

    const snapshot = buildAppointmentServiceSnapshots({
      services: appointmentServices,
      staffId: data.staffId,
      startTime,
    });
    const primaryService = appointmentServices[0];
    const endTime = snapshot.endTime;

    const dayOfWeek = getLocalDayOfWeek(startTime);
    const [dayHours, staffWorkHour] = await Promise.all([
      prisma.businessHour.findUnique({
        where: {
          businessId_dayOfWeek: {
            businessId: data.businessId,
            dayOfWeek,
          },
        },
      }),
      data.staffId
        ? prisma.staffWorkHour.findUnique({
            where: {
              staffId_dayOfWeek: {
                staffId: data.staffId,
                dayOfWeek,
              },
            },
          })
        : null,
    ]);

    this.validateWorkingHours(startTime, endTime, staffWorkHour, dayHours);
    await this.validateTimeOff(data.businessId, data.staffId, startTime, endTime);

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

        const created = await tx.appointment.create({
          data: {
            customerId,
            businessId: data.businessId,
            staffId: data.staffId,
            serviceId: primaryService.id,
            // Bolum damgasi — buildAppointmentServiceSnapshots'ta uretildi.
            sectionId: snapshot.sectionId,
            startTime,
            endTime,
            notes: data.notes,
            // Kod normalize edilerek saklanir; adisyon ayni normalizasyonla
            // ariyor, aksi halde "yeni20" ile "YENI20" tutmazdi.
            couponCode: data.couponCode ? normalizeCouponCode(data.couponCode) : null,
            totalPrice: snapshot.totalPrice,
            currency: primaryService.currency,
            status: autoConfirm ? AppointmentStatus.CONFIRMED : AppointmentStatus.PENDING,
          },
        });
        await tx.appointmentService.createMany({
          data: snapshot.rows.map((row) => ({ ...row, appointmentId: created.id })),
        });
        await packagesService.reserveForAppointmentInTransaction(tx, created.id, { userId: customerId });
        // Oda/kabin/cihaz tahsisi. Hizmete kaynak adayi tanimlanmamissa
        // hicbir sey yapmaz; kaynak kullanmayan isletmede akis degismez.
        await allocateResourcesInTransaction(tx, {
          appointmentId: created.id,
          businessId: data.businessId,
          serviceIds: appointmentServices.map((service) => service.id),
          startTime,
          endTime,
        });
        return tx.appointment.findUniqueOrThrow({
          where: { id: created.id },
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
        body: `${appointment.customer?.firstName ?? ''} ${appointment.customer?.lastName ?? ''} — ${snapshot.serviceNames} (${formatIstanbulDateTimeTR(startTime)})`,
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
          serviceName: snapshot.serviceNames,
          staffName: `${staff.firstName} ${staff.lastName}`,
          startTime,
          endTime,
          appointmentId: appointment.id,
          suppressPaidCustomerChannels: options.source === 'mobile',
          notificationChannel: appointment.notificationChannel,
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
          await sendSMS(phone, appointmentRequestedSMS(business.name, dateStr, timeStr, snapshot.serviceNames));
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

    await Promise.all([
      assertNotNoShowBanned({ businessId: data.businessId, phone }),
      this.assertCustomerNotBlocked({ businessId: data.businessId, phone }),
    ]);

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
      notificationChannel: 'WHATSAPP',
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

  async resendGuestOtpViaEmail(data: { verificationId: string; email: string }) {
    const email = data.email?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError('Geçerli bir e-posta adresi girin', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const verification = await prisma.guestAppointmentVerification.findUnique({
      where: { id: data.verificationId },
    });

    if (
      !verification
      || verification.usedAt
      || verification.expiresAt <= new Date()
      || verification.attemptCount >= MAX_GUEST_OTP_ATTEMPTS
    ) {
      throw new AppError('Geçersiz veya süresi dolmuş doğrulama oturumu', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const payload = (verification.payload && typeof verification.payload === 'object'
      ? verification.payload
      : {}) as Record<string, unknown>;

    const businessId = typeof payload.businessId === 'string' ? payload.businessId : undefined;
    const firstName = typeof payload.firstName === 'string' ? payload.firstName : 'Müşterimiz';

    const business = businessId
      ? await prisma.business.findUnique({
          where: { id: businessId },
          select: { name: true },
        })
      : null;

    const otp = generateGuestOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const updatedPayload = {
      ...payload,
      email,
      notificationChannel: 'EMAIL',
    };

    await prisma.guestAppointmentVerification.update({
      where: { id: verification.id },
      data: {
        token: hashGuestOtp(otp),
        payload: updatedPayload as unknown as Prisma.InputJsonValue,
        expiresAt,
      },
    });

    await notifyGuestAppointmentOtpEmail(
      email,
      firstName,
      business?.name ?? 'Randvy',
      otp,
    );

    return {
      success: true,
      email,
    };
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

  async createGuest(data: CreateGuestAppointmentInput, options: { skipCustomerConfirmation?: boolean } = {}) {
    const startTime = new Date(data.startTime);
    if (Number.isNaN(startTime.getTime())) {
      throw new AppError('Geçersiz başlangıç zamanı', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if (startTime <= new Date()) {
      throw new AppError('Randevu geçmiş bir zamana alınamaz', 400, ErrorCodes.BAD_REQUEST);
    }
    if (!isWithinPublicBookingWindow(startTime)) {
      throw new AppError('Randevu en fazla 30 gün sonrasına alınabilir', 400, ErrorCodes.BAD_REQUEST);
    }
    if (!data.firstName?.trim()) {
      throw new AppError('Ad zorunlu', 422, ErrorCodes.VALIDATION_ERROR);
    }
    const phone = data.phone?.trim();
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      throw new AppError('Geçerli telefon zorunlu (en az 10 hane)', 422, ErrorCodes.VALIDATION_ERROR);
    }

    await Promise.all([
      assertNotNoShowBanned({ businessId: data.businessId, phone }),
      this.assertCustomerNotBlocked({ businessId: data.businessId, phone }),
    ]);

    const [business, staff, appointmentServices] = await Promise.all([
      prisma.business.findFirst({
        where: { id: data.businessId, isActive: true },
        include: { owner: { select: { id: true } } },
      }) as Promise<({ autoConfirmAppointments?: boolean; owner: { id: string }; name: string; id: string } | null)>,
      prisma.staff.findFirst({
        where: { id: data.staffId, businessId: data.businessId, isActive: true },
      }),
      resolveAppointmentServices(data),
    ]);

    if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (!staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const snapshot = buildAppointmentServiceSnapshots({
      services: appointmentServices,
      staffId: data.staffId,
      startTime,
    });
    const primaryService = appointmentServices[0];
    const endTime = snapshot.endTime;

    const dayOfWeek = getLocalDayOfWeek(startTime);
    const [dayHours, staffWorkHour] = await Promise.all([
      prisma.businessHour.findUnique({
        where: {
          businessId_dayOfWeek: {
            businessId: data.businessId,
            dayOfWeek,
          },
        },
      }),
      data.staffId
        ? prisma.staffWorkHour.findUnique({
            where: {
              staffId_dayOfWeek: {
                staffId: data.staffId,
                dayOfWeek,
              },
            },
          })
        : null,
    ]);
    this.validateWorkingHours(startTime, endTime, staffWorkHour, dayHours);
    await this.validateTimeOff(data.businessId, data.staffId, startTime, endTime);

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
              // İsim webden geldi: en düşük öncelik. İşletme sonradan
              // düzeltirse MANUAL'e yükselir ve bir daha ezilmez.
              nameSource: CustomerNameSource.WEB,
            },
          });
          console.log('[createGuest] Yeni misafir müşteri oluşturuldu:', manualCustomer.id);
        } else {
          const shouldUpdateName = shouldRefreshGuestCustomerName(manualCustomer);
          const shouldUpdateEmail = Boolean(data.email?.trim() && !manualCustomer.email);
          if (shouldUpdateName || shouldUpdateEmail) {
            manualCustomer = await tx.manualCustomer.update({
              where: { id: manualCustomer.id },
              data: {
                ...(shouldUpdateName ? {
                  firstName: data.firstName.trim(),
                  lastName: data.lastName?.trim() || null,
                } : {}),
                ...(shouldUpdateEmail ? {
                  email: data.email?.trim(),
                } : {}),
              },
            });
          }
          console.log('[createGuest] Mevcut müşteri kullanıldı:', manualCustomer.id);
        }

        // Otomatik onay atanan personelin kendi tercihidir. İşletme sahibi de
        // oluşturulurken açılan kendi staff kaydı üzerinden aynı kurala tabidir.
        const autoConfirm = shouldAutoConfirmAppointment({
          assignedStaffAutoConfirm: staff.autoConfirmAppointments,
        });

        const created = await tx.appointment.create({
          data: {
            businessId: data.businessId,
            staffId: data.staffId,
            serviceId: primaryService.id,
            // Bolum damgasi — buildAppointmentServiceSnapshots'ta uretildi.
            sectionId: snapshot.sectionId,
            startTime,
            endTime,
            notes: data.notes,
            couponCode: data.couponCode ? normalizeCouponCode(data.couponCode) : null,
            walkInName: fullName,
            manualCustomerId: manualCustomer.id,
            isManual: false, // online kanaldan ama misafir
            totalPrice: snapshot.totalPrice,
            currency: primaryService.currency,
            status: autoConfirm ? AppointmentStatus.CONFIRMED : AppointmentStatus.PENDING,
            notificationChannel: data.notificationChannel ?? 'WHATSAPP',
          },
        });
        await tx.appointmentService.createMany({
          data: snapshot.rows.map((row) => ({ ...row, appointmentId: created.id })),
        });
        await packagesService.reserveForAppointmentInTransaction(tx, created.id);
        await allocateResourcesInTransaction(tx, {
          appointmentId: created.id,
          businessId: data.businessId,
          serviceIds: appointmentServices.map((service) => service.id),
          startTime,
          endTime,
        });
        return tx.appointment.findUniqueOrThrow({
          where: { id: created.id },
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
        body: `${fullName} — ${snapshot.serviceNames} (${formatIstanbulDateTimeTR(startTime)})`,
        data: { appointmentId: appointment.id, businessId: business.id },
      });
    }

    const guestPhoneE164 = normalizePhone(phone) ?? phone;
    syncGoogleCalendarAsync(appointment.id);
    if (appointment.status === AppointmentStatus.CONFIRMED && shouldDispatchGuestConfirmation(options)) {
      // Onaylandı → Güvenli C. Misafirde customerId/email yok → yedek SMS olur.
      setImmediate(() => {
        void deliverAppointmentConfirmation({
          businessId: business.id,
          businessName: business.name,
          businessPhone: appointment.business?.phone ?? null,
          customerId: null,
          customerEmail: data.email?.trim() || appointment.manualCustomer?.email || null,
          customerPhone: guestPhoneE164,
          customerName: data.firstName.trim(),
          serviceName: snapshot.serviceNames,
          staffName: `${staff.firstName} ${staff.lastName}`,
          startTime,
          endTime,
          appointmentId: appointment.id,
          notificationChannel: appointment.notificationChannel,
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
    // Once uyelik, sonra yetki. Kapsam bir kez cozulur ve asagida tekrar kullanilir.
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);

    // Randevu kime yaziliyor? Kendine yazmak dar yetki; baskasinin takvimine
    // yazmak genis yetki ister. Genis yetkisi olmayan cagirana istegi
    // reddedilir, sessizce kendi kaydina cevrilmez: personel baskasini
    // sectigini sanip kendi takvimini doldurmamali.
    assertPermission(scope, STAFF_PERMISSIONS.APPOINTMENTS_CREATE_OWN);
    let staffId = data.staffId;
    if (!hasPermission(scope, STAFF_PERMISSIONS.APPOINTMENTS_CREATE_ALL)) {
      if (!scope.staffId) {
        throw new AppError('Personel profili bulunamadı', 403, ErrorCodes.FORBIDDEN);
      }
      if (scope.staffId !== data.staffId) {
        throw new AppError('Sadece kendiniz için randevu ekleyebilirsiniz', 403, ErrorCodes.FORBIDDEN);
      }
      staffId = scope.staffId;
    }

    // Dolu saate zorlamak ayri bir yetki: cakisma kontrolunun yani sira
    // oda/ekipman tahsisi de atlanir (bkz. allocateResourcesInTransaction).
    if (data.allowOverlap) {
      assertPermission(scope, STAFF_PERMISSIONS.APPOINTMENTS_OVERLAP);
    }

    const startTime = new Date(data.startTime);
    if (Number.isNaN(startTime.getTime())) {
      throw new AppError('Geçersiz başlangıç zamanı', 422, ErrorCodes.VALIDATION_ERROR);
    }

    // Gecmis tarihe kayit ciroyu ve gunluk raporu degistirir; ayri yetki.
    if (startTime.getTime() < Date.now() - BACKDATE_GRACE_MINUTES * 60_000) {
      assertPermission(scope, STAFF_PERMISSIONS.APPOINTMENTS_BACKDATE);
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

    const [staff, appointmentServices] = await Promise.all([
      prisma.staff.findFirst({
        where: { id: staffId, businessId, isActive: true },
      }),
      resolveAppointmentServices({
        businessId,
        staffId,
        serviceId: data.serviceId,
        serviceIds: data.serviceIds,
      }),
    ]);

    if (!staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const snapshot = buildAppointmentServiceSnapshots({
      services: appointmentServices,
      staffId,
      startTime,
    });
    const primaryService = appointmentServices[0];
    const multiNote = appointmentServices.length > 1 ? `Hizmetler: ${snapshot.serviceNames}` : '';
    const finalNotes = [data.notes, multiNote].filter(Boolean).join(' — ') || undefined;

    const endTime = data.durationMinutes
      ? new Date(startTime.getTime() + data.durationMinutes * 60 * 1000)
      : snapshot.endTime;
    const serviceRows = data.durationMinutes && appointmentServices.length === 1
      ? [{
          ...snapshot.rows[0],
          durationMinutesSnapshot: data.durationMinutes,
          endTime,
        }]
      : snapshot.rows;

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

        const created = await tx.appointment.create({
          data: {
            businessId,
            staffId,
            serviceId: primaryService.id,
            // Bolum damgasi — buildAppointmentServiceSnapshots'ta uretildi.
            sectionId: snapshot.sectionId,
            startTime,
            endTime,
            notes: finalNotes,
            walkInName: data.walkInName,
            isManual: true,
            totalPrice: snapshot.totalPrice,
            currency: primaryService.currency,
            status: AppointmentStatus.CONFIRMED,
            ...(appointmentCustomerId ? { customerId: appointmentCustomerId } : {}),
            ...(data.manualCustomerId ? { manualCustomerId: data.manualCustomerId } : {}),
          },
        });
        await tx.appointmentService.createMany({
          data: serviceRows.map((row) => ({ ...row, appointmentId: created.id })),
        });
        await packagesService.reserveForAppointmentInTransaction(tx, created.id, { userId });
        // Panelden zorlanan randevuda (allowOverlap) kaynak kontrolu de atlanir:
        // isletme kendi kisitini bilerek deliyor.
        await allocateResourcesInTransaction(tx, {
          appointmentId: created.id,
          businessId,
          serviceIds: appointmentServices.map((service) => service.id),
          startTime,
          endTime,
          skip: data.allowOverlap,
        });
        return tx.appointment.findUniqueOrThrow({
          where: { id: created.id },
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
        body: `${customerName} — ${snapshot.serviceNames} (${formatIstanbulDateTimeTR(startTime)})`,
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
          serviceName: snapshot.serviceNames,
          staffName: `${appointment.staff.firstName} ${appointment.staff.lastName}`,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          appointmentId: appointment.id,
          // İşletme takvimden manuel eklediyse, ayar açıksa müşterinin
          // telefonuna WhatsApp gönder; bağlı hesap push alıyor olsa da atlama.
          sendWhatsAppAlongsidePush: true,
          notificationChannel: appointment.notificationChannel,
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

    // Musteri kendi randevusuna bakiyorsa kirpma yok — kendi telefonu.
    // Isletme tarafinda customers.contact.view aranir.
    let gizle = false;
    if (appointment.customerId !== userId) {
      const scope = await resolveViewerScope(appointment.businessId, userId, role);
      gizle = !canViewCustomerContact(scope);
    }
    return formatAppointment(full as Appointment & Record<string, unknown>, gizle);
  }

  async confirm(appointmentId: string, userId: string, role: string) {
    const appointment = await getAppointmentOrThrow(appointmentId);
    // İşletme sahibi tüm personelin randevularını onaylayabilir; personel ise
    // yetkisi kadar: kendi randevusu icin manage.own, baskasininki icin
    // manage.all.
    await assertCanManageAppointment(appointment, userId, role);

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
        serviceName: appointmentServiceNames(updated as unknown as Record<string, unknown>),
        staffName: `${updated.staff.firstName} ${updated.staff.lastName}`,
        startTime: updated.startTime,
        endTime: updated.endTime,
        appointmentId: updated.id,
        notificationChannel: updated.notificationChannel,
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

    // İşletme tarafı: işletme sahibi tüm randevuları, personel ise yetkisi
    // kadar iptal edebilir (kendi randevusu manage.own, baskasininki
    // manage.all).
    //
    // Burada assert DEGIL sorgu kullaniyoruz: musteri de kendi randevusunu
    // iptal edebiliyor, isletme tarafinda olmamak tek basina hata degil.
    const scope = await resolveBusinessScopeOrNull(appointment.businessId, userId, role);
    const isBusinessSide = scope !== null
      && hasPermission(scope, appointmentManageKey(scope, appointment.staffId));

    if (!isCustomer && !isBusinessSide) {
      throw new AppError(
        'Bu randevuyu iptal etme yetkiniz yok.',
        403,
        ErrorCodes.FORBIDDEN,
      );
    }

    // Zaman kısıtı SADECE müşteri iptallerinde geçerli; işletme tarafı her zaman iptal edebilir
    if (isCustomer && !isBusinessSide) {
      const minHours = appointment.business.cancellationMinHours ?? CANCELLATION_MIN_HOURS;
      const hoursUntil =
        (appointment.startTime.getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursUntil < minHours) {
        throw new AppError(
          `Randevuya ${minHours} saatten az kaldığı için iptal edilemez`,
          400,
          ErrorCodes.BAD_REQUEST,
        );
      }
    }

    const status = isCustomer && !isBusinessSide
      ? AppointmentStatus.CANCELLED_BY_CUSTOMER
      : AppointmentStatus.CANCELLED_BY_BUSINESS;

    // Manuel/kapıdan randevularda customerId null olabilir → null'a bildirim gönderilmez
    // Müşteri iptal ettiyse → işletmeye (atanan staff veya owner) bildir
    // İşletme iptal ettiyse → müşteriye bildir
    const notifyUserId = isCustomer
      ? (appointment.staff.userId ?? appointment.business.ownerId)
      : appointment.customerId;

    return this.finalizeCancellation({
      appointmentId,
      status,
      cancellationReason,
      notifyUserId,
      packageActor: { userId },
    });
  }

  /**
   * Misafir iptal baglantisindan (imzali token) gelen iptal.
   *
   * Oturum yok; yetki token'in kendisi (appointment id'yi kanitliyor). Kural
   * kontrolu (aktif durum + 2 saat) TOKEN'DA DEGIL burada: erteleme
   * startTime'i degistirebilir, token'a bakmak yetmez. Yan etkiler uygulama
   * ici musteri iptaliyle AYNI (finalizeCancellation): paket iadesi, takvim
   * senkronu, isletmeye bildirim. Ek olarak denetim kaydi: isletme "bu
   * randevuyu kim iptal etti?" diye bakinca "musteri, baglantidan" gorsun.
   */
  async cancelByCancelLink(appointmentId: string, cancellationReason: string, customerLabel: string) {
    const appointment = await getAppointmentOrThrow(appointmentId);

    if (!ACTIVE_STATUSES.includes(appointment.status)) {
      throw new AppError('Bu randevu iptal edilemez', 400, ErrorCodes.BAD_REQUEST);
    }
    const minHours = appointment.business.cancellationMinHours ?? CANCELLATION_MIN_HOURS;
    const hoursUntil = (appointment.startTime.getTime() - Date.now()) / (1000 * 60 * 60);
    if (hoursUntil < minHours) {
      throw new AppError(
        `Randevuya ${minHours} saatten az kaldığı için iptal edilemez`,
        409,
        ErrorCodes.CONFLICT,
      );
    }

    const result = await this.finalizeCancellation({
      appointmentId,
      status: AppointmentStatus.CANCELLED_BY_CUSTOMER,
      cancellationReason,
      notifyUserId: appointment.staff.userId ?? appointment.business.ownerId,
      // Misafirin kullanici hesabi yok; paket zaten olamaz ama RELEASE yine
      // de calisir (actor'suz). Hesapli musteri baglantidan iptal ederse de
      // hesabi defterde "aktor" olarak gorunur.
      packageActor: appointment.customerId ? { userId: appointment.customerId } : undefined,
    });

    void recordBusinessChange({
      businessId: appointment.businessId,
      actor: { userId: null, role: 'SYSTEM' },
      action: 'appointment.cancelled_by_link',
      entityType: 'appointment',
      entityId: appointmentId,
      entityLabel: customerLabel || 'Musteri',
      before: { status: appointment.status },
      after: { status: AppointmentStatus.CANCELLED_BY_CUSTOMER, cancellationReason },
    });

    return result;
  }

  /**
   * Iptal kararindan SONRAKI ortak govde: durum yazimi + paket iadesi (tek
   * Serializable islem), takvim senkronu, uygulama ici + e-posta/SMS bildirimi.
   * Hem oturumlu cancel() hem baglantidan cancelByCancelLink() buradan gecer;
   * yan etkiler iki yolda ayrismasin diye tek yerde.
   */
  private async finalizeCancellation(input: {
    appointmentId: string;
    status: typeof AppointmentStatus.CANCELLED_BY_CUSTOMER | typeof AppointmentStatus.CANCELLED_BY_BUSINESS;
    cancellationReason: string;
    notifyUserId: string | null;
    packageActor?: { userId: string };
  }) {
    const { appointmentId, status, cancellationReason, notifyUserId } = input;

    const updated = await prisma.$transaction(async (tx) => {
      const value = await tx.appointment.update({
        where: { id: appointmentId },
        data: { status, cancellationReason },
        include: appointmentInclude,
      });
      await packagesService.settleAppointmentInTransaction(tx, appointmentId, 'RELEASE', input.packageActor);
      return value;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    syncGoogleCalendarAsync(updated.id);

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
        if (status === AppointmentStatus.CANCELLED_BY_BUSINESS) {
          const contact = updated.customer ?? updated.manualCustomer;
          if (!contact?.email && !contact?.phone) return;
          await deliverAppointmentCancellation({
            businessId: updated.businessId,
            businessName: updated.business.name,
            customerId: updated.customerId,
            customerEmail: contact.email,
            customerPhone: contact.phone,
            customerName: `${contact.firstName} ${contact.lastName ?? ''}`.trim(),
            serviceName: appointmentServiceNames(updated as unknown as Record<string, unknown>),
            startTime: updated.startTime,
            cancellationReason,
            sendWhatsAppAlongsidePush: updated.isManual,
            notificationChannel: updated.notificationChannel,
          });
          return;
        }

        if (!notifyUserId) return; // müşteri iptali ve alıcı kullanıcı yok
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
    // İşletme sahibi tüm personelin randevusunu tamamlayabilir; personel ise
    // yetkisi kadar.
    await assertCanManageAppointment(appointment, userId, role);

    if (appointment.status !== AppointmentStatus.CONFIRMED) {
      throw new AppError('Yalnızca onaylanmış randevular tamamlanabilir', 400, ErrorCodes.BAD_REQUEST);
    }

    if (appointment.startTime > new Date()) {
      throw new AppError('Randevu başlamadan tamamlanamaz', 400, ErrorCodes.BAD_REQUEST);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const value = await tx.appointment.update({
        where: { id: appointmentId },
        data: { status: AppointmentStatus.COMPLETED },
        include: appointmentInclude,
      });
      await packagesService.settleAppointmentInTransaction(tx, appointmentId, 'CONSUME', { userId });
      // Hizmet yapildi: sarf malzeme (boya, folyo vb.) stoktan duser. Adisyona
      // degil randevuya bagli, cunku sarf para alininca degil is yapilinca
      // tukenir — paketten seans kullanan musteride yeni adisyon acilmiyor.
      await consumeAppointmentServiceProducts(tx, {
        appointmentId,
        businessId: appointment.businessId,
        createdById: userId,
      });
      return value;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    syncGoogleCalendarAsync(updated.id);

    // Bosalan slot bekleme listesindeki siradaki kisiye teklif edilir.
    // Yan ozellik: basarisiz olsa bile iptali geri almaz (offerOpenSlot kendi
    // hatasini yutar).
    void offerOpenSlot({
      staffId: appointment.staffId,
      serviceId: appointment.serviceId,
      startTime: appointment.startTime,
      endTime: appointment.endTime,
    });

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

  /**
   * RANDEVU ERTELEME
   *
   * Salonda gunun en sik islemi: "musteri bir saat sonraya kaydi".
   * Onceden tek yol IPTAL + YENIDEN OLUSTUR idi ve her seferinde su dordu
   * birden bozuluyordu:
   *  - Anlasilan fiyat: yeniden olusturma kampanya fiyatini BUGUNDEN yeniden
   *    hesapliyor, musteriyle konusulan tutar sessizce degisiyordu.
   *  - Randevu kimligi: Checkout.appointmentId benzersiz; adisyon, yorum ve
   *    bildirim baglantisi kopuyordu.
   *  - Hatirlatma kanali: panelden yeniden olusturulan randevu isManual=true
   *    oluyor ve 2 saat hatirlatmasi push yerine WhatsApp'a dusuyordu.
   *  - Paket seansi: rezervasyon baska bir pakete kayabiliyordu.
   *
   * Erteleme bunlarin hicbirine dokunmaz: yalnizca zaman (ve istenirse
   * personel) degisir. Fiyat snapshot'i YENIDEN HESAPLANMAZ.
   */
  async reschedule(
    appointmentId: string,
    userId: string,
    role: string,
    input: { startTime: Date; staffId?: string; allowOverlap?: boolean },
  ) {
    const appointment = await getAppointmentOrThrow(appointmentId);

    if (!ACTIVE_STATUSES.includes(appointment.status)) {
      throw new AppError(
        'Yalnızca bekleyen veya onaylanmış randevular ertelenebilir',
        400,
        ErrorCodes.BAD_REQUEST,
      );
    }

    // ERTELEME YALNIZCA ISLETME TARAFINDA.
    //
    // Musteri kendi randevusunu erteleyemez; iptal edip yeniden alir. Yetki
    // sunucuda kapatiliyor, yalnizca arayuzden secenegi kaldirmak yetmezdi:
    // eski bir uygulama surumu ya da dogrudan istek ucu hala calisirdi.
    const scope = await resolveBusinessScopeOrNull(appointment.businessId, userId, role);
    if (!scope) {
      throw new AppError(
        'Randevu erteleme yalnızca işletme tarafından yapılabilir',
        403,
        ErrorCodes.FORBIDDEN,
      );
    }
    assertPermission(scope, appointmentManageKey(scope, appointment.staffId));

    const staffId = input.staffId ?? appointment.staffId;
    // Sure mevcut satirlardan gelir; hizmet ve fiyat DEGISMEZ.
    const durationMinutes = Math.round(
      (appointment.endTime.getTime() - appointment.startTime.getTime()) / 60_000,
    );
    const startTime = input.startTime;
    const endTime = new Date(startTime.getTime() + durationMinutes * 60_000);

    if (startTime.getTime() <= Date.now()) {
      throw new AppError('Geçmiş bir saate erteleyemezsiniz', 400, ErrorCodes.BAD_REQUEST);
    }

    // Panel "kendi kisitini bilerek delebilir" (createManual ile ayni
    // semantik): salonun 19:00 kapanista 19:30'a kaydirabilmesi gercek bir
    // ihtiyac.
    const allowOverlap = input.allowOverlap === true;
    if (allowOverlap) {
      // Cakisma zorlamasi oda/ekipman tahsisini de atlar; ayri yetki.
      assertPermission(scope, STAFF_PERMISSIONS.APPOINTMENTS_OVERLAP);
    }

    if (input.staffId && input.staffId !== appointment.staffId) {
      // Randevuyu baska bir personele aktarmak ayri bir yetki: erteleme
      // yetkisi olan herkes ciroyu bir baskasinin uzerine tasiyamamali.
      assertPermission(scope, STAFF_PERMISSIONS.APPOINTMENTS_TRANSFER);

      const staff = await prisma.staff.findFirst({
        where: { id: input.staffId, businessId: appointment.businessId, isActive: true },
        select: { id: true },
      });
      if (!staff) {
        throw new AppError('Personel bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (!allowOverlap) {
        // `id <> appointmentId` SART: yoksa randevu kendisiyle cakisir ve
        // her erteleme 409 doner.
        const conflicts = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM appointments
          WHERE staff_id = ${staffId}::uuid
          AND id <> ${appointmentId}::uuid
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
      }

      // Hizmet satirlari ayni sure ve ayni fiyatla yeni saate kaydirilir.
      const rows = await tx.appointmentService.findMany({
        where: { appointmentId },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, durationMinutesSnapshot: true },
      });
      let cursor = new Date(startTime);
      for (const rowItem of rows) {
        const rowStart = cursor;
        const rowEnd = new Date(rowStart.getTime() + rowItem.durationMinutesSnapshot * 60_000);
        cursor = rowEnd;
        await tx.appointmentService.update({
          where: { id: rowItem.id },
          data: { startTime: rowStart, endTime: rowEnd, staffId },
        });
      }

      // Kaynak tahsisi yeni saate tasinir. Once eski tahsis kaldirilir, sonra
      // yeniden secilir: yeni saatte eski oda dolu olabilir. Tasinmasaydi
      // randevu yeni saate giderdi ama oda eski saatte tutulu kalirdi.
      const serviceRows = await tx.appointmentService.findMany({
        where: { appointmentId },
        select: { serviceId: true },
      });
      await tx.appointmentResource.deleteMany({ where: { appointmentId } });
      await allocateResourcesInTransaction(tx, {
        appointmentId,
        businessId: appointment.businessId,
        serviceIds: serviceRows.map((row) => row.serviceId),
        startTime,
        endTime,
        skip: allowOverlap,
      });

      return tx.appointment.update({
        where: { id: appointmentId },
        data: {
          startTime,
          endTime,
          staffId,
          // Saat degisti: hatirlatmalar yeni saate gore yeniden gonderilmeli.
          // Sifirlanmazsa musteri hicbir hatirlatma almaz.
          reminderSentAt: null,
          twoHourReminderSentAt: null,
        },
        include: appointmentInclude,
      });
    }, { isolationLevel: 'Serializable' });

    // Personel degistiyse paket seansi yeni personele gore yeniden baglanir.
    if (input.staffId && input.staffId !== appointment.staffId) {
      await packagesService.rebindAppointment(appointmentId, { userId });
    }

    syncGoogleCalendarAsync(appointmentId);

    // Randevu tasindi: ESKI saat bosaldi, bekleme listesine teklif edilir.
    void offerOpenSlot({
      staffId: appointment.staffId,
      serviceId: appointment.serviceId,
      startTime: appointment.startTime,
      endTime: appointment.endTime,
    });

    if (updated.customerId) {
      dispatchInAppNotification({
        userId: updated.customerId,
        // Ayri bir NotificationType eklemedik: PostgreSQL'de enum degeri
        // silinemiyor ve tum istemcilerin yeni turu ele almasi gerekirdi.
        // Yonlendirme zaten data.appointmentId uzerinden yapiliyor.
        type: 'SYSTEM',
        title: 'Randevunuz ertelendi',
        body: `${updated.business.name} randevunuz ${formatIstanbulDateTR(startTime, {})} saatine alındı.`,
        data: { appointmentId, action: 'RESCHEDULED' },
      });
    }

    // WhatsApp bildirimi: misafir ve manuel musterinin push'u yok, onlara
    // ulasan tek kanal bu. Uygulama musterisinde push varsa ucretli kanal
    // atlanir (iptal teslimatiyla ayni kural). Eski saat, transaction oncesi
    // `appointment` kaydindan gelir; `updated` yeni saati tasir.
    setImmediate(() => {
      void (async () => {
        const contact = updated.customer ?? updated.manualCustomer;
        if (!contact?.phone) return;
        await deliverAppointmentReschedule({
          businessId: updated.businessId,
          businessName: updated.business.name,
          customerId: updated.customerId,
          customerPhone: contact.phone,
          customerName: `${contact.firstName} ${contact.lastName ?? ''}`.trim(),
          serviceName: appointmentServiceNames(updated as unknown as Record<string, unknown>),
          oldStartTime: appointment.startTime,
          newStartTime: updated.startTime,
          sendWhatsAppAlongsidePush: updated.isManual,
        });
      })().catch((error) => {
        console.error('[reschedule] WhatsApp bildirimi gonderilemedi:', error);
      });
    });

    return formatAppointment(updated as Appointment & Record<string, unknown>);
  }

  async markNoShow(appointmentId: string, userId: string, role: string) {
    const appointment = await getAppointmentOrThrow(appointmentId);
    // İşletme sahibi tüm personelin randevusunu no-show işaretleyebilir;
    // personel ise yetkisi kadar.
    await assertCanManageAppointment(appointment, userId, role);

    if (appointment.status !== AppointmentStatus.CONFIRMED) {
      throw new AppError('Yalnızca onaylanmış randevular için no-show işaretlenebilir', 400, ErrorCodes.BAD_REQUEST);
    }

    if (appointment.startTime > new Date()) {
      throw new AppError('Randevu başlamadan müşteri gelmedi olarak işaretlenemez', 400, ErrorCodes.BAD_REQUEST);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.appointment.updateMany({
        where: { id: appointmentId, status: AppointmentStatus.CONFIRMED },
        data: { status: AppointmentStatus.NO_SHOW, noShowMarkedAt: new Date() },
      });
      if (changed.count !== 1) {
        throw new AppError('Randevu durumu başka bir işlem tarafından değiştirildi', 409, ErrorCodes.CONFLICT);
      }
      await packagesService.settleAppointmentInTransaction(tx, appointmentId, 'NO_SHOW', { userId });
      return tx.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: appointmentInclude });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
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
       * Yetkisi tüm takvimi kapsayan kullanıcı için de daraltır; personel
       * kaydı yoksa boş liste döner.
       * Today/Bugün ekranı ve onay queue için kullanılır (kişisel görünüm).
       */
      mine?: boolean;
    },
  ) {
    // Once uyelik, sonra yetki.
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN);

    const page = query.page ?? 1;
    const limit = query.limit ?? 200;
    const skip = (page - 1) * limit;

    // Sorgu cagiranin kendi kaydina daralacak ama personel kaydi yok:
    // gosterilecek randevu da yok. (Gercek isletmelerde sahip kayitta otomatik
    // personel yapilir; bu durum olusmaz.)
    const bosSonuc = {
      items: [],
      total: 0,
      page,
      limit,
      hasNext: false,
      date: query.date ?? null,
    };

    // Tum takvimi gorme yetkisi yoksa sorgu kendi kaydina daralir; istenen
    // staffId yok sayilir.
    let effectiveStaffId = query.staffId;
    if (!hasPermission(scope, STAFF_PERMISSIONS.APPOINTMENTS_VIEW_ALL)) {
      if (!scope.staffId) return bosSonuc;
      effectiveStaffId = scope.staffId;
    }

    // mine=true → kisisel gorunum (Bugun ekrani, onay kuyrugu). Yetkisi genis
    // olsa da yalnizca cagiranin kendi randevulari.
    if (query.mine) {
      if (!scope.staffId) return bosSonuc;
      effectiveStaffId = scope.staffId;
    }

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
      // Telefon takvim listesinden de sizabiliyordu; kapsam yukarida
      // zaten cozuldu (scope).
      items: items.map((a) =>
        formatAppointment(a as Appointment & Record<string, unknown>, !canViewCustomerContact(scope)),
      ),
      total,
      page,
      limit,
      hasNext: skip + limit < total,
      date: query.date ?? null,
    };
  }
}

export const appointmentsService = new AppointmentsService();
