import { randomBytes } from 'crypto';
import { prisma } from '@appointly/database';
import { AppointmentStatus, Prisma, UserRole } from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { authService } from '../auth/auth.service.js';
import { hashPassword } from '../../utils/hash.js';
import { generateUniqueSlug } from '../../utils/slug.js';
import { businessOwnerCredentialsSMS, sendSMSOrThrow } from '../../utils/sms.service.js';

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

export class AdminService {
  async getDashboard() {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [
      totalBusinesses,
      activeBusinesses,
      expiredBusinesses,
      noSubscriptionBusinesses,
      expiringIn7Days,
      revenueThisMonth,
      revenueTotal,
      newBusinessesThisWeek,
      recentBusinesses,
      businessesByCategory,
      revenueByDay,
    ] = await Promise.all([
      prisma.business.count(),
      prisma.business.count({ where: { isActive: true, subscription: { status: 'ACTIVE' } } }),
      prisma.business.count({ where: { subscription: { status: 'EXPIRED' } } }),
      prisma.business.count({ where: { subscription: null } }),
      prisma.subscription.count({
        where: { status: 'ACTIVE', endDate: { gte: now, lte: in7Days } },
      }),
      prisma.payment.aggregate({
        where: { status: 'SUCCESS', createdAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: { status: 'SUCCESS' },
        _sum: { amount: true },
      }),
      prisma.business.count({ where: { createdAt: { gte: weekAgo } } }),
      prisma.business.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          owner: { select: { firstName: true, lastName: true, email: true } },
          category: { select: { name: true } },
          subscription: { select: { status: true, endDate: true } },
        },
      }),
      prisma.businessCategory.findMany({
        where: { isActive: true, parentId: null },
        include: { _count: { select: { businesses: true } } },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.$queryRaw<{ day: Date; total: string }[]>`
        SELECT DATE(created_at) as day, SUM(amount)::text as total
        FROM payments
        WHERE status = 'SUCCESS' AND created_at >= ${thirtyDaysAgo}
        GROUP BY DATE(created_at)
        ORDER BY day ASC
      `,
    ]);

    return {
      metrics: {
        totalBusinesses,
        activeBusinesses,
        expiredBusinesses,
        noSubscriptionBusinesses,
        expiringIn7Days,
        newBusinessesThisWeek,
        revenueThisMonth: Number(revenueThisMonth._sum.amount ?? 0),
        revenueTotal: Number(revenueTotal._sum.amount ?? 0),
      },
      charts: {
        businessesByCategory: businessesByCategory.map((c) => ({
          name: c.name,
          value: c._count.businesses,
        })),
        revenueByDay: revenueByDay.map((r) => ({
          date: r.day,
          total: Number(r.total),
        })),
      },
      recentBusinesses: recentBusinesses.map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        isVerified: b.isVerified,
        isActive: b.isActive,
        createdAt: b.createdAt,
        ownerName: `${b.owner.firstName} ${b.owner.lastName}`,
        ownerEmail: b.owner.email,
        categoryName: b.category.name,
        subscriptionStatus: b.subscription?.status ?? null,
        subscriptionEndDate: b.subscription?.endDate ?? null,
      })),
    };
  }

  async listBusinesses(query: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    categoryId?: string;
    city?: string;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.BusinessWhereInput = {};

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { slug: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.status === 'unapproved') {
      where.isApproved = false;
    } else if (query.status === 'pending') {
      where.isVerified = false;
      where.isActive = true;
    } else if (query.status === 'verified') {
      where.isVerified = true;
      where.isActive = true;
    } else if (query.status === 'inactive') {
      where.isActive = false;
    }

    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }

    if (query.city) {
      where.address = { city: { contains: query.city, mode: 'insensitive' } };
    }

    const [items, total] = await Promise.all([
      prisma.business.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          owner: { select: { id: true, firstName: true, lastName: true, email: true } },
          category: { select: { id: true, name: true } },
          address: { select: { city: true } },
          _count: { select: { appointments: true } },
        },
      }),
      prisma.business.count({ where }),
    ]);

    return {
      items: items.map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        avatarUrl: b.avatarUrl,
        isVerified: b.isVerified,
        isActive: b.isActive,
        isApproved: b.isApproved,
        avgRating: b.avgRating,
        reviewCount: b.reviewCount,
        city: b.address?.city ?? null,
        category: b.category,
        owner: b.owner,
        appointmentCount: b._count.appointments,
        createdAt: b.createdAt,
      })),
      total,
      page,
      limit,
      hasNext: skip + items.length < total,
    };
  }

  async getBusiness(id: string) {
    const business = await prisma.business.findUnique({
      where: { id },
      include: {
        owner: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        },
        category: true,
        address: true,
        hours: { orderBy: { dayOfWeek: 'asc' } },
        services: { orderBy: { name: 'asc' } },
        staff: {
          include: {
            staffServices: { include: { service: { select: { id: true, name: true } } } },
          },
        },
        appointments: {
          take: 5,
          orderBy: { startTime: 'desc' },
          include: {
            customer: { select: { firstName: true, lastName: true } },
            service: { select: { name: true } },
          },
        },
        reviews: {
          take: 5,
          orderBy: { createdAt: 'desc' },
          include: {
            customer: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });

    if (!business) {
      throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    return {
      ...business,
      services: business.services.map((s) => ({
        ...s,
        price: decimalToNumber(s.price),
      })),
    };
  }

  async updateBusiness(
    id: string,
    data: {
      isVerified?: boolean;
      isActive?: boolean;
      isApproved?: boolean;
      name?: string;
      description?: string | null;
      categoryId?: string;
      phone?: string;
      email?: string | null;
      website?: string | null;
      googleReviewUrl?: string | null;
      address?: {
        street?: string;
        city?: string;
        district?: string | null;
        postalCode?: string | null;
        latitude?: number;
        longitude?: number;
      };
    },
  ) {
    const existing = await prisma.business.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
    if (!existing) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);

    if (data.categoryId) {
      const cat = await prisma.businessCategory.findUnique({ where: { id: data.categoryId } });
      if (!cat) throw new AppError('Kategori bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    // İsim değişirse slug'ı yeniden üret — eski slug'la gelen linkler kırılır,
    // o yüzden SADECE isim gerçekten değiştiyse dokunuyoruz.
    const slug =
      data.name && data.name !== existing.name
        ? await generateUniqueSlug(
            data.name,
            async (s) =>
              (await prisma.business.findFirst({
                where: { slug: s, id: { not: id } },
                select: { id: true },
              })) !== null,
          )
        : undefined;

    const business = await prisma.business.update({
      where: { id },
      data: {
        ...(data.isVerified !== undefined && { isVerified: data.isVerified }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.isApproved !== undefined && { isApproved: data.isApproved }),
        ...(data.name !== undefined && { name: data.name }),
        ...(slug !== undefined && { slug }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.email !== undefined && { email: data.email }),
        ...(data.website !== undefined && { website: data.website }),
        ...(data.googleReviewUrl !== undefined && { googleReviewUrl: data.googleReviewUrl }),
        ...(data.address && {
          address: {
            upsert: {
              update: {
                ...(data.address.street !== undefined && { street: data.address.street }),
                ...(data.address.city !== undefined && { city: data.address.city }),
                ...(data.address.district !== undefined && { district: data.address.district }),
                ...(data.address.postalCode !== undefined && { postalCode: data.address.postalCode }),
                ...(data.address.latitude !== undefined && { latitude: data.address.latitude }),
                ...(data.address.longitude !== undefined && { longitude: data.address.longitude }),
              },
              create: {
                street: data.address.street ?? '',
                city: data.address.city ?? '',
                district: data.address.district ?? null,
                postalCode: data.address.postalCode ?? null,
                latitude: data.address.latitude ?? 0,
                longitude: data.address.longitude ?? 0,
              },
            },
          },
        }),
      },
      include: { address: true, category: { select: { id: true, name: true } } },
    });
    return business;
  }

  /**
   * İşletmeyi kalıcı sil. appointments → business FK'i RESTRICT olduğu için önce
   * randevular silinir; kalan alt kayıtlar (hizmet, personel, abonelik, görsel...)
   * Cascade ile gider. Sahibi (User) silinmez.
   */
  async deleteBusiness(id: string) {
    const biz = await prisma.business.findUnique({ where: { id }, select: { id: true } });
    if (!biz) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    await prisma.$transaction([
      prisma.appointment.deleteMany({ where: { businessId: id } }),
      prisma.business.delete({ where: { id } }),
    ]);
  }

  /**
   * Kullanıcıyı güvenli sil: önce sahip olduğu işletme (Business.owner FK kısıtı),
   * sonra kullanıcı. Müşteri randevularında customerId SetNull olur. Silme sonrası
   * email + telefon (unique) serbest kalır → aynı bilgilerle tekrar kayıt olunabilir.
   */
  async deleteUser(id: string) {
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, ownedBusiness: { select: { id: true } } },
    });
    if (!user) throw new AppError('Kullanıcı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (user.role === UserRole.ADMIN) {
      throw new AppError('Admin kullanıcı silinemez', 400, ErrorCodes.BAD_REQUEST);
    }
    await prisma.$transaction(async (tx) => {
      if (user.ownedBusiness) {
        // appointments RESTRICT → önce randevular, sonra işletme (gerisi Cascade).
        await tx.appointment.deleteMany({ where: { businessId: user.ownedBusiness.id } });
        await tx.business.delete({ where: { id: user.ownedBusiness.id } });
      }
      await tx.user.delete({ where: { id } });
    });
  }

  async listUsers(query: {
    page?: number;
    limit?: number;
    search?: string;
    role?: UserRole;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {};
    if (query.role) where.role = query.role;
    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { firstName: { contains: query.search, mode: 'insensitive' } },
        { lastName: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          avatarUrl: true,
          role: true,
          isVerified: true,
          isActive: true,
          createdAt: true,
        },
      }),
      prisma.user.count({ where }),
    ]);

    return { items, total, page, limit, hasNext: skip + items.length < total };
  }

  async updateUser(
    id: string,
    data: {
      isActive?: boolean;
      role?: UserRole;
      firstName?: string;
      lastName?: string;
      email?: string;
      newPassword?: string;
    },
  ) {
    const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
    if (!user) throw new AppError('Kullanıcı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    // Başka bir ADMIN'in rolü/hesabı bu endpoint'ten değiştirilemez (kilitleme koruması)
    if (user.role === UserRole.ADMIN && (data.role !== undefined || data.isActive === false)) {
      throw new AppError('Admin kullanıcının rolü/aktifliği değiştirilemez', 400, ErrorCodes.BAD_REQUEST);
    }

    if (data.email) {
      const emailTaken = await prisma.user.findFirst({
        where: { email: data.email.toLowerCase(), id: { not: id } },
        select: { id: true },
      });
      if (emailTaken) throw new AppError('Bu e-posta başka bir kullanıcıda kayıtlı', 400, ErrorCodes.BAD_REQUEST);
    }

    const passwordHash = data.newPassword ? await hashPassword(data.newPassword) : undefined;

    return prisma.user.update({
      where: { id },
      data: {
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.role !== undefined && { role: data.role }),
        ...(data.firstName !== undefined && { firstName: data.firstName }),
        ...(data.lastName !== undefined && { lastName: data.lastName }),
        ...(data.email !== undefined && { email: data.email.toLowerCase() }),
        ...(passwordHash && { passwordHash, mustChangePassword: false, refreshToken: null }),
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isActive: true,
      },
    });
  }

  async sendPasswordResetEmail(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError('Kullanıcı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    await authService.forgotPassword(user.email);
    return { message: 'Şifre sıfırlama e-postası gönderildi' };
  }

  // ─── Yorum moderasyonu ──────────────────────────────────────────────────────
  async listReviews(query: {
    page?: number;
    limit?: number;
    search?: string;
    rating?: number;
    businessId?: string;
    hidden?: boolean;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ReviewWhereInput = {};
    if (query.rating) where.rating = query.rating;
    if (query.businessId) where.businessId = query.businessId;
    if (query.hidden !== undefined) where.isVisible = !query.hidden;
    if (query.search) {
      where.OR = [
        { comment: { contains: query.search, mode: 'insensitive' } },
        { business: { name: { contains: query.search, mode: 'insensitive' } } },
        { customer: { firstName: { contains: query.search, mode: 'insensitive' } } },
        { customer: { lastName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.review.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          business: { select: { id: true, name: true, slug: true } },
          customer: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      }),
      prisma.review.count({ where }),
    ]);

    return { items, total, page, limit, hasNext: skip + items.length < total };
  }

  /** avgRating + reviewCount'u güncel görünür yorumlardan yeniden hesapla. */
  private async recomputeBusinessRating(tx: Prisma.TransactionClient, businessId: string) {
    const aggregate = await tx.review.aggregate({
      where: { businessId, isVisible: true },
      _avg: { rating: true },
      _count: { id: true },
    });
    await tx.business.update({
      where: { id: businessId },
      data: {
        avgRating: aggregate._avg.rating ?? 0,
        reviewCount: aggregate._count.id,
      },
    });
  }

  /** Yorumu gizle/göster (soft moderasyon) — işletme puanı yeniden hesaplanır. */
  async setReviewVisibility(id: string, isVisible: boolean) {
    const review = await prisma.review.findUnique({ where: { id }, select: { businessId: true } });
    if (!review) throw new AppError('Yorum bulunamadı', 404, ErrorCodes.NOT_FOUND);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.review.update({ where: { id }, data: { isVisible } });
      await this.recomputeBusinessRating(tx, review.businessId);
      return updated;
    });
  }

  /** Yorumu kalıcı sil — işletme puanı yeniden hesaplanır. */
  async deleteReview(id: string) {
    const review = await prisma.review.findUnique({ where: { id }, select: { businessId: true } });
    if (!review) throw new AppError('Yorum bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await prisma.$transaction(async (tx) => {
      await tx.review.delete({ where: { id } });
      await this.recomputeBusinessRating(tx, review.businessId);
    });
  }

  // ─── Abonelik (admin) ───────────────────────────────────────────────────────
  /** Bitiş tarihini elle ayarla (uzat/kısalt). Status EXPIRED ise ve tarih ileri alındıysa ACTIVE'e çek. */
  async setSubscriptionEndDate(businessId: string, endDate: Date) {
    const sub = await prisma.subscription.findUnique({ where: { businessId } });
    if (!sub) throw new AppError('Abonelik bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const now = new Date();
    return prisma.subscription.update({
      where: { businessId },
      data: {
        endDate,
        ...(sub.status === 'EXPIRED' && endDate > now && { status: 'ACTIVE' }),
      },
    });
  }

  // ─── Randevu (admin) ────────────────────────────────────────────────────────
  /** Admin randevu durumu değiştirir (iptal/onay/tamamlandı/gelmedi). */
  async updateAppointmentStatus(id: string, status: AppointmentStatus) {
    const appt = await prisma.appointment.findUnique({ where: { id }, select: { id: true } });
    if (!appt) throw new AppError('Randevu bulunamadı', 404, ErrorCodes.NOT_FOUND);
    return prisma.appointment.update({
      where: { id },
      data: { status },
      include: {
        customer: { select: { firstName: true, lastName: true } },
        business: { select: { name: true } },
      },
    });
  }

  async listAppointments(query: {
    page?: number;
    limit?: number;
    status?: AppointmentStatus;
    businessId?: string;
    from?: string;
    to?: string;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.AppointmentWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.businessId) where.businessId = query.businessId;
    if (query.from || query.to) {
      where.startTime = {};
      if (query.from) where.startTime.gte = new Date(query.from);
      if (query.to) where.startTime.lte = new Date(`${query.to}T23:59:59.999`);
    }

    const [items, total] = await Promise.all([
      prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { startTime: 'desc' },
        include: {
          customer: { select: { firstName: true, lastName: true, email: true } },
          business: { select: { id: true, name: true } },
          service: { select: { name: true } },
          staff: { select: { firstName: true, lastName: true } },
        },
      }),
      prisma.appointment.count({ where }),
    ]);

    return {
      items: items.map((a) => ({
        ...a,
        totalPrice: decimalToNumber(a.totalPrice),
      })),
      total,
      page,
      limit,
      hasNext: skip + items.length < total,
    };
  }

  async listCategories() {
    return prisma.businessCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        children: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { businesses: true } },
      },
      where: { parentId: null },
    });
  }

  async createCategory(data: {
    name: string;
    slug: string;
    iconUrl?: string;
    parentId?: string;
    sortOrder?: number;
  }) {
    return prisma.businessCategory.create({ data });
  }

  async updateCategory(
    id: string,
    data: { name?: string; slug?: string; iconUrl?: string | null; isActive?: boolean; sortOrder?: number },
  ) {
    return prisma.businessCategory.update({ where: { id }, data });
  }

  async createBusiness(data: {
    ownerFirstName: string;
    ownerLastName: string;
    ownerEmail: string;
    ownerPhone?: string;
    name: string;
    description?: string;
    categoryId: string;
    phone: string;
    email?: string;
    website?: string;
    googlePlaceId?: string;
    address: {
      street: string;
      city: string;
      district?: string;
      latitude: number;
      longitude: number;
      postalCode?: string;
    };
  }) {
    const category = await prisma.businessCategory.findUnique({
      where: { id: data.categoryId, isActive: true },
    });
    if (!category) {
      throw new AppError('Geçersiz kategori', 400, ErrorCodes.BAD_REQUEST);
    }

    const existingOwner = await prisma.user.findUnique({ where: { email: data.ownerEmail } });
    const ownerPhone = data.ownerPhone?.trim();

    if (!existingOwner) {
      if (!ownerPhone) {
        throw new AppError(
          'Yeni isletme sahibi icin telefon numarasi zorunludur',
          400,
          ErrorCodes.BAD_REQUEST,
        );
      }
      // Telefon başka bir kullanıcıda var mı? Prisma unique constraint öncesi kontrol.
      // Yoksa 500 INTERNAL_ERROR atıyordu — şimdi anlaşılır 409 mesaj döner.
      const phoneConflict = await prisma.user.findUnique({
        where: { phone: ownerPhone },
        select: { id: true, email: true },
      });
      if (phoneConflict) {
        throw new AppError(
          `Bu telefon (${ownerPhone}) baska bir kullaniciya ait: ${phoneConflict.email}. Farkli telefon kullanin veya o e-postayla kayit yapin.`,
          409,
          ErrorCodes.CONFLICT,
        );
      }
    }

    return prisma.$transaction(async (tx) => {
      let owner = existingOwner;

      if (!owner) {
        const newOwnerPhone = ownerPhone as string;
        const tempPassword = randomBytes(12).toString('base64url');
        const hashed = await hashPassword(tempPassword);
        owner = await tx.user.create({
          data: {
            email: data.ownerEmail,
            firstName: data.ownerFirstName,
            lastName: data.ownerLastName,
            phone: newOwnerPhone,
            role: UserRole.BUSINESS_OWNER,
            passwordHash: hashed,
            isVerified: true,
            isActive: true,
            mustChangePassword: true,
          },
        });
        await sendSMSOrThrow(newOwnerPhone, businessOwnerCredentialsSMS(tempPassword));
      } else {
        const existing = await tx.business.findFirst({ where: { ownerId: owner.id } });
        if (existing) {
          throw new AppError(
            'Bu e-posta adresine ait bir işletme zaten var',
            409,
            ErrorCodes.CONFLICT,
          );
        }
        if (owner.role !== UserRole.BUSINESS_OWNER) {
          owner = await tx.user.update({
            where: { id: owner.id },
            data: { role: UserRole.BUSINESS_OWNER },
          });
        }
      }

      const slug = await generateUniqueSlug(data.name, (s) =>
        tx.business.findUnique({ where: { slug: s } }).then(Boolean),
      );

      const business = await tx.business.create({
        data: {
          ownerId: owner.id,
          name: data.name,
          slug,
          description: data.description,
          categoryId: data.categoryId,
          phone: data.phone,
          email: data.email,
          website: data.website,
          isActive: true,
          isVerified: false,
          address: {
            create: {
              street: data.address.street,
              city: data.address.city,
              district: data.address.district,
              latitude: data.address.latitude,
              longitude: data.address.longitude,
              postalCode: data.address.postalCode,
            },
          },
        },
        include: {
          owner: { select: { id: true, firstName: true, lastName: true, email: true } },
          category: { select: { id: true, name: true } },
          address: true,
        },
      });

      await tx.staff.create({
        data: {
          businessId: business.id,
          userId: owner.id,
          firstName: owner.firstName,
          lastName: owner.lastName,
          isActive: true,
          color: '#6C47FF',
        },
      });

      return business;
    });
  }

  async deleteCategory(id: string) {
    const count = await prisma.business.count({ where: { categoryId: id } });
    if (count > 0) {
      throw new AppError(
        'Bu kategoriye bağlı işletmeler var, silinemez',
        409,
        ErrorCodes.CONFLICT,
      );
    }
    await prisma.businessCategory.delete({ where: { id } });
  }
}

export const adminService = new AdminService();
