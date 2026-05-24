import { prisma } from '@appointly/database';
import { AppointmentStatus, Prisma, UserRole } from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { authService } from '../auth/auth.service.js';

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

export class AdminService {
  async getDashboard() {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      newUsersThisWeek,
      totalBusinesses,
      pendingBusinesses,
      appointmentsThisMonth,
      appointmentsLastMonth,
      recentBusinesses,
      usersByDay,
      businessesByCategory,
      appointmentsLast7Days,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
      prisma.business.count(),
      prisma.business.count({ where: { isVerified: false, isActive: true } }),
      prisma.appointment.count({
        where: {
          createdAt: { gte: monthStart },
          status: { notIn: [AppointmentStatus.CANCELLED_BY_CUSTOMER, AppointmentStatus.CANCELLED_BY_BUSINESS] },
        },
      }),
      prisma.appointment.count({
        where: {
          createdAt: { gte: lastMonthStart, lte: lastMonthEnd },
          status: { notIn: [AppointmentStatus.CANCELLED_BY_CUSTOMER, AppointmentStatus.CANCELLED_BY_BUSINESS] },
        },
      }),
      prisma.business.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          owner: { select: { firstName: true, lastName: true, email: true } },
          category: { select: { name: true } },
        },
      }),
      prisma.$queryRaw<{ day: Date; count: bigint }[]>`
        SELECT DATE(created_at) as day, COUNT(*)::bigint as count
        FROM users
        WHERE created_at >= ${thirtyDaysAgo}
        GROUP BY DATE(created_at)
        ORDER BY day ASC
      `,
      prisma.businessCategory.findMany({
        where: { isActive: true, parentId: null },
        include: { _count: { select: { businesses: true } } },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.$queryRaw<{ day: Date; count: bigint }[]>`
        SELECT DATE(created_at) as day, COUNT(*)::bigint as count
        FROM appointments
        WHERE created_at >= ${new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)}
        GROUP BY DATE(created_at)
        ORDER BY day ASC
      `,
    ]);

    const monthChange =
      appointmentsLastMonth > 0
        ? Math.round(((appointmentsThisMonth - appointmentsLastMonth) / appointmentsLastMonth) * 100)
        : appointmentsThisMonth > 0
          ? 100
          : 0;

    return {
      metrics: {
        totalUsers,
        newUsersThisWeek,
        totalBusinesses,
        pendingBusinesses,
        appointmentsThisMonth,
        appointmentsMonthChangePercent: monthChange,
        platformRevenue: 0,
      },
      charts: {
        userRegistrations: usersByDay.map((r) => ({
          date: r.day,
          count: Number(r.count),
        })),
        businessesByCategory: businessesByCategory.map((c) => ({
          name: c.name,
          value: c._count.businesses,
        })),
        appointmentsLast7Days: appointmentsLast7Days.map((r) => ({
          date: r.day,
          count: Number(r.count),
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

    if (query.status === 'pending') {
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
    data: { isVerified?: boolean; isActive?: boolean },
  ) {
    const business = await prisma.business.update({
      where: { id },
      data: {
        ...(data.isVerified !== undefined && { isVerified: data.isVerified }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
    });
    return business;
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

  async updateUser(id: string, data: { isActive?: boolean }) {
    return prisma.user.update({
      where: { id },
      data: { ...(data.isActive !== undefined && { isActive: data.isActive }) },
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
