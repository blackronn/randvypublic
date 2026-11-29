import { prisma } from '@appointly/database';
import { AppointmentPackageUsageStatus, AppointmentStatus, UserRole } from '@prisma/client';
import { assertBusinessMember, assertBusinessOwnerOrAdmin, getBusinessOrThrow } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  hasPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { haversineDistanceKm } from '../../utils/haversine.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { generateUniqueSlug, isUuid } from '../../utils/slug.js';
import {
  combineIstanbulDateTime,
  getIstanbulDateRange,
  getLocalDateString,
  getLocalMinutesFromDate,
} from '../../utils/time.js';
import { generateAvailableSlots } from './availability-slots.js';
import { resolveEffectiveHours } from './effective-hours.js';
import { canUseBusinessWhatsApp } from './business-whatsapp-settings.js';
import { resolveCampaignPrice } from '../campaigns/campaign-pricing.js';
import { turkishSearchVariants } from '../../utils/turkish-search.js';
import { buildGeocodeQuery, geocodeAddress, isGeocodingConfigured } from '../places/geocoding.js';
import {
  addressSnapshot,
  businessProfileSnapshot,
  hoursSnapshot,
  recordBusinessChange,
  resolveAuditActor,
} from '../../lib/business-audit.js';

export interface ListBusinessesQuery {
  category?: string;
  city?: string;
  district?: string;
  search?: string;
  lat?: number;
  lng?: number;
  radius?: number;
  page?: number;
  limit?: number;
  date?: string;
  time?: string;
}

export interface BusinessAddressInput {
  street: string;
  city: string;
  district?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  postalCode?: string | null;
}

export interface CreateBusinessInput {
  name: string;
  description?: string;
  categoryId: string;
  phone: string;
  email?: string;
  website?: string;
  address: BusinessAddressInput;
}

/**
 * Istemciden gelen adresi BusinessAddress satirina cevirir. Hem kayit (create)
 * hem adres guncelleme (updateAddress) bunu kullanir; alan listesi tek yerde
 * dursun ki biri posta kodunu yazarken digeri unutmasin.
 */
function toAddressRow(input: BusinessAddressInput) {
  return {
    street: input.street,
    city: input.city,
    district: input.district ?? null,
    postalCode: input.postalCode ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
  };
}

/**
 * Koordinat gelmediyse sunucu tarafinda geocode dener. Anahtar yoksa ya da
 * servis cevap vermezse adres koordinatsiz kalir — adres kaydini Google'a
 * bagimli kilmak istemiyoruz; harita/mesafe ozellikleri zaten lat/lng null
 * durumunu tolere ediyor.
 */
async function withGeocodedCoordinates(input: BusinessAddressInput): Promise<BusinessAddressInput> {
  const hasCoords = input.latitude != null && input.longitude != null;
  if (hasCoords || !isGeocodingConfigured()) return input;
  try {
    const result = await geocodeAddress(buildGeocodeQuery(input));
    if (!result) return input;
    return { ...input, latitude: result.latitude, longitude: result.longitude };
  } catch (err) {
    console.warn('[businesses] adres geocode edilemedi, koordinatsiz kaydediliyor:', err);
    return input;
  }
}

export interface BusinessHourInput {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

export class BusinessesService {
  async list(query: ListBusinessesQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const hasGeo = query.lat !== undefined && query.lng !== undefined;
    const now = new Date();
    const searchVariants = query.search ? turkishSearchVariants(query.search) : [];

    // Türkçe I/İ + büyük-küçük harf varyantları — "İstanbul" filtresi "Istanbul"
    // şeklinde kaydedilmiş işletmeleri de bulsun (veri tutarsızlığına dayanıklı).
    const trVariants = (s: string): string[] => {
      const t = s.trim();
      const set = new Set<string>([t]);
      set.add(t.replace(/İ/g, 'I').replace(/ı/g, 'i'));
      set.add(t.replace(/I/g, 'İ').replace(/i/g, 'ı'));
      set.add(t.replace(/İ/g, 'I'));
      set.add(t.replace(/I/g, 'İ'));
      return Array.from(set);
    };

    const businesses = await prisma.business.findMany({
      where: {
        isActive: true,
        isApproved: true, // sadece admin onaylı işletmeler listelenir
        // Ücretsiz denemesi veya aboneliği devam eden işletmeler listelenir.
        // İptal etmiş olsa bile ödediği gün bitene kadar görünür.
        // Sadece EXPIRED veya endDate geçmişse listeden düşer.
        subscription: {
          status: { in: ['TRIALING', 'ACTIVE', 'CANCELLED'] },
          endDate: { gt: new Date() },
        },
        ...(searchVariants.length > 0 && {
          OR: [
            ...searchVariants.map((search) => ({
              name: { contains: search, mode: 'insensitive' as const },
            })),
            ...searchVariants.map((search) => ({
              services: {
                some: {
                  name: { contains: search, mode: 'insensitive' as const },
                  isActive: true,
                },
              },
            })),
          ],
        }),
        ...(query.category && {
          category: { slug: query.category },
        }),
        ...((query.city || query.district) && {
          address: {
            AND: [
              ...(query.city
                ? [
                    {
                      // "Şehir veya ilçe" tek alan — değer hem şehir hem ilçe kolonunda aranır.
                      OR: [
                        ...trVariants(query.city).map((v) => ({ city: { contains: v, mode: 'insensitive' as const } })),
                        ...trVariants(query.city).map((v) => ({ district: { contains: v, mode: 'insensitive' as const } })),
                      ],
                    },
                  ]
                : []),
              ...(query.district
                ? [{ OR: trVariants(query.district).map((v) => ({ district: { contains: v, mode: 'insensitive' as const } })) }]
                : []),
            ],
          },
        }),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        address: { select: { city: true, district: true, latitude: true, longitude: true } },
        images: { orderBy: { sortOrder: 'asc' }, take: 1 },
        campaigns: {
          where: { isActive: true, startAt: { lte: now }, endAt: { gte: now } },
          select: { id: true, name: true, discountType: true, discountValue: true },
          orderBy: { endAt: 'asc' },
        },
      },
    });

    type Row = (typeof businesses)[number] & { distance?: number };

    let rows: Row[] = businesses.map((b) => ({ ...b }));

    if (hasGeo) {
      const lat = query.lat!;
      const lng = query.lng!;
      const radius = query.radius ?? 50;

      rows = rows
        .map((b) => {
          if (!b.address || b.address.latitude == null || b.address.longitude == null) {
            return { ...b, distance: undefined };
          }
          const distance = haversineDistanceKm(
            lat,
            lng,
            b.address.latitude,
            b.address.longitude,
          );
          return { ...b, distance: Math.round(distance * 100) / 100 };
        })
        .filter((b) => b.distance !== undefined && b.distance <= radius)
        .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
    } else {
      rows.sort((a, b) => b.avgRating - a.avgRating);
    }

    // Date/time availability filter
    if (query.date && query.time) {
      const requestedTimeMin = parseTimeToMinutes(query.time);
      const dayOfWeek = new Date(`${query.date}T12:00:00`).getDay();
      const slotStart = combineIstanbulDateTime(query.date, query.time);

      const available: Row[] = [];
      for (const business of rows) {
        const dayHours = await prisma.businessHour.findUnique({
          where: { businessId_dayOfWeek: { businessId: business.id, dayOfWeek } },
        });
        if (!dayHours || dayHours.isClosed) continue;
        const openMin = parseTimeToMinutes(dayHours.openTime);
        const closeMin = parseTimeToMinutes(dayHours.closeTime);
        if (requestedTimeMin < openMin || requestedTimeMin >= closeMin) continue;

        const staffList = await prisma.staff.findMany({
          where: { businessId: business.id, isActive: true },
          select: { id: true },
        });
        if (staffList.length === 0) continue;

        let hasFreeStaff = false;
        for (const staff of staffList) {
          const conflict = await prisma.appointment.findFirst({
            where: {
              staffId: staff.id,
              status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
              startTime: { lte: slotStart },
              endTime: { gt: slotStart },
            },
          });
          if (!conflict) { hasFreeStaff = true; break; }
        }
        if (hasFreeStaff) available.push(business);
      }
      rows = available;
    }

    const total = rows.length;
    const start = (page - 1) * limit;
    const items = rows.slice(start, start + limit).map((b) => ({
      id: b.id,
      name: b.name,
      slug: b.slug,
      avatarUrl: b.avatarUrl,
      coverUrl: b.coverUrl ?? b.images?.[0]?.url ?? null,
      category: b.category,
      address: b.address
        ? {
            city: b.address.city,
            district: b.address.district,
            latitude: b.address.latitude,
            longitude: b.address.longitude,
          }
        : null,
      avgRating: b.avgRating,
      reviewCount: b.reviewCount,
      campaigns: b.campaigns.map((campaign) => ({
        ...campaign,
        discountValue: decimalToNumber(campaign.discountValue),
      })),
      ...(b.distance !== undefined ? { distance: b.distance } : {}),
    }));

    return {
      items,
      total,
      page,
      limit,
      hasNext: start + limit < total,
    };
  }

  async getBySlug(slugOrId: string) {
    const now = new Date();
    const where = isUuid(slugOrId)
      ? { id: slugOrId, isActive: true, isApproved: true }
      : { slug: slugOrId, isActive: true, isApproved: true };

    const business = await prisma.business.findFirst({
      where,
      include: {
        category: { select: { id: true, name: true, slug: true, iconUrl: true } },
        address: true,
        hours: { orderBy: { dayOfWeek: 'asc' } },
        images: { orderBy: { sortOrder: 'asc' } },
        portfolioImages: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        socialLinks: { orderBy: { platform: 'asc' } },
        // Public bolum listesi: musteri hizmetleri bolum bolum gorur.
        sections: {
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, name: true, icon: true, color: true, sortOrder: true },
        },
        campaigns: {
          where: { isActive: true, startAt: { lte: now }, endAt: { gte: now } },
          include: { services: { select: { serviceId: true } } },
          orderBy: { endAt: 'asc' },
        },
        services: {
          where: { isActive: true },
          // Panelde surukle-birak ile belirlenen sira musteriye de aynen
          // yansimali; ada gore siralamak isletmenin kurdugu duzeni bozuyordu.
          // Ad ikincil anahtar: sortOrder'i esit olan (hic siralanmamis) eski
          // kayitlar icin kararli bir sira saglar.
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: { category: { select: { id: true, name: true, icon: true } } },
        },
        staff: {
          where: { isActive: true },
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
                    isPriceHidden: true,
                    currency: true,
                  },
                },
              },
            },
          },
          orderBy: { firstName: 'asc' },
        },
        reviews: {
          where: { isVisible: true },
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: {
            customer: { select: { firstName: true } },
          },
        },
      },
    });

    if (!business) {
      throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const pricedServices = new Map(
      business.services.map((service) => {
        const originalPrice = decimalToNumber(service.price);
        const originalMaxPrice = service.maxPrice == null ? null : decimalToNumber(service.maxPrice);
        const pricing = resolveCampaignPrice(
          { id: service.id, price: originalPrice, maxPrice: originalMaxPrice },
          business.campaigns,
        );
        return [service.id, {
          ...service,
          ...pricing,
          originalPrice: pricing.originalPrice,
          originalMaxPrice: pricing.originalMaxPrice,
        }] as const;
      }),
    );

    return {
      id: business.id,
      name: business.name,
      slug: business.slug,
      description: business.description,
      phone: business.phone,
      email: business.email,
      website: business.website,
      avatarUrl: business.avatarUrl,
      coverUrl: business.coverUrl ?? business.images?.[0]?.url ?? null,
      isVerified: business.isVerified,
      avgRating: business.avgRating,
      reviewCount: business.reviewCount,
      autoConfirmAppointments: (business as any).autoConfirmAppointments ?? false,
      cancellationMinHours: (business as any).cancellationMinHours ?? 2,
      slotIntervalMinutes: (business as any).slotIntervalMinutes ?? 15,
      // Randevu linkinde once personel secilsin mi (isletme bazli).
      staffFirstBooking: business.staffFirstBooking ?? false,
      category: business.category,
      address: business.address,
      businessHours: business.hours,
      sections: business.sections,
      services: business.services.map((service) => pricedServices.get(service.id)!),
      staff: business.staff.map((member) => ({
        id: member.id,
        firstName: member.firstName,
        lastName: member.lastName,
        avatarUrl: member.avatarUrl,
        bio: member.bio,
        // NULL = personel tum bolumlerde calisir.
        sectionId: member.sectionId,
        services: member.staffServices.map((ss) => pricedServices.get(ss.service.id) ?? ({
          ...ss.service,
          price: decimalToNumber(ss.service.price),
          maxPrice: ss.service.maxPrice == null ? null : decimalToNumber(ss.service.maxPrice),
        })),
      })),
      reviews: business.reviews.map((r) => ({
        rating: r.rating,
        comment: r.comment,
        customerFirstName: r.customer.firstName,
        createdAt: r.createdAt,
      })),
      images: business.images.map((img) => ({
        id: img.id,
        url: img.url,
        sortOrder: img.sortOrder,
      })),
      portfolioImages: business.portfolioImages.map((img) => ({
        id: img.id,
        url: img.url,
        caption: img.caption,
        sortOrder: img.sortOrder,
        staffId: img.staffId,
        serviceId: img.serviceId,
        createdAt: img.createdAt,
      })),
      campaigns: business.campaigns.map((campaign) => ({
        id: campaign.id,
        name: campaign.name,
        description: campaign.description,
        discountType: campaign.discountType,
        discountValue: decimalToNumber(campaign.discountValue),
        appliesToAllServices: campaign.appliesToAllServices,
        serviceIds: campaign.services.map((item) => item.serviceId),
        startAt: campaign.startAt,
        endAt: campaign.endAt,
      })),
      socialLinks: business.socialLinks.map((l) => ({ platform: l.platform, url: l.url })),
    };
  }

  async resolveParam(param: string) {
    if (isUuid(param)) {
      return getBusinessOrThrow(param);
    }
    const business = await prisma.business.findFirst({ where: { slug: param } });
    if (!business) {
      throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    return business;
  }

  async create(ownerId: string, data: CreateBusinessInput) {
    const existing = await prisma.business.findUnique({ where: { ownerId } });
    if (existing) {
      throw new AppError('Bir kullanıcının yalnızca bir işletmesi olabilir', 409, ErrorCodes.CONFLICT);
    }

    const category = await prisma.businessCategory.findUnique({ where: { id: data.categoryId } });
    if (!category?.isActive) {
      throw new AppError('Geçersiz kategori', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const slug = await generateUniqueSlug(data.name, async (s) => {
      const found = await prisma.business.findUnique({ where: { slug: s } });
      return found !== null;
    });

    return prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          ownerId,
          name: data.name,
          slug,
          description: data.description,
          categoryId: data.categoryId,
          phone: data.phone,
          email: data.email,
          website: data.website,
          isApproved: false, // yeni işletme admin onayına kadar listelerde görünmez
        },
        include: {
          category: { select: { id: true, name: true, slug: true } },
        },
      });

      const address = await tx.businessAddress.create({
        data: { businessId: business.id, ...toAddressRow(data.address) },
      });

      // Owner'ı otomatik olarak staff (personel) olarak ekle.
      // Bu sayede owner kendi randevularını onaylayabilir, kendi takvimini görür.
      const owner = await tx.user.findUnique({
        where: { id: ownerId },
        select: { firstName: true, lastName: true, role: true },
      });

      // Mevcut musteri hesabinin uzerine isletme aciliyorsa rolu yukselt.
      // Ayni kisi ilerde kuafor/berber acabilir; yeni hesap acmaya zorlamak
      // randevu gecmisini ve favorilerini ikiye bolerdi.
      if (owner && owner.role === UserRole.CUSTOMER) {
        await tx.user.update({
          where: { id: ownerId },
          data: { role: UserRole.BUSINESS_OWNER },
        });
      }

      if (owner) {
        await tx.staff.create({
          data: {
            businessId: business.id,
            userId: ownerId,
            firstName: owner.firstName,
            lastName: owner.lastName,
            isActive: true,
            color: '#6C47FF',
          },
        });
      }

      return { ...business, address };
    });
  }

  async update(
    businessId: string,
    userId: string,
    role: string,
    data: {
      name?: string;
      description?: string | null;
      phone?: string;
      email?: string | null;
      website?: string | null;
      avatarUrl?: string | null;
      coverUrl?: string | null;
      whatsappConfirmationEnabled?: boolean;
      whatsappReminderEnabled?: boolean;
      checkoutReminderEnabled?: boolean;
      cancellationMinHours?: number;
      slotIntervalMinutes?: number;
    },
  ) {
    // Isletme bilgisi ve WhatsApp bildirim tercihleri tek ayar ekrani; ayni
    // anahtarla acilir. Abonelik ve hesap islemleri bu ucta degil.
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SETTINGS_MANAGE);
    if (data.slotIntervalMinutes !== undefined) {
      await assertBusinessOwnerOrAdmin(businessId, userId, role);
    }

    const changesWhatsAppPreferences =
      data.whatsappConfirmationEnabled !== undefined
      || data.whatsappReminderEnabled !== undefined;

    if (changesWhatsAppPreferences && role !== 'ADMIN') {
      const business = await prisma.business.findUnique({
        where: { id: businessId },
        select: {
          isActive: true,
          isApproved: true,
          subscription: { select: { status: true, endDate: true } },
        },
      });
      if (!business || !canUseBusinessWhatsApp(business)) {
        throw new AppError(
          'WhatsApp bildirimleri için işletme onayı ve aktif deneme veya abonelik gereklidir',
          403,
          ErrorCodes.FORBIDDEN,
        );
      }
    }

    // Denetim kaydi icin yalnizca gonderilen alanlarin eski degeri okunur;
    // kismi PUT'ta gonderilmeyenler diff'e gurultu olarak girmesin.
    // Yalnizca bu ucun GERCEKTEN yazdigi alanlar: govde dogrulayici bilinmeyen
    // anahtari (orn. categoryId) ayiklamaz; listeye girerse before'da olmayip
    // after'da olur ve degismemis deger "degisti" diye kaydedilirdi.
    const updatableKeys = [
      'name', 'description', 'phone', 'email', 'website', 'avatarUrl', 'coverUrl',
      'whatsappConfirmationEnabled', 'whatsappReminderEnabled', 'checkoutReminderEnabled',
      'cancellationMinHours', 'slotIntervalMinutes',
    ] as const;
    const sentKeys = updatableKeys.filter((k) => data[k] !== undefined);
    const previous = sentKeys.length > 0
      ? await prisma.business.findUnique({
          where: { id: businessId },
          select: {
            name: true, description: true, phone: true, email: true, website: true,
            avatarUrl: true, coverUrl: true,
            whatsappConfirmationEnabled: true, whatsappReminderEnabled: true,
            checkoutReminderEnabled: true,
            cancellationMinHours: true,
            slotIntervalMinutes: true,
          },
        })
      : null;

    const updated = await prisma.business.update({
      where: { id: businessId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.email !== undefined && { email: data.email }),
        ...(data.website !== undefined && { website: data.website }),
        ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
        ...(data.coverUrl !== undefined && { coverUrl: data.coverUrl }),
        ...(data.whatsappConfirmationEnabled !== undefined && { whatsappConfirmationEnabled: data.whatsappConfirmationEnabled }),
        ...(data.whatsappReminderEnabled !== undefined && { whatsappReminderEnabled: data.whatsappReminderEnabled }),
        ...(data.checkoutReminderEnabled !== undefined && { checkoutReminderEnabled: data.checkoutReminderEnabled }),
        ...(data.cancellationMinHours !== undefined && { cancellationMinHours: data.cancellationMinHours }),
        ...(data.slotIntervalMinutes !== undefined && { slotIntervalMinutes: data.slotIntervalMinutes }),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        address: true,
      },
    });

    if (previous) {
      await recordBusinessChange({
        businessId,
        actor: resolveAuditActor(userId, role, scope),
        action: 'business.update',
        entityType: 'business',
        entityId: businessId,
        entityLabel: updated.name,
        before: businessProfileSnapshot(previous, sentKeys),
        after: businessProfileSnapshot(updated as unknown as Record<string, unknown>, sentKeys),
      });
    }

    return updated;
  }

  /**
   * PUT /businesses/:id/address — adres tam kayit olarak degistirilir.
   * Yetki update() ile ayni (isletme bilgisi ekraninin parcasi). slug,
   * isApproved, categoryId bu ucta dokunulmaz; yalnizca adres satiri degisir.
   * Eski isletmelerde adres satiri eksik olabildiginden upsert.
   */
  async updateAddress(
    businessId: string,
    userId: string,
    role: string,
    data: BusinessAddressInput,
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SETTINGS_MANAGE);

    const row = toAddressRow(await withGeocodedCoordinates(data));
    // Eski isletmede adres satiri hic olmayabilir → before null, "olusturuldu".
    const previous = await prisma.businessAddress.findUnique({ where: { businessId } });
    const saved = await prisma.businessAddress.upsert({
      where: { businessId },
      update: row,
      create: { businessId, ...row },
    });

    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: previous ? 'address.update' : 'address.create',
      entityType: 'address',
      entityId: businessId,
      before: addressSnapshot(previous),
      after: addressSnapshot(saved),
    });

    return saved;
  }

  async getHours(businessId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    // Personel kendi saatini işletme varsayılanıyla karşılaştırabilmeli.
    // Bu uç yalnızca saatleri okur; değiştirme yetkisi updateHours'ta kalır.
    return prisma.businessHour.findMany({
      where: { businessId },
      orderBy: { dayOfWeek: 'asc' },
    });
  }

  async updateHours(
    businessId: string,
    userId: string,
    role: string,
    hours: BusinessHourInput[],
    slotIntervalMinutes?: number,
  ) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.HOURS_MANAGE);

    const days = new Set(hours.map((h) => h.dayOfWeek));
    if (days.size !== 7) {
      throw new AppError('7 farklı gün (0-6) gönderilmelidir', 422, ErrorCodes.VALIDATION_ERROR);
    }

    // Ters aralik (ornegin 20:00-09:00) kaydedilebiliyordu; o gun musaitlik
    // hesabi hic slot uretmedigi icin isletme "acik" gorunup randevu alamiyordu.
    // Validator sadece HH:mm bicimine bakiyor, siralamaya bakmiyordu.
    const reversed = hours.find((h) => !h.isClosed && h.openTime >= h.closeTime);
    if (reversed) {
      throw new AppError(
        `Açılış saati kapanış saatinden önce olmalı (gün ${reversed.dayOfWeek}: ${reversed.openTime}-${reversed.closeTime})`,
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }

    // Denetim: saatler 7 satirlik kucuk tablo; once/sonra tamami tutulur.
    const previousHours = await prisma.businessHour.findMany({
      where: { businessId },
      orderBy: { dayOfWeek: 'asc' },
    });

    const txOps: any[] = hours.map((hour) =>
      prisma.businessHour.upsert({
        where: {
          businessId_dayOfWeek: {
            businessId,
            dayOfWeek: hour.dayOfWeek,
          },
        },
        update: {
          openTime: hour.openTime,
          closeTime: hour.closeTime,
          isClosed: hour.isClosed,
        },
        create: {
          businessId,
          dayOfWeek: hour.dayOfWeek,
          openTime: hour.openTime,
          closeTime: hour.closeTime,
          isClosed: hour.isClosed,
        },
      }),
    );

    if (slotIntervalMinutes !== undefined) {
      txOps.push(
        prisma.business.update({
          where: { id: businessId },
          data: { slotIntervalMinutes },
        }),
      );
    }

    await prisma.$transaction(txOps);

    const nextHours = await prisma.businessHour.findMany({
      where: { businessId },
      orderBy: { dayOfWeek: 'asc' },
    });

    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'hours.update',
      entityType: 'hours',
      entityId: businessId,
      before: hoursSnapshot(previousHours),
      after: hoursSnapshot(nextHours),
      diff: false,
    });

    return nextHours;
  }

  async getAvailability(
    businessId: string,
    staffId: string,
    serviceId: string,
    dateStr: string,
    serviceIds?: string[],
  ) {
    const business = await getBusinessOrThrow(businessId);
    const orderedServiceIds = Array.from(new Set([serviceId, ...(serviceIds ?? [])].filter(Boolean)));
    if (orderedServiceIds.length > 5) {
      throw new AppError('Tek randevuda en fazla 5 hizmet seçilebilir', 400, ErrorCodes.BAD_REQUEST);
    }

    const dayOfWeek = new Date(`${dateStr}T12:00:00`).getDay();
    const [services, staff, dayHours, staffWorkHour] = await Promise.all([
      prisma.service.findMany({
        where: { id: { in: orderedServiceIds }, businessId, isActive: true },
        select: { id: true, durationMinutes: true },
      }),
      prisma.staff.findFirst({
        where: { id: staffId, businessId, isActive: true },
      }),
      prisma.businessHour.findUnique({
        where: {
          businessId_dayOfWeek: {
            businessId,
            dayOfWeek,
          },
        },
      }),
      prisma.staffWorkHour.findUnique({
        where: {
          staffId_dayOfWeek: {
            staffId,
            dayOfWeek,
          },
        },
      }),
    ]);

    if (services.length !== orderedServiceIds.length) {
      throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    if (!staff) {
      throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const staffServices = await prisma.staffService.findMany({
      where: { staffId, serviceId: { in: orderedServiceIds } },
      select: { serviceId: true },
    });
    const staffServiceCount = await prisma.staffService.count({ where: { staffId } });
    if (staffServiceCount > 0) {
      const allowed = new Set(staffServices.map((item) => item.serviceId));
      const missing = orderedServiceIds.find((id) => !allowed.has(id));
      if (missing) {
        throw new AppError('Bu personel secilen hizmeti vermiyor', 400, ErrorCodes.BAD_REQUEST);
      }
    }

    // İşletme kapalıysa personel saatleri randevu açamaz; özel saatler açık aralıkla kesişir.
    const effectiveHours = resolveEffectiveHours(dayHours, staffWorkHour);
    if (!effectiveHours) {
      return [];
    }

    const durationById = new Map(services.map((service) => [service.id, service.durationMinutes]));
    const duration = orderedServiceIds.reduce((sum, id) => sum + (durationById.get(id) ?? 0), 0);
    const openMin = parseTimeToMinutes(effectiveHours.openTime);
    const closeMin = parseTimeToMinutes(effectiveHours.closeTime);

    const { start: dayStart, end: dayEnd } = getIstanbulDateRange(dateStr);

    const timeOffs = await prisma.timeOff.findMany({
      where: {
        businessId,
        OR: [{ staffId: null }, { staffId }],
        startDate: { lt: new Date(dayEnd.getTime() + 1) },
        endDate: { gt: dayStart },
      },
      select: { startDate: true, endDate: true },
    });

    const appointments = await prisma.appointment.findMany({
      where: {
        staffId,
        businessId: business.id,
        status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
        startTime: { gte: dayStart, lte: dayEnd },
      },
      select: { startTime: true, endTime: true },
    });

    const now = new Date();
    const isToday = dateStr === getLocalDateString(now);

    const effectiveSlotInterval =
      staff.slotIntervalMinutes !== null && staff.slotIntervalMinutes !== undefined
        ? staff.slotIntervalMinutes
        : (business as any).slotIntervalMinutes ?? 15;

    return generateAvailableSlots({
      openMinute: openMin,
      closeMinute: closeMin,
      durationMinutes: duration,
      slotIntervalMinutes: effectiveSlotInterval,
      occupiedRanges: [
        ...appointments.map((appointment: { startTime: Date; endTime: Date }) => ({
          startMinute: getLocalMinutesFromDate(appointment.startTime),
          endMinute: getLocalMinutesFromDate(appointment.endTime),
          reason: 'booked' as const,
        })),
        ...timeOffs.map((timeOff) => ({
          startMinute: timeOff.startDate <= dayStart
            ? 0
            : Math.floor((timeOff.startDate.getTime() - dayStart.getTime()) / 60_000),
          endMinute: timeOff.endDate > dayEnd
            ? 24 * 60
            : Math.ceil((timeOff.endDate.getTime() - dayStart.getTime()) / 60_000),
          reason: 'time_off' as const,
        })),
      ],
      earliestStartMinute: isToday ? getLocalMinutesFromDate(now) : undefined,
      // Dolu saatler de donsun ki istemci gridde "Dolu" gosterebilsin.
      // Geriye uyumlu: eski web/mobil istemciler `isAvailable !== false` filtresi uyguluyor.
      includeUnavailable: true,
    });
  }

  async getCustomers(businessId: string, userId: string, role: string, search?: string) {
    await assertBusinessMember(businessId, userId, role);

    const appointments = await prisma.appointment.findMany({
      where: {
        businessId,
        status: { in: [AppointmentStatus.COMPLETED, AppointmentStatus.CONFIRMED] },
        customerId: { not: null },
      },
      select: {
        customerId: true,
        totalPrice: true,
        startTime: true,
        customer: {
          select: { id: true, firstName: true, lastName: true, phone: true, email: true, avatarUrl: true },
        },
      },
      orderBy: { startTime: 'desc' },
    });

    // Group by customerId
    const customerMap = new Map<string, {
      id: string;
      firstName: string;
      lastName: string;
      phone: string | null;
      email: string;
      avatarUrl: string | null;
      totalAppointments: number;
      totalSpent: number;
      lastAppointmentAt: Date;
    }>();

    for (const appt of appointments) {
      if (!appt.customerId || !appt.customer) continue;
      const cid = appt.customerId;
      if (!customerMap.has(cid)) {
        customerMap.set(cid, {
          id: appt.customer.id,
          firstName: appt.customer.firstName,
          lastName: appt.customer.lastName,
          phone: appt.customer.phone ?? null,
          email: appt.customer.email,
          avatarUrl: appt.customer.avatarUrl ?? null,
          totalAppointments: 0,
          totalSpent: 0,
          lastAppointmentAt: appt.startTime,
        });
      }
      const entry = customerMap.get(cid)!;
      entry.totalAppointments += 1;
      entry.totalSpent += decimalToNumber(appt.totalPrice as { toNumber(): number });
      if (appt.startTime > entry.lastAppointmentAt) {
        entry.lastAppointmentAt = appt.startTime;
      }
    }

    let customers = Array.from(customerMap.values())
      .sort((a, b) => b.lastAppointmentAt.getTime() - a.lastAppointmentAt.getTime());

    if (search) {
      const q = search.toLowerCase();
      customers = customers.filter(
        (c) =>
          c.firstName.toLowerCase().includes(q) ||
          c.lastName.toLowerCase().includes(q) ||
          (c.phone ?? '').includes(q) ||
          c.email.toLowerCase().includes(q),
      );
    }

    return customers;
  }

  async getReports(
    businessId: string,
    userId: string,
    role: string,
    fromStr?: string,
    toStr?: string,
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.REPORTS_VIEW_OWN);

    // GIZLILIK: reports.view.all olmayan yalnizca KENDI cirosunu gorur.
    // Onceden kural ROLE bakiyordu; o haliyle reports.view.all verilen personel
    // yine yalnizca kendini goruyordu, yani anahtar sessizce etkisizdi.
    let staffFilter: { staffId?: string } = {};
    if (!hasPermission(scope, STAFF_PERMISSIONS.REPORTS_VIEW_ALL)) {
      // Personel profili yoksa hicbir randevuyla eslesmeyen id -> bos rapor.
      staffFilter = { staffId: scope.staffId ?? '00000000-0000-0000-0000-000000000000' };
    }

    const now = new Date();
    const currentMonth = getLocalDateString(now).slice(0, 7);
    const defaultFromStr = `${currentMonth}-01`;
    const defaultToStr = getLocalDateString(new Date(Date.UTC(
      Number(currentMonth.slice(0, 4)),
      Number(currentMonth.slice(5, 7)),
      0,
      12,
    )));
    const from = getIstanbulDateRange(fromStr ?? defaultFromStr).start;
    const to = getIstanbulDateRange(toStr ?? defaultToStr).end;

    const appointments = await prisma.appointment.findMany({
      where: {
        businessId,
        ...staffFilter,
        status: AppointmentStatus.COMPLETED,
        startTime: { gte: from, lte: to },
      },
      include: {
        service: { select: { id: true, name: true } },
        // Randevudaki damga. Service -> category -> section zincirinden
        // turetilmez: kategori silinince gecmis kirilim kaybolurdu.
        section: { select: { id: true, name: true } },
        staff: { select: { id: true, firstName: true, lastName: true, color: true } },
        customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
        manualCustomer: { select: { id: true, firstName: true, lastName: true, phone: true } },
      },
    });

    // PAKETLE KARSILANAN SEANSLAR GELIRDEN DUSULUR.
    //
    // Rapor cirosu randevu fiyatlarindan hesaplanir; paketle karsilanan
    // seansin parasi ise PAKET SATISINDA kasaya girmisti. Dusulmezse ayni
    // hizmet iki kez "gelir" gorunur: satista bir, seans tuketiminde bir.
    // (Kasa raporu tahsilat bazli oldugu icin bu sorundan hep muaftı.)
    const reportAppointmentIds = appointments.map((a) => a.id);
    const packageCoveredRows = reportAppointmentIds.length > 0
      ? await prisma.appointmentService.findMany({
          where: {
            appointmentId: { in: reportAppointmentIds },
            packageUsage: {
              status: {
                in: [
                  AppointmentPackageUsageStatus.RESERVED,
                  AppointmentPackageUsageStatus.CONSUMED,
                ],
              },
            },
          },
          select: { appointmentId: true, priceSnapshot: true },
        })
      : [];
    const coveredByAppointment = new Map<string, number>();
    for (const row of packageCoveredRows) {
      coveredByAppointment.set(
        row.appointmentId,
        (coveredByAppointment.get(row.appointmentId) ?? 0)
          + decimalToNumber(row.priceSnapshot as { toNumber(): number }),
      );
    }
    const packageCoveredRevenue = [...coveredByAppointment.values()].reduce((sum, v) => sum + v, 0);
    /** Randevunun paket dusuldukten sonraki efektif geliri (TL). */
    const revenueOf = (a: { id: string; totalPrice: unknown }): number => Math.max(
      0,
      decimalToNumber(a.totalPrice as { toNumber(): number })
        - (coveredByAppointment.get(a.id) ?? 0),
    );

    // Iptaller — panelde listelenebilmesi icin sayi degil kayit cekilir.
    const cancelledAppointments = await prisma.appointment.findMany({
      where: {
        businessId,
        ...staffFilter,
        status: { in: [AppointmentStatus.CANCELLED_BY_BUSINESS, AppointmentStatus.CANCELLED_BY_CUSTOMER] },
        startTime: { gte: from, lte: to },
      },
      orderBy: { startTime: 'desc' },
      include: {
        service: { select: { name: true } },
        staff: { select: { firstName: true, lastName: true } },
        customer: { select: { firstName: true, lastName: true } },
        manualCustomer: { select: { firstName: true, lastName: true } },
      },
    });
    const cancelled = cancelledAppointments.length;
    const cancelledList = cancelledAppointments.map((a) => ({
      id: a.id,
      date: a.startTime,
      service: a.service.name,
      staff: `${a.staff.firstName} ${a.staff.lastName}`.trim(),
      customer: a.manualCustomer
        ? `${a.manualCustomer.firstName} ${a.manualCustomer.lastName ?? ''}`.trim()
        : a.customer
          ? `${a.customer.firstName} ${a.customer.lastName ?? ''}`.trim()
          : a.walkInName?.trim() || 'İsimsiz müşteri',
      amount: Math.round(decimalToNumber(a.totalPrice as { toNumber(): number })),
      byBusiness: a.status === AppointmentStatus.CANCELLED_BY_BUSINESS,
      reason: a.cancellationReason,
    }));

    // Yeni musteriler — ilk TAMAMLANMIS randevusu bu doneme dusenler.
    // Tek groupBy ile bulunur; onceki surum musteri basina ayri sorgu atiyordu.
    const customerIds = [...new Set(appointments.map((a) => a.customerId).filter(Boolean) as string[])];
    const firstEverByCustomer = customerIds.length > 0
      ? await prisma.appointment.groupBy({
        by: ['customerId'],
        where: {
          businessId,
          ...staffFilter,
          customerId: { in: customerIds },
          status: AppointmentStatus.COMPLETED,
        },
        _min: { startTime: true },
      })
      : [];

    // Donem ici bilgileri (ad, telefon, ciro) elde olan randevulardan toplanir.
    const customerInfo = new Map<
      string,
      { name: string; phone: string | null; revenue: number; count: number }
    >();
    for (const a of appointments) {
      if (!a.customerId || !a.customer) continue;
      const entry = customerInfo.get(a.customerId) ?? {
        name: `${a.customer.firstName} ${a.customer.lastName ?? ''}`.trim(),
        phone: a.customer.phone ?? null,
        revenue: 0,
        count: 0,
      };
      entry.revenue += revenueOf(a);
      entry.count += 1;
      customerInfo.set(a.customerId, entry);
    }

    const newCustomerList = firstEverByCustomer
      .filter((row) => {
        const first = row._min.startTime;
        return !!first && first >= from && first <= to;
      })
      .map((row) => {
        const info = customerInfo.get(row.customerId!);
        return {
          id: row.customerId!,
          name: info?.name ?? 'Müşteri',
          phone: info?.phone ?? null,
          firstVisitAt: row._min.startTime!,
          revenue: Math.round(info?.revenue ?? 0),
          count: info?.count ?? 0,
        };
      })
      .sort((a, b) => b.firstVisitAt.getTime() - a.firstVisitAt.getTime());
    const newCustomers = newCustomerList.length;

    const totalRevenue = appointments.reduce((s, a) => s + revenueOf(a), 0);
    const totalAppointments = appointments.length;
    const avgRevenuePerAppointment = totalAppointments > 0 ? Math.round(totalRevenue / totalAppointments) : 0;

    // Daily revenue
    const dailyMap = new Map<string, { revenue: number; count: number }>();
    for (const a of appointments) {
      const d = getLocalDateString(a.startTime);
      if (!dailyMap.has(d)) dailyMap.set(d, { revenue: 0, count: 0 });
      const entry = dailyMap.get(d)!;
      entry.revenue += revenueOf(a);
      entry.count += 1;
    }
    const dailyRevenue = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, { revenue, count }]) => ({ date, revenue: Math.round(revenue), count }));

    // By service
    const serviceMap = new Map<string, { name: string; revenue: number; count: number }>();
    for (const a of appointments) {
      const sid = a.service.id;
      if (!serviceMap.has(sid)) serviceMap.set(sid, { name: a.service.name, revenue: 0, count: 0 });
      const entry = serviceMap.get(sid)!;
      entry.revenue += revenueOf(a);
      entry.count += 1;
    }
    const byService = Array.from(serviceMap.entries())
      .map(([serviceId, { name, revenue, count }]) => ({
        serviceId,
        name,
        revenue: Math.round(revenue),
        count,
        pct: totalRevenue > 0 ? Math.round((revenue / totalRevenue) * 100) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // Bolume gore — "kadin kismi ne kazandirdi, erkek kismi ne".
    // Bolum tanimlamayan isletmede tum randevular damgasizdir; bu durumda
    // liste bos doner ve arayuz karti hic gostermez.
    const sectionMap = new Map<string, { name: string; revenue: number; count: number }>();
    for (const a of appointments) {
      if (!a.section) continue;
      const key = a.section.id;
      if (!sectionMap.has(key)) sectionMap.set(key, { name: a.section.name, revenue: 0, count: 0 });
      const entry = sectionMap.get(key)!;
      entry.revenue += revenueOf(a);
      entry.count += 1;
    }
    const bySection = Array.from(sectionMap.entries())
      .map(([sectionId, { name, revenue, count }]) => ({
        sectionId,
        name,
        revenue: Math.round(revenue),
        count,
        pct: totalRevenue > 0 ? Math.round((revenue / totalRevenue) * 100) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // By customer — "hangi müşteriden ne kadar" kırılımı.
    // Ayni temelden (tamamlanan randevular) hesaplanir, dolayisiyla satirlarin
    // toplami daima summary.totalRevenue'ya esittir.
    // Kimlik sirasi: kayitli musteri defteri > uygulama kullanicisi > gelen misafir.
    const customerMap = new Map<
      string,
      {
        name: string;
        phone: string | null;
        revenue: number;
        count: number;
        lastVisitAt: Date;
        // Tutarin nereden geldigi: satiri olusturan tek tek randevular.
        items: { id: string; date: Date; service: string; staff: string; amount: number }[];
      }
    >();
    for (const a of appointments) {
      const walkIn = a.walkInName?.trim();
      const key = a.manualCustomerId
        ? `m:${a.manualCustomerId}`
        : a.customerId
          ? `u:${a.customerId}`
          // Isimsiz gelenler tek satirda toplanir; ayni isimli misafirler birlesir.
          : `w:${(walkIn ?? '').toLocaleLowerCase('tr-TR')}`;

      const name = a.manualCustomer
        ? `${a.manualCustomer.firstName} ${a.manualCustomer.lastName ?? ''}`.trim()
        : a.customer
          ? `${a.customer.firstName} ${a.customer.lastName ?? ''}`.trim()
          : walkIn || 'İsimsiz müşteri';
      const phone = a.manualCustomer?.phone ?? a.customer?.phone ?? null;
      const revenue = revenueOf(a);

      const item = {
        id: a.id,
        date: a.startTime,
        service: a.service.name,
        staff: `${a.staff.firstName} ${a.staff.lastName}`.trim(),
        amount: Math.round(revenue),
      };

      const existing = customerMap.get(key);
      if (existing) {
        existing.revenue += revenue;
        existing.count += 1;
        existing.items.push(item);
        if (a.startTime > existing.lastVisitAt) existing.lastVisitAt = a.startTime;
        continue;
      }
      customerMap.set(key, {
        name, phone, revenue, count: 1, lastVisitAt: a.startTime, items: [item],
      });
    }
    const byCustomer = Array.from(customerMap.entries())
      .map(([key, { name, phone, revenue, count, lastVisitAt, items }]) => ({
        key,
        name,
        phone,
        revenue: Math.round(revenue),
        count,
        avgTicket: count > 0 ? Math.round(revenue / count) : 0,
        pct: totalRevenue > 0 ? Math.round((revenue / totalRevenue) * 100) : 0,
        lastVisitAt,
        // Yeniden eskiye — son islem en ustte.
        items: items.sort((x, y) => y.date.getTime() - x.date.getTime()),
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // By staff — gelişmiş: müşteri sayısı, tekrar oranı, ortalama puan
    const staffMap = new Map<
      string,
      {
        name: string;
        revenue: number;
        count: number;
        color: string | null;
        customerIds: Set<string>;
        customerCounts: Map<string, number>;
        // Personel x hizmet kirilimi: Excel disa aktarimi "bu personel hangi
        // hizmetten ne kazandi" satirlarini ister; ayri sorgu yerine ayni
        // donguden toplanir.
        services: Map<string, { name: string; revenue: number; count: number }>;
      }
    >();
    for (const a of appointments) {
      const sid = a.staff.id;
      if (!staffMap.has(sid)) {
        staffMap.set(sid, {
          name: `${a.staff.firstName} ${a.staff.lastName}`,
          revenue: 0,
          count: 0,
          color: a.staff.color ?? null,
          customerIds: new Set<string>(),
          customerCounts: new Map<string, number>(),
          services: new Map(),
        });
      }
      const entry = staffMap.get(sid)!;
      const lineRevenue = revenueOf(a);
      entry.revenue += lineRevenue;
      entry.count += 1;
      const svc = entry.services.get(a.service.id) ?? { name: a.service.name, revenue: 0, count: 0 };
      svc.revenue += lineRevenue;
      svc.count += 1;
      entry.services.set(a.service.id, svc);
      if (a.customerId) {
        entry.customerIds.add(a.customerId);
        entry.customerCounts.set(a.customerId, (entry.customerCounts.get(a.customerId) ?? 0) + 1);
      }
    }

    // Personel başına ortalama puan — review → appointment.staffId üzerinden
    const reviewsWithStaff = await prisma.review.findMany({
      where: {
        businessId,
        appointment: { staffId: { in: Array.from(staffMap.keys()) } },
      },
      select: { rating: true, appointment: { select: { staffId: true } } },
    });
    const ratingByStaff = new Map<string, { sum: number; count: number }>();
    for (const r of reviewsWithStaff) {
      const sid = r.appointment.staffId;
      if (!ratingByStaff.has(sid)) ratingByStaff.set(sid, { sum: 0, count: 0 });
      const e = ratingByStaff.get(sid)!;
      e.sum += r.rating;
      e.count += 1;
    }

    const byStaff = Array.from(staffMap.entries())
      .map(([staffId, { name, revenue, count, color, customerIds, customerCounts, services }]) => {
        const uniqueCustomers = customerIds.size;
        const repeatCustomers = Array.from(customerCounts.values()).filter((c) => c > 1).length;
        const repeatRate = uniqueCustomers > 0 ? Math.round((repeatCustomers / uniqueCustomers) * 100) : 0;
        const avgTicket = count > 0 ? Math.round(revenue / count) : 0;
        const rating = ratingByStaff.get(staffId);
        return {
          staffId,
          name,
          revenue: Math.round(revenue),
          count,
          color,
          uniqueCustomers,
          repeatCustomers,
          repeatRate,
          avgTicket,
          avgRating: rating && rating.count > 0 ? Number((rating.sum / rating.count).toFixed(2)) : null,
          reviewCount: rating?.count ?? 0,
          services: Array.from(services.entries())
            .map(([serviceId, s]) => ({ serviceId, name: s.name, revenue: Math.round(s.revenue), count: s.count }))
            .sort((a, b) => b.revenue - a.revenue),
        };
      })
      .sort((a, b) => b.revenue - a.revenue);

    return {
      summary: {
        totalRevenue: Math.round(totalRevenue),
        totalAppointments,
        completedAppointments: totalAppointments,
        cancelledAppointments: cancelled,
        avgRevenuePerAppointment,
        newCustomers,
        // Gorunurluk: raporun ustunde "paketle karsilanan" ayrica soylenir ki
        // kasa raporuyla arasindaki fark izah edilebilir olsun.
        packageCoveredRevenue: Math.round(packageCoveredRevenue),
        packageCoveredCount: coveredByAppointment.size,
      },
      dailyRevenue,
      byService,
      bySection,
      byStaff,
      byCustomer,
      // Tamamlanan randevularin listesi ayrica gonderilmez; istemci
      // byCustomer[].items'i duzlestirerek ayni listeyi elde eder.
      cancelledList,
      newCustomerList,
      from: getLocalDateString(from),
      to: getLocalDateString(to),
    };
  }

  async getDashboardStats(
    businessId: string,
    userId: string,
    role: string,
    options?: { mine?: boolean },
  ) {
    await assertBusinessMember(businessId, userId, role);
    const statsScope = await resolveViewerScope(businessId, userId, role);
    assertPermission(statsScope, STAFF_PERMISSIONS.REPORTS_VIEW_OWN);

    const now = new Date();
    const { start: todayStart, end: todayEnd } = getIstanbulDateRange(getLocalDateString(now));
    const weekStart = new Date(todayStart.getTime() - todayStart.getDay() * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

    const completedStatuses = [AppointmentStatus.COMPLETED, AppointmentStatus.CONFIRMED];

    // ── Kişisel filtre (mine veya STAFF rolü) ─────────────────────────────────
    let staffFilter: { staffId?: string } = {};
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: { avgRating: true, reviewCount: true },
    });

    if (role === 'STAFF' || (role === 'BUSINESS_OWNER' && options?.mine)) {
      const ownStaff = await prisma.staff.findFirst({
        where: { businessId, userId, isActive: true },
      });
      if (!ownStaff) {
        // STAFF profili yok veya owner staff değil → kişisel queue boş
        return {
          todayAppointments: 0,
          pendingCount: 0,
          weekRevenue: 0,
          monthRevenue: 0,
          monthRevenueTrendPercent: 0,
          avgRating: business?.avgRating ?? 0,
          reviewCount: business?.reviewCount ?? 0,
        };
      }
      staffFilter = { staffId: ownStaff.id };
    }

    const [
      todayConfirmed,
      pendingCount,
      weekRevenue,
      monthRevenue,
      lastMonthRevenue,
    ] = await Promise.all([
      prisma.appointment.count({
        where: {
          businessId,
          ...staffFilter,
          status: {
            in: [
              AppointmentStatus.PENDING,
              AppointmentStatus.CONFIRMED,
              AppointmentStatus.COMPLETED,
            ],
          },
          startTime: { gte: todayStart, lte: todayEnd },
        },
      }),
      prisma.appointment.count({
        where: { businessId, ...staffFilter, status: AppointmentStatus.PENDING },
      }),
      prisma.appointment.aggregate({
        where: {
          businessId,
          ...staffFilter,
          status: { in: completedStatuses },
          startTime: { gte: weekStart, lte: todayEnd },
        },
        _sum: { totalPrice: true },
      }),
      prisma.appointment.aggregate({
        where: {
          businessId,
          ...staffFilter,
          status: AppointmentStatus.COMPLETED,
          startTime: { gte: monthStart },
        },
        _sum: { totalPrice: true },
      }),
      prisma.appointment.aggregate({
        where: {
          businessId,
          ...staffFilter,
          status: AppointmentStatus.COMPLETED,
          startTime: { gte: lastMonthStart, lte: lastMonthEnd },
        },
        _sum: { totalPrice: true },
      }),
    ]);

    const weekRev = Number(weekRevenue._sum.totalPrice ?? 0);
    const monthRev = Number(monthRevenue._sum.totalPrice ?? 0);
    const lastRev = Number(lastMonthRevenue._sum.totalPrice ?? 0);
    const monthTrend =
      lastRev > 0 ? Math.round(((monthRev - lastRev) / lastRev) * 100) : monthRev > 0 ? 100 : 0;

    return {
      todayAppointments: todayConfirmed,
      pendingCount,
      weekRevenue: weekRev,
      monthRevenue: monthRev,
      monthRevenueTrendPercent: monthTrend,
      avgRating: business?.avgRating ?? 0,
      reviewCount: business?.reviewCount ?? 0,
    };
  }
}

export const businessesService = new BusinessesService();
