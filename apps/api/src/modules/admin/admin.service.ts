import { randomBytes } from 'crypto';
import { prisma } from '@appointly/database';
import {
  AbuseReportStatus,
  AdminAuditTargetType,
  MessageChannel,
  MessageDeliveryStatus,
  NotificationType,
  PaymentStatus,
  SubscriptionPlan,
  SubscriptionStatus,
  SubscriptionSource,
  SupportTicketStatus,
  UserRole,
} from '@prisma/client';
import type { AppointmentStatus, PaymentMethod, Prisma, SupportTicketPriority } from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { anonymizeBusinessRecords, anonymizeUserAccount } from '../../lib/account-deletion.js';
import { authService } from '../auth/auth.service.js';
import { hashPassword } from '../../utils/hash.js';
import { generateUniqueSlug } from '../../utils/slug.js';
import {
  addressSnapshot,
  businessProfileSnapshot,
  recordBusinessChange,
} from '../../lib/business-audit.js';
import { businessOwnerCredentialsSMS, sendSMSOrThrow } from '../../utils/sms.service.js';
import { notificationsService } from '../notifications/notifications.service.js';
import { sendAnonymousPushNotification } from '../../utils/push.service.js';
import {
  calculateAdjustedEndDate,
  calculateGrantPeriod,
  subscriptionPlanForMonths,
} from './manual-subscription.js';

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function toNullableDate(date: Date | null | undefined) {
  return date ?? null;
}

export class AdminService {
  /**
   * Isletmeye ait RESTRICT baglantili kayitlari cocuktan ebeveyne dogru siler.
   * Diger isletme alt kayitlari Business silinince veritabani tarafinda Cascade
   * ile temizlenir.
   */
  private buildBusinessListWhere(
    query: {
      search?: string;
      status?: string;
      categoryId?: string;
      city?: string;
      subscriptionStatus?: string;
    },
    options?: {
      allowTrialing?: boolean;
    },
  ) {
    const where: Prisma.BusinessWhereInput = {};
    const allowTrialing = options?.allowTrialing ?? true;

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

    if (query.subscriptionStatus === 'trialing') {
      if (allowTrialing) {
        where.subscription = { status: SubscriptionStatus.TRIALING };
      }
    } else if (query.subscriptionStatus === 'active') {
      where.subscription = { status: SubscriptionStatus.ACTIVE };
    } else if (query.subscriptionStatus === 'cancelled') {
      where.subscription = { status: SubscriptionStatus.CANCELLED };
    } else if (query.subscriptionStatus === 'expired') {
      where.subscription = { status: SubscriptionStatus.EXPIRED };
    } else if (query.subscriptionStatus === 'none') {
      where.subscription = null;
    }

    return where;
  }

  private buildSetupChecklist(input: {
    hasAddress: boolean;
    hoursCount: number;
    serviceCount: number;
    staffCount: number;
    hasSubscription: boolean;
    isApproved: boolean;
    isVerified: boolean;
  }) {
    const items = [
      { key: 'address', label: 'Adres', complete: input.hasAddress },
      { key: 'hours', label: 'Çalışma saatleri', complete: input.hoursCount > 0 },
      { key: 'services', label: 'Hizmetler', complete: input.serviceCount > 0 },
      { key: 'staff', label: 'Personel', complete: input.staffCount > 0 },
      { key: 'subscription', label: 'Abonelik', complete: input.hasSubscription },
      { key: 'approved', label: 'Yayın onayı', complete: input.isApproved },
      { key: 'verified', label: 'Doğrulama', complete: input.isVerified },
    ];
    const completed = items.filter((item) => item.complete).length;
    return {
      items,
      completed,
      total: items.length,
      ratio: items.length > 0 ? completed / items.length : 0,
      status:
        completed === items.length
          ? 'complete'
          : completed >= Math.ceil(items.length / 2)
            ? 'partial'
            : 'incomplete',
    };
  }

  private async recordAuditLog(input: {
    actorAdminId?: string | null;
    targetType: AdminAuditTargetType;
    targetId: string;
    action: string;
    targetLabel?: string | null;
    businessId?: string | null;
    supportTicketId?: string | null;
    metadata?: Prisma.InputJsonValue;
  }) {
    return prisma.adminAuditLog.create({
      data: {
        actorAdminId: input.actorAdminId ?? null,
        targetType: input.targetType,
        targetId: input.targetId,
        action: input.action,
        targetLabel: input.targetLabel ?? null,
        businessId: input.businessId ?? null,
        supportTicketId: input.supportTicketId ?? null,
        metadata: input.metadata,
      },
    });
  }

  private serializeSubscription(
    subscription: {
      id: string;
      plan: SubscriptionPlan;
      status: SubscriptionStatus;
      startDate: Date;
      endDate: Date;
      price: Prisma.Decimal | number;
      isRecurring: boolean;
      cancelledAt: Date | null;
      trialStartDate: Date | null;
      trialEndDate: Date | null;
      nextChargeAt: Date | null;
      renewalLockedUntil: Date | null;
      payments?: Array<{
        id: string;
        amount: Prisma.Decimal | number;
        refundAmount: Prisma.Decimal | number | null;
        method: PaymentMethod;
        status: PaymentStatus;
        paidAt: Date | null;
        refundedAt: Date | null;
        failureReason: string | null;
      }>;
    } | null,
  ) {
    if (!subscription) return null;
    return {
      ...subscription,
      price: decimalToNumber(subscription.price),
      cancelledAt: toNullableDate(subscription.cancelledAt),
      trialStartDate: toNullableDate(subscription.trialStartDate),
      trialEndDate: toNullableDate(subscription.trialEndDate),
      nextChargeAt: toNullableDate(subscription.nextChargeAt),
      renewalLockedUntil: toNullableDate(subscription.renewalLockedUntil),
      payments: (subscription.payments ?? []).map((payment) => ({
        ...payment,
        amount: decimalToNumber(payment.amount),
        refundAmount: payment.refundAmount === null ? null : decimalToNumber(payment.refundAmount),
        paidAt: toNullableDate(payment.paidAt),
        refundedAt: toNullableDate(payment.refundedAt),
      })),
    };
  }

  async getDashboard() {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const failedPaymentsSince = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    try {
      const [
        totalBusinesses,
        activeBusinesses,
        expiredBusinesses,
        noSubscriptionBusinesses,
        trialingBusinesses,
        expiringIn7Days,
        revenueThisMonth,
        revenueTotal,
        newBusinessesThisWeek,
        failedPayments14d,
        openSupportTickets,
        openAbuseReports,
        broadcasts7d,
        recentBusinesses,
        businessesByCategory,
        revenueByDay,
      ] = await Promise.all([
        prisma.business.count(),
        prisma.business.count({ where: { isActive: true, subscription: { status: SubscriptionStatus.ACTIVE } } }),
        prisma.business.count({ where: { subscription: { status: SubscriptionStatus.EXPIRED } } }),
        prisma.business.count({ where: { subscription: null } }),
        prisma.subscription.count({ where: { status: SubscriptionStatus.TRIALING } }),
        prisma.subscription.count({
          where: {
            status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.CANCELLED] },
            endDate: { gte: now, lte: in7Days },
          },
        }),
        prisma.payment.aggregate({
          where: { status: PaymentStatus.SUCCESS, createdAt: { gte: monthStart } },
          _sum: { amount: true },
        }),
        prisma.payment.aggregate({
          where: { status: PaymentStatus.SUCCESS },
          _sum: { amount: true },
        }),
        prisma.business.count({ where: { createdAt: { gte: weekAgo } } }),
        prisma.payment.count({
          where: { status: PaymentStatus.FAILED, createdAt: { gte: failedPaymentsSince } },
        }),
        prisma.supportTicket.count({
          where: { status: { in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS] } },
        }),
        prisma.abuseReport.count({
          where: { status: { in: [AbuseReportStatus.OPEN, AbuseReportStatus.REVIEWING] } },
        }),
        prisma.messageLog.count({
          where: {
            channel: MessageChannel.IN_APP,
            createdAt: { gte: weekAgo },
            metadata: { path: ['kind'], equals: 'admin-broadcast' },
          },
        }),
        prisma.business.findMany({
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            owner: { select: { firstName: true, lastName: true, email: true } },
            category: { select: { name: true } },
            subscription: { select: { status: true, endDate: true, trialEndDate: true } },
            _count: { select: { services: true, staff: true, supportTickets: true } },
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
          trialingBusinesses,
          expiringIn7Days,
          newBusinessesThisWeek,
          failedPayments14d,
          openSupportTickets,
          openAbuseReports,
          broadcasts7d,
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
          trialEndDate: b.subscription?.trialEndDate ?? null,
          serviceCount: b._count.services,
          staffCount: b._count.staff,
          supportTicketCount: b._count.supportTickets,
        })),
      };
    } catch (error) {
      console.warn('[admin.getDashboard] Falling back to legacy-safe query set.', error);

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
        prisma.business.count({ where: { isActive: true, subscription: { status: SubscriptionStatus.ACTIVE } } }),
        prisma.business.count({ where: { subscription: { status: SubscriptionStatus.EXPIRED } } }),
        prisma.business.count({ where: { subscription: null } }),
        prisma.subscription.count({
          where: {
            status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.CANCELLED] },
            endDate: { gte: now, lte: in7Days },
          },
        }),
        prisma.payment.aggregate({
          where: { status: PaymentStatus.SUCCESS, createdAt: { gte: monthStart } },
          _sum: { amount: true },
        }),
        prisma.payment.aggregate({
          where: { status: PaymentStatus.SUCCESS },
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
            _count: { select: { services: true, staff: true } },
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
          trialingBusinesses: 0,
          expiringIn7Days,
          newBusinessesThisWeek,
          failedPayments14d: 0,
          openSupportTickets: 0,
          openAbuseReports: 0,
          broadcasts7d: 0,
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
          trialEndDate: null,
          serviceCount: b._count.services,
          staffCount: b._count.staff,
          supportTicketCount: 0,
        })),
      };
    }
  }

  async listBusinesses(query: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    categoryId?: string;
    city?: string;
    subscriptionStatus?: string;
    setupStatus?: string;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const where = this.buildBusinessListWhere(query);
    let total = 0;
    let rawItemCount = 0;
    let serializedItems: Array<{
      id: string;
      name: string;
      slug: string;
      avatarUrl: string | null;
      isVerified: boolean;
      isActive: boolean;
      isApproved: boolean;
      avgRating: number;
      reviewCount: number;
      city: string | null;
      category: { id: string; name: string };
      owner: { id: string; firstName: string; lastName: string; email: string };
      appointmentCount: number;
      serviceCount: number;
      staffCount: number;
      supportTicketCount: number;
      createdAt: Date;
      subscription: { status: SubscriptionStatus; endDate: Date; trialEndDate?: Date | null } | null;
      setup: ReturnType<AdminService['buildSetupChecklist']>;
    }> = [];

    try {
      const [items, totalCount] = await Promise.all([
        prisma.business.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            owner: { select: { id: true, firstName: true, lastName: true, email: true } },
            category: { select: { id: true, name: true } },
            address: { select: { city: true } },
            subscription: {
              select: {
                status: true,
                endDate: true,
                trialEndDate: true,
              },
            },
            hours: { select: { id: true }, take: 1 },
            _count: { select: { appointments: true, services: true, staff: true, supportTickets: true } },
          },
        }),
        prisma.business.count({ where }),
      ]);

      total = totalCount;
      rawItemCount = items.length;
      serializedItems = items.map((b) => {
        const setup = this.buildSetupChecklist({
          hasAddress: Boolean(b.address),
          hoursCount: b.hours.length,
          serviceCount: b._count.services,
          staffCount: b._count.staff,
          hasSubscription: Boolean(b.subscription),
          isApproved: b.isApproved,
          isVerified: b.isVerified,
        });
        return {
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
          serviceCount: b._count.services,
          staffCount: b._count.staff,
          supportTicketCount: b._count.supportTickets,
          createdAt: b.createdAt,
          subscription: b.subscription,
          setup,
        };
      });
    } catch (error) {
      console.warn('[admin.listBusinesses] Falling back to legacy-safe query set.', error);

      const legacyWhere = this.buildBusinessListWhere(query, { allowTrialing: false });
      const [items, totalCount] = await Promise.all([
        prisma.business.findMany({
          where: legacyWhere,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            owner: { select: { id: true, firstName: true, lastName: true, email: true } },
            category: { select: { id: true, name: true } },
            address: { select: { city: true } },
            subscription: {
              select: {
                status: true,
                endDate: true,
              },
            },
            _count: { select: { appointments: true, services: true, staff: true } },
          },
        }),
        prisma.business.count({ where: legacyWhere }),
      ]);

      total = totalCount;
      rawItemCount = items.length;
      serializedItems = items.map((b) => {
        const setup = this.buildSetupChecklist({
          hasAddress: Boolean(b.address),
          hoursCount: 0,
          serviceCount: b._count.services,
          staffCount: b._count.staff,
          hasSubscription: Boolean(b.subscription),
          isApproved: b.isApproved,
          isVerified: b.isVerified,
        });
        return {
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
          serviceCount: b._count.services,
          staffCount: b._count.staff,
          supportTicketCount: 0,
          createdAt: b.createdAt,
          subscription: b.subscription,
          setup,
        };
      });
    }

    const filteredItems =
      query.setupStatus && query.setupStatus !== ''
        ? serializedItems.filter((item) => item.setup.status === query.setupStatus)
        : serializedItems;

    return {
      items: filteredItems,
      total: query.setupStatus ? filteredItems.length : total,
      page,
      limit,
      hasNext: query.setupStatus ? false : skip + rawItemCount < total,
    };
  }

  async getBusiness(id: string) {
    let business: any;
    try {
      business = await prisma.business.findUnique({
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
          subscription: {
            include: {
              payments: {
                take: 10,
                orderBy: { createdAt: 'desc' },
              },
            },
          },
          supportTickets: {
            take: 10,
            orderBy: { createdAt: 'desc' },
            include: {
              reporterUser: { select: { firstName: true, lastName: true, email: true } },
              assigneeAdmin: { select: { firstName: true, lastName: true, email: true } },
            },
          },
          adminNotes: {
            take: 10,
            orderBy: { createdAt: 'desc' },
            include: {
              author: { select: { firstName: true, lastName: true, email: true } },
            },
          },
          auditLogs: {
            take: 20,
            orderBy: { createdAt: 'desc' },
            include: {
              actorAdmin: { select: { firstName: true, lastName: true, email: true } },
            },
          },
          messageLogs: {
            take: 20,
            orderBy: { createdAt: 'desc' },
            include: {
              createdByAdmin: { select: { firstName: true, lastName: true, email: true } },
              recipientUser: { select: { firstName: true, lastName: true, email: true } },
            },
          },
          abuseReports: {
            take: 10,
            orderBy: { createdAt: 'desc' },
            include: {
              reporterUser: { select: { firstName: true, lastName: true, email: true } },
              reviewedByAdmin: { select: { firstName: true, lastName: true, email: true } },
            },
          },
        },
      });
    } catch (error) {
      console.warn('[admin.getBusiness] Falling back to legacy-safe detail query.', error);
      business = await prisma.business.findUnique({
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
          subscription: {
            select: {
              id: true,
              plan: true,
              status: true,
              startDate: true,
              endDate: true,
              price: true,
              isRecurring: true,
              cancelledAt: true,
              payments: {
                take: 10,
                orderBy: { createdAt: 'desc' },
                select: {
                  id: true,
                  amount: true,
                  method: true,
                  status: true,
                  paidAt: true,
                },
              },
            },
          },
        },
      });
      if (business) {
        business.supportTickets = [];
        business.adminNotes = [];
        business.auditLogs = [];
        business.messageLogs = [];
        business.abuseReports = [];
        if (business.subscription) {
          business.subscription.trialStartDate = null;
          business.subscription.trialEndDate = null;
          business.subscription.nextChargeAt = null;
          business.subscription.renewalLockedUntil = null;
          business.subscription.payments = (business.subscription.payments ?? []).map((payment: any) => ({
            ...payment,
            refundAmount: null,
            refundedAt: null,
            failureReason: null,
          }));
        }
      }
    }

    if (!business) {
      throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const setup = this.buildSetupChecklist({
      hasAddress: Boolean(business.address),
      hoursCount: business.hours.length,
      serviceCount: business.services.length,
      staffCount: business.staff.length,
      hasSubscription: Boolean(business.subscription),
      isApproved: business.isApproved,
      isVerified: business.isVerified,
    });

    return {
      ...business,
      services: business.services.map((s: (typeof business.services)[number]) => ({
        ...s,
        price: decimalToNumber(s.price),
      })),
      subscription: this.serializeSubscription(business.subscription),
      supportTickets: (business.supportTickets ?? []).map((ticket: any) => ({
        ...ticket,
        resolvedAt: toNullableDate(ticket.resolvedAt),
      })),
      adminNotes: business.adminNotes ?? [],
      auditLogs: (business.auditLogs ?? []).map((log: any) => ({
        ...log,
        createdAt: log.createdAt,
      })),
      messageLogs: (business.messageLogs ?? []).map((log: any) => ({
        ...log,
        sentAt: toNullableDate(log.sentAt),
      })),
      abuseReports: business.abuseReports ?? [],
      setup,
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
    actorAdminId?: string,
  ) {
    // Tam satir + adres: isletme denetim kaydina "once" olarak girer.
    const existing = await prisma.business.findUnique({
      where: { id },
      include: { address: true },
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
    await this.recordAuditLog({
      actorAdminId,
      targetType: AdminAuditTargetType.BUSINESS,
      targetId: id,
      targetLabel: business.name,
      businessId: id,
      action: 'business.updated',
      metadata: {
        changedFields: Object.keys(data),
      },
    });

    // Isletmenin kendi gecmisine de ADMIN rozetiyle dusur: sahip/destek
    // "bunu kim degistirdi" sorusunu tek listede gorsun.
    const { address: _ignoredAddress, ...profileData } = data;
    const sentKeys = Object.keys(profileData).filter(
      (k) => (profileData as Record<string, unknown>)[k] !== undefined,
    );
    if (sentKeys.length > 0) {
      await recordBusinessChange({
        businessId: id,
        actor: { userId: actorAdminId ?? null, role: 'ADMIN' },
        action: 'business.update',
        entityType: 'business',
        entityId: id,
        entityLabel: business.name,
        before: businessProfileSnapshot(existing as unknown as Record<string, unknown>, sentKeys),
        after: businessProfileSnapshot(business as unknown as Record<string, unknown>, sentKeys),
      });
    }
    if (data.address) {
      await recordBusinessChange({
        businessId: id,
        actor: { userId: actorAdminId ?? null, role: 'ADMIN' },
        action: existing.address ? 'address.update' : 'address.create',
        entityType: 'address',
        entityId: id,
        before: addressSnapshot(existing.address),
        after: addressSnapshot(business.address),
      });
    }
    return business;
  }

  /**
   * İşletmeyi kalıcı sil. RESTRICT bağlı paket ve randevu kayıtları önce
   * temizlenir; kalan alt kayıtlar Cascade ile gider. Sahibi (User) silinmez.
   */
  async deleteBusiness(id: string) {
    const biz = await prisma.business.findUnique({ where: { id }, select: { id: true } });
    if (!biz) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    try {
      // Silme degil anonimlestirme: `package_ledger_entries` uzerindeki
      // append-only tetikleyici paket hareketlerinin silinmesini reddediyor
      // (P0001). Kisisel veriler temizlenir, muhasebe izi korunur.
      await anonymizeBusinessRecords(prisma, id);
    } catch (error) {
      // Tam hata sunucu loguna: AppError'a sarilinca yigin kayboluyor.
      console.error('[silme] islem basarisiz', error);
      // Prisma kodunu mesaja tasi: aksi halde her sorun ayni "Sunucu hatasi"
      // olarak gorunuyor ve sebebi ancak loglardan anlasilabiliyordu.
      // P2003 = yabanci anahtar kisiti, P2028 = islem zaman asimi.
      // Admin ucu: sebebi tam gorunur yap. Prisma'nin bazi hatalarinda `code`
      // bulunmuyor (ornegin gecersiz sorgu), o durumda hata turu ve metni
      // olmadan sorunu bulmak imkansizdi.
      // Mesaj oncelikli: `runSteps` hangi adimda dusuldugunu mesaja yaziyor.
      const err = error as { code?: string; name?: string; message?: string };
      const detail = (err.message ?? '').split('\n').filter(Boolean).slice(-1)[0]
        || [err.code, err.name].filter(Boolean).join(' ')
        || 'bilinmeyen hata';
      throw new AppError(`İşletme silinemedi: ${detail}`, 500, ErrorCodes.INTERNAL_ERROR);
    }
  }

  /**
   * Kullanıcıyı kapat: önce sahip olduğu işletme, sonra kullanıcının kendisi
   * anonimleştirilir. Randevu ve tahsilat kayıtları muhasebe izi olduğu için
   * korunur. İşlem sonrası email + telefon (unique) serbest kalır → aynı
   * bilgilerle tekrar kayıt olunabilir.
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
    try {
      // Silme degil anonimlestirme: `package_ledger_entries` uzerindeki
      // append-only tetikleyici paket hareketlerinin silinmesini reddediyor
      // (P0001). Kisisel veriler temizlenir, muhasebe izi korunur.
      await anonymizeUserAccount(prisma, id, user.ownedBusiness?.id);
    } catch (error) {
      // Tam hata sunucu loguna: AppError'a sarilinca yigin kayboluyor.
      console.error('[silme] islem basarisiz', error);
      // Prisma kodunu mesaja tasi: aksi halde her sorun ayni "Sunucu hatasi"
      // olarak gorunuyor ve sebebi ancak loglardan anlasilabiliyordu.
      // P2003 = yabanci anahtar kisiti, P2028 = islem zaman asimi.
      // Admin ucu: sebebi tam gorunur yap. Prisma'nin bazi hatalarinda `code`
      // bulunmuyor (ornegin gecersiz sorgu), o durumda hata turu ve metni
      // olmadan sorunu bulmak imkansizdi.
      // Mesaj oncelikli: `runSteps` hangi adimda dusuldugunu mesaja yaziyor.
      const err = error as { code?: string; name?: string; message?: string };
      const detail = (err.message ?? '').split('\n').filter(Boolean).slice(-1)[0]
        || [err.code, err.name].filter(Boolean).join(' ')
        || 'bilinmeyen hata';
      throw new AppError(`Kullanıcı silinemedi: ${detail}`, 500, ErrorCodes.INTERNAL_ERROR);
    }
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
  async listPayments(query: {
    page?: number;
    limit?: number;
    status?: PaymentStatus;
    businessId?: string;
    method?: PaymentMethod;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const where: Prisma.PaymentWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.method) where.method = query.method;
    if (query.businessId) where.subscription = { businessId: query.businessId };

    const [items, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          subscription: {
            select: {
              id: true,
              plan: true,
              status: true,
              business: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      }),
      prisma.payment.count({ where }),
    ]);

    return {
      items: items.map((item) => ({
        ...item,
        amount: decimalToNumber(item.amount),
        refundAmount: item.refundAmount === null ? null : decimalToNumber(item.refundAmount),
        refundedAt: toNullableDate(item.refundedAt),
      })),
      total,
      page,
      limit,
      hasNext: skip + items.length < total,
    };
  }

  async refundPayment(paymentId: string, actorAdminId?: string) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        subscription: { include: { business: { select: { id: true, name: true } } } },
      },
    });
    if (!payment) throw new AppError('Odeme bulunamadi', 404, ErrorCodes.NOT_FOUND);
    if (payment.status !== PaymentStatus.SUCCESS) {
      throw new AppError('Sadece basarili odemeler iade edilebilir', 400, ErrorCodes.BAD_REQUEST);
    }
    if (payment.refundedAt) {
      throw new AppError('Odeme zaten iade edilmis', 400, ErrorCodes.BAD_REQUEST);
    }
    if (payment.provider === 'TAMI') {
      throw new AppError('Tami iadeleri sandbox portalinden yonetilmelidir', 422, ErrorCodes.BAD_REQUEST);
    }

    const updated = await prisma.payment.update({
      where: { id: paymentId },
      data: {
        refundAmount: payment.amount,
        refundedAt: new Date(),
        metadata: {
          ...(typeof payment.metadata === 'object' && payment.metadata && !Array.isArray(payment.metadata)
            ? payment.metadata
            : {}),
          refundedByAdmin: actorAdminId ?? null,
        },
      },
    });

    await this.recordAuditLog({
      actorAdminId,
      targetType: AdminAuditTargetType.PAYMENT,
      targetId: paymentId,
      targetLabel: payment.subscription.business.name,
      businessId: payment.subscription.business.id,
      action: 'payment.refunded',
      metadata: { amount: decimalToNumber(payment.amount) },
    });

    return {
      ...updated,
      amount: decimalToNumber(updated.amount),
      refundAmount: updated.refundAmount === null ? null : decimalToNumber(updated.refundAmount),
    };
  }

  async startTrial(
    businessId: string,
    input: { days: number; note?: string | null },
    actorAdminId?: string,
  ) {
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      include: { subscription: true },
    });
    if (!business) throw new AppError('Isletme bulunamadi', 404, ErrorCodes.NOT_FOUND);

    const startDate = new Date();
    const endDate = addDays(startDate, input.days);
    const data = {
      plan: SubscriptionPlan.CUSTOM,
      status: SubscriptionStatus.TRIALING,
      startDate,
      endDate,
      price: 0,
      trialStartDate: startDate,
      trialEndDate: endDate,
      nextChargeAt: endDate,
      renewalLockedUntil: addDays(endDate, -3),
      cancelledAt: null,
      isRecurring: false,
      source: SubscriptionSource.ADMIN_GRANT,
    };

    const subscription = business.subscription
      ? await prisma.subscription.update({ where: { businessId }, data })
      : await prisma.subscription.create({ data: { businessId, ...data } });

    await this.recordAuditLog({
      actorAdminId,
      targetType: AdminAuditTargetType.SUBSCRIPTION,
      targetId: subscription.id,
      targetLabel: business.name,
      businessId,
      action: 'subscription.trial.started',
      metadata: { days: input.days, note: input.note ?? null },
    });

    return this.serializeSubscription(subscription);
  }

  async extendTrial(
    businessId: string,
    input: { days: number; note?: string | null },
    actorAdminId?: string,
  ) {
    const subscription = await prisma.subscription.findUnique({ where: { businessId } });
    if (!subscription) throw new AppError('Abonelik bulunamadi', 404, ErrorCodes.NOT_FOUND);
    if (subscription.status !== SubscriptionStatus.TRIALING) {
      throw new AppError('Sadece deneme abonelikleri uzatilabilir', 400, ErrorCodes.BAD_REQUEST);
    }

    const baseEnd = subscription.trialEndDate ?? subscription.endDate;
    const nextEnd = addDays(baseEnd, input.days);
    const updated = await prisma.subscription.update({
      where: { businessId },
      data: {
        endDate: nextEnd,
        trialEndDate: nextEnd,
        nextChargeAt: nextEnd,
        renewalLockedUntil: addDays(nextEnd, -3),
      },
    });

    await this.recordAuditLog({
      actorAdminId,
      targetType: AdminAuditTargetType.SUBSCRIPTION,
      targetId: updated.id,
      businessId,
      action: 'subscription.trial.extended',
      metadata: { days: input.days, note: input.note ?? null },
    });

    return this.serializeSubscription(updated);
  }

  async endTrial(businessId: string, actorAdminId?: string) {
    const subscription = await prisma.subscription.findUnique({ where: { businessId } });
    if (!subscription) throw new AppError('Abonelik bulunamadi', 404, ErrorCodes.NOT_FOUND);
    if (subscription.status !== SubscriptionStatus.TRIALING) {
      throw new AppError('Isletme deneme surecinde degil', 400, ErrorCodes.BAD_REQUEST);
    }

    const now = new Date();
    const updated = await prisma.subscription.update({
      where: { businessId },
      data: {
        status: SubscriptionStatus.EXPIRED,
        endDate: now,
        trialEndDate: now,
        nextChargeAt: null,
      },
    });
    const deactivated = await prisma.business.update({
      where: { id: businessId },
      data: { isActive: false },
      select: { name: true, isActive: true },
    });
    await this.recordAuditLog({
      actorAdminId,
      targetType: AdminAuditTargetType.SUBSCRIPTION,
      targetId: updated.id,
      businessId,
      action: 'subscription.trial.ended',
    });
    // Isletme pasife dustu; bunu isletme gecmisinde de gorunur kil.
    await recordBusinessChange({
      businessId,
      actor: { userId: actorAdminId ?? null, role: 'ADMIN' },
      action: 'business.update',
      entityType: 'business',
      entityId: businessId,
      entityLabel: deactivated.name,
      before: { isActive: true },
      after: { isActive: deactivated.isActive },
    });
    return this.serializeSubscription(updated);
  }

  async listSupportTickets(query: {
    page?: number;
    limit?: number;
    status?: SupportTicketStatus;
    priority?: SupportTicketPriority;
    businessId?: string;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const where: Prisma.SupportTicketWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.businessId) where.businessId = query.businessId;

    const [items, total] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          business: { select: { id: true, name: true, slug: true } },
          reporterUser: { select: { firstName: true, lastName: true, email: true } },
          assigneeAdmin: { select: { firstName: true, lastName: true, email: true } },
          notes: {
            take: 3,
            orderBy: { createdAt: 'desc' },
            include: { author: { select: { firstName: true, lastName: true } } },
          },
        },
      }),
      prisma.supportTicket.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      hasNext: skip + items.length < total,
    };
  }

  async updateSupportTicket(
    id: string,
    data: {
      status?: SupportTicketStatus;
      priority?: SupportTicketPriority;
      assigneeAdminId?: string | null;
    },
    actorAdminId?: string,
  ) {
    const ticket = await prisma.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw new AppError('Destek kaydi bulunamadi', 404, ErrorCodes.NOT_FOUND);

    const updated = await prisma.supportTicket.update({
      where: { id },
      data: {
        ...(data.status !== undefined && { status: data.status }),
        ...(data.priority !== undefined && { priority: data.priority }),
        ...(data.assigneeAdminId !== undefined && { assigneeAdminId: data.assigneeAdminId }),
        ...(data.status === SupportTicketStatus.RESOLVED || data.status === SupportTicketStatus.CLOSED
          ? { resolvedAt: new Date() }
          : {}),
      },
      include: { business: { select: { name: true } } },
    });

    await this.recordAuditLog({
      actorAdminId,
      targetType: AdminAuditTargetType.SUPPORT_TICKET,
      targetId: id,
      targetLabel: updated.business?.name ?? updated.subject,
      businessId: updated.businessId,
      supportTicketId: id,
      action: 'support-ticket.updated',
      metadata: data,
    });

    return updated;
  }

  async listAbuseReports(query: { status?: AbuseReportStatus; businessId?: string }) {
    const where: Prisma.AbuseReportWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.businessId) where.targetBusinessId = query.businessId;

    return prisma.abuseReport.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        targetBusiness: { select: { id: true, name: true, slug: true } },
        reporterUser: { select: { firstName: true, lastName: true, email: true } },
        reviewedByAdmin: { select: { firstName: true, lastName: true, email: true } },
      },
    });
  }

  async updateAbuseReport(id: string, status: AbuseReportStatus, actorAdminId?: string) {
    const report = await prisma.abuseReport.findUnique({ where: { id } });
    if (!report) throw new AppError('Sikayet kaydi bulunamadi', 404, ErrorCodes.NOT_FOUND);

    const updated = await prisma.abuseReport.update({
      where: { id },
      data: {
        status,
        reviewedAt: new Date(),
        reviewedByAdminId: actorAdminId ?? null,
      },
    });
    await this.recordAuditLog({
      actorAdminId,
      targetType: AdminAuditTargetType.ABUSE_REPORT,
      targetId: id,
      businessId: updated.targetBusinessId,
      action: 'abuse-report.updated',
      metadata: { status },
    });
    return updated;
  }

  async listNotes(query: { businessId?: string; supportTicketId?: string }) {
    return prisma.adminNote.findMany({
      where: {
        ...(query.businessId ? { businessId: query.businessId } : {}),
        ...(query.supportTicketId ? { supportTicketId: query.supportTicketId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        author: { select: { firstName: true, lastName: true, email: true } },
      },
    });
  }

  async createNote(
    input: { businessId?: string; supportTicketId?: string; body: string },
    actorAdminId: string,
  ) {
    const note = await prisma.adminNote.create({
      data: {
        businessId: input.businessId ?? null,
        supportTicketId: input.supportTicketId ?? null,
        body: input.body,
        authorId: actorAdminId,
      },
      include: {
        author: { select: { firstName: true, lastName: true, email: true } },
      },
    });
    await this.recordAuditLog({
      actorAdminId,
      targetType: input.supportTicketId
        ? AdminAuditTargetType.SUPPORT_TICKET
        : AdminAuditTargetType.BUSINESS,
      targetId: input.supportTicketId ?? input.businessId ?? note.id,
      businessId: input.businessId ?? null,
      supportTicketId: input.supportTicketId ?? null,
      action: 'admin-note.created',
    });
    return note;
  }

  async listAuditLogs(query: { businessId?: string; supportTicketId?: string; limit?: number }) {
    return prisma.adminAuditLog.findMany({
      where: {
        ...(query.businessId ? { businessId: query.businessId } : {}),
        ...(query.supportTicketId ? { supportTicketId: query.supportTicketId } : {}),
      },
      take: query.limit ?? 100,
      orderBy: { createdAt: 'desc' },
      include: {
        actorAdmin: { select: { firstName: true, lastName: true, email: true } },
      },
    });
  }

  /**
   * Isletmenin degisiklik gecmisi (BusinessAuditLog), yeni → eski.
   * Cursor = son kaydin id'si; admin paneli "daha fazla" ile sayfalar.
   */
  async listBusinessAuditLogs(
    businessId: string,
    query: { limit?: number; cursor?: string; action?: string },
  ) {
    const business = await prisma.business.findUnique({ where: { id: businessId }, select: { id: true } });
    if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const rows = await prisma.businessAuditLog.findMany({
      where: {
        businessId,
        ...(query.action ? { action: query.action } : {}),
      },
      // Ayni milisaniyede iki kayit olabilir; id ikincil anahtar olarak
      // cursor'u kararli tutar.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: {
        actorUser: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]!.id : null,
    };
  }

  async listMessageLogs(query: { businessId?: string; channel?: MessageChannel; limit?: number }) {
    return prisma.messageLog.findMany({
      where: {
        ...(query.businessId ? { businessId: query.businessId } : {}),
        ...(query.channel ? { channel: query.channel } : {}),
      },
      take: query.limit ?? 100,
      orderBy: { createdAt: 'desc' },
      include: {
        createdByAdmin: { select: { firstName: true, lastName: true, email: true } },
        recipientUser: { select: { firstName: true, lastName: true, email: true } },
        business: { select: { id: true, name: true, slug: true } },
      },
    });
  }

  async sendBroadcast(
    input: { title: string; body: string; targetRole?: UserRole | 'ALL'; sendPush?: boolean },
    actorAdminId: string,
  ) {
    const users = await prisma.user.findMany({
      where: input.targetRole && input.targetRole !== 'ALL' ? { role: input.targetRole } : undefined,
      select: { id: true, role: true },
    });

    await Promise.all(
      users.map(async (user) => {
        const notification = await notificationsService.createNotification({
          userId: user.id,
          type: NotificationType.ADMIN_BROADCAST,
          title: input.title,
          body: input.body,
          data: { kind: 'admin-broadcast', targetRole: input.targetRole ?? 'ALL' },
          sendPush: input.sendPush !== false,
        });

        await prisma.messageLog.create({
          data: {
            createdByAdminId: actorAdminId,
            recipientUserId: user.id,
            channel: MessageChannel.IN_APP,
            deliveryStatus: MessageDeliveryStatus.SENT,
            subject: input.title,
            body: input.body,
            metadata: {
              kind: 'admin-broadcast',
              notificationId: notification.id,
              targetRole: input.targetRole ?? 'ALL',
            },
            sentAt: new Date(),
          },
        });
      }),
    );

    const anonymousDeviceCount =
      (!input.targetRole || input.targetRole === 'ALL') && input.sendPush !== false
        ? await sendAnonymousPushNotification(input.title, input.body, {
            kind: 'admin-broadcast',
            targetRole: 'ALL',
          })
        : 0;

    await this.recordAuditLog({
      actorAdminId,
      targetType: AdminAuditTargetType.NOTIFICATION,
      targetId: 'broadcast',
      action: 'notification.broadcast.sent',
      metadata: {
        recipients: users.length,
        anonymousDeviceCount,
        targetRole: input.targetRole ?? 'ALL',
      },
    });

    return { recipientCount: users.length, anonymousDeviceCount };
  }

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
  async grantManualSubscription(
    businessId: string,
    input: { months: number; amount: number; paymentMethod: PaymentMethod; isFree: boolean; note: string },
    actorAdminId?: string,
  ) {
    return prisma.$transaction(async (tx) => {
      const business = await tx.business.findUnique({
        where: { id: businessId },
        include: { subscription: true },
      });
      if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
      if (
        business.subscription
        &&
        (
          business.subscription.source === SubscriptionSource.APPLE
          || business.subscription.source === SubscriptionSource.GOOGLE_PLAY
        )
        && business.subscription.endDate > new Date()
      ) {
        throw new AppError(
          'Aktif mağaza aboneliği varken manuel süre tanımlanamaz. Önce mağaza aboneliğinin sona ermesini bekleyin',
          400,
          ErrorCodes.BAD_REQUEST,
        );
      }

      const now = new Date();
      const period = calculateGrantPeriod(business.subscription?.endDate, input.months, now);
      const amount = input.isFree ? 0 : input.amount;
      const data = {
        plan: subscriptionPlanForMonths(input.months),
        status: SubscriptionStatus.ACTIVE,
        startDate: business.subscription?.endDate && business.subscription.endDate > now
          ? business.subscription.startDate
          : period.startDate,
        endDate: period.endDate,
        price: amount,
        isRecurring: false,
        source: business.subscription?.endDate && business.subscription.endDate > now
          ? business.subscription.source
          : SubscriptionSource.ADMIN_GRANT,
        stripeSubscriptionId: null,
        stripeCustomerId: null,
        cancelledAt: null,
        trialStartDate: null,
        trialEndDate: null,
        nextChargeAt: period.endDate,
        renewalLockedUntil: addDays(period.endDate, -3),
      };
      const subscription = business.subscription
        ? await tx.subscription.update({ where: { businessId }, data })
        : await tx.subscription.create({ data: { businessId, ...data } });

      if (!input.isFree) {
        await tx.payment.create({
          data: {
            subscriptionId: subscription.id,
            amount,
            currency: 'try',
            method: input.paymentMethod,
            status: PaymentStatus.SUCCESS,
            paidAt: now,
            metadata: { source: 'ADMIN_MANUAL', kdvIncluded: true, note: input.note },
          },
        });
      }
      await tx.business.update({ where: { id: businessId }, data: { isActive: true } });
      await tx.adminAuditLog.create({
        data: {
          actorAdminId,
          businessId,
          targetType: AdminAuditTargetType.SUBSCRIPTION,
          targetId: subscription.id,
          targetLabel: business.name,
          action: 'subscription.manual.granted',
          metadata: {
            months: input.months,
            amount,
            paymentMethod: input.isFree ? 'FREE' : input.paymentMethod,
            previousEndDate: business.subscription?.endDate ?? null,
            endDate: period.endDate,
            note: input.note,
          },
        },
      });
      return subscription;
    });
  }

  async setSubscriptionEndDate(
    businessId: string,
    endDate: Date,
    note: string,
    actorAdminId?: string,
  ) {
    return prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findUnique({
        where: { businessId },
        include: { business: { select: { name: true } } },
      });
      if (!sub) throw new AppError('Abonelik bulunamadı', 404, ErrorCodes.NOT_FOUND);

      const isExpired = endDate <= new Date();
      const status = isExpired
        ? SubscriptionStatus.EXPIRED
        : sub.status === SubscriptionStatus.CANCELLED
          ? SubscriptionStatus.CANCELLED
          : sub.status === SubscriptionStatus.TRIALING
            ? SubscriptionStatus.TRIALING
            : SubscriptionStatus.ACTIVE;
      const updated = await tx.subscription.update({
        where: { businessId },
        data: {
          endDate,
          status,
          nextChargeAt: endDate,
          renewalLockedUntil: addDays(endDate, -3),
          ...(sub.status === SubscriptionStatus.TRIALING && { trialEndDate: endDate }),
        },
      });
      await tx.business.update({ where: { id: businessId }, data: { isActive: !isExpired } });
      await tx.adminAuditLog.create({
        data: {
          actorAdminId,
          businessId,
          targetType: AdminAuditTargetType.SUBSCRIPTION,
          targetId: updated.id,
          targetLabel: sub.business.name,
          action: 'subscription.end-date.updated',
          metadata: { previousEndDate: sub.endDate, endDate, note },
        },
      });
      return updated;
    });
  }

  async adjustSubscriptionDuration(
    businessId: string,
    unit: 'DAYS' | 'MONTHS',
    value: number,
    note: string,
    actorAdminId?: string,
  ) {
    const sub = await prisma.subscription.findUnique({ where: { businessId } });
    if (!sub) throw new AppError('Abonelik bulunamadı', 404, ErrorCodes.NOT_FOUND);
    return this.setSubscriptionEndDate(
      businessId,
      calculateAdjustedEndDate(sub.endDate, unit, value),
      note,
      actorAdminId,
    );
  }

  async recordSubscriptionLifecycleAction(
    businessId: string,
    subscriptionId: string,
    action: 'subscription.cancelled.by-admin' | 'subscription.reactivated.by-admin',
    note: string,
    actorAdminId?: string,
  ) {
    const business = await prisma.business.findUnique({
      where: { id: businessId }, select: { name: true, subscription: { select: { endDate: true } } },
    });
    if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    await this.recordAuditLog({
      actorAdminId,
      businessId,
      targetType: AdminAuditTargetType.SUBSCRIPTION,
      targetId: subscriptionId,
      targetLabel: business.name,
      action,
      metadata: { endDate: business.subscription?.endDate ?? null, note },
    });
  }

  async terminateManagedSubscription(businessId: string, note: string, actorAdminId?: string) {
    return prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findUnique({
        where: { businessId }, include: { business: { select: { name: true } } },
      });
      if (!sub) throw new AppError('Abonelik bulunamadı', 404, ErrorCodes.NOT_FOUND);
      const now = new Date();
      const updated = await tx.subscription.update({
        where: { businessId },
        data: {
          status: SubscriptionStatus.EXPIRED, endDate: now, nextChargeAt: null,
          renewalLockedUntil: null, cancelledAt: now, isRecurring: false,
        },
      });
      await tx.business.update({ where: { id: businessId }, data: { isActive: false } });
      await tx.adminAuditLog.create({
        data: {
          actorAdminId, businessId, targetType: AdminAuditTargetType.SUBSCRIPTION,
          targetId: updated.id, targetLabel: sub.business.name,
          action: 'subscription.terminated.by-admin',
          metadata: { previousEndDate: sub.endDate, terminatedAt: now, note },
        },
      });
      return updated;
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
      latitude?: number | null;
      longitude?: number | null;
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
