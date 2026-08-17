import { prisma } from '@appointly/database';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { dispatchInAppNotification } from '../../utils/notify.helpers.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

const REVIEW_WINDOW_DAYS = 30;

export interface CreateReviewInput {
  appointmentId: string;
  rating: number;
  comment?: string;
}

export class ReviewsService {
  async create(customerId: string, data: CreateReviewInput) {
    const appointment = await prisma.appointment.findUnique({
      where: { id: data.appointmentId },
      include: {
        review: true,
        business: { select: { id: true, ownerId: true, name: true } },
      },
    });

    if (!appointment) {
      throw new AppError('Randevu bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    if (appointment.customerId !== customerId) {
      throw new AppError('Bu randevuya yorum yapamazsınız', 403, ErrorCodes.FORBIDDEN);
    }

    if (appointment.status !== AppointmentStatus.COMPLETED) {
      throw new AppError('Yalnızca tamamlanmış randevular değerlendirilebilir', 400, ErrorCodes.BAD_REQUEST);
    }

    if (appointment.review) {
      throw new AppError('Bu randevu için zaten değerlendirme yapılmış', 409, ErrorCodes.CONFLICT);
    }

    const completedAt = appointment.updatedAt;
    const daysSince =
      (Date.now() - completedAt.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSince > REVIEW_WINDOW_DAYS) {
      throw new AppError(
        `Değerlendirme süresi dolmuş (en fazla ${REVIEW_WINDOW_DAYS} gün)`,
        400,
        ErrorCodes.BAD_REQUEST,
      );
    }

    const review = await prisma.$transaction(async (tx) => {
      const created = await tx.review.create({
        data: {
          appointmentId: data.appointmentId,
          customerId,
          businessId: appointment.businessId,
          rating: data.rating,
          comment: data.comment,
        },
        include: {
          customer: { select: { firstName: true, lastName: true, avatarUrl: true } },
        },
      });

      const aggregate = await tx.review.aggregate({
        where: { businessId: appointment.businessId, isVisible: true },
        _avg: { rating: true },
        _count: { id: true },
      });

      await tx.business.update({
        where: { id: appointment.businessId },
        data: {
          avgRating: aggregate._avg.rating ?? 0,
          reviewCount: aggregate._count.id,
        },
      });

      return created;
    });

    dispatchInAppNotification({
      userId: appointment.business.ownerId,
      type: 'NEW_REVIEW',
      title: 'Yeni değerlendirme',
      body: `${appointment.business.name} işletmenize ${data.rating} yıldız verildi.`,
      data: { reviewId: review.id, appointmentId: appointment.id },
    });

    return review;
  }

  async listByBusiness(
    businessId: string,
    query: { page?: number; limit?: number; rating?: number },
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const business = await prisma.business.findFirst({
      where: { id: businessId, isActive: true },
    });
    if (!business) {
      throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const where: Prisma.ReviewWhereInput = {
      businessId,
      isVisible: true,
      ...(query.rating !== undefined && { rating: query.rating }),
    };

    const [items, total, ratingGroups] = await Promise.all([
      prisma.review.findMany({
        where,
        select: {
          id: true,
          rating: true,
          comment: true,
          ownerReply: true,
          ownerRepliedAt: true,
          createdAt: true,
          customer: { select: { firstName: true, avatarUrl: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.review.count({ where }),
      prisma.review.groupBy({
        by: ['rating'],
        where,
        _count: { rating: true },
      }),
    ]);

    const ratingCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingSum = 0;
    for (const group of ratingGroups) {
      const count = group._count.rating;
      ratingCounts[group.rating] = count;
      ratingSum += group.rating * count;
    }
    const ratingAvg = total > 0 ? Number((ratingSum / total).toFixed(1)) : 0;

    return {
      items: items.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        ownerReply: r.ownerReply,
        ownerRepliedAt: r.ownerRepliedAt,
        createdAt: r.createdAt,
        customer: {
          firstName: r.customer.firstName,
          avatarUrl: r.customer.avatarUrl,
        },
      })),
      total,
      ratingAvg,
      ratingCounts,
      page,
      limit,
      hasNext: skip + limit < total,
    };
  }

  /**
   * Kullanicinin kendi yazdigi degerlendirmeler. Mobil "Yorumlarim" ekrani bunu
   * duz dizi olarak bekliyor (apps/mobile/app/profile-yorumlar.tsx).
   */
  async listMine(customerId: string) {
    return prisma.review.findMany({
      where: { customerId },
      select: {
        id: true,
        rating: true,
        comment: true,
        ownerReply: true,
        ownerRepliedAt: true,
        createdAt: true,
        business: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Kullanici kendi degerlendirmesini siler.
   *
   * Silme, isletmenin ortalama puanini ve yorum sayisini DEGISTIRIR; bu yuzden
   * create ile ayni sekilde tek transaction icinde yeniden hesaplanir. Aksi halde
   * silinen yorum isletme kartindaki ortalamada yasamaya devam ederdi.
   */
  async remove(reviewId: string, customerId: string) {
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
      select: { id: true, customerId: true, businessId: true },
    });

    if (!review) {
      throw new AppError('Değerlendirme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    // Yalnizca yorumu yazan kisi silebilir. Isletme sahibi baskasinin yorumunu
    // silemez; gizleme yetkisi (isVisible) yalnizca Randvy admininde.
    if (review.customerId !== customerId) {
      throw new AppError('Bu değerlendirmeyi silemezsiniz', 403, ErrorCodes.FORBIDDEN);
    }

    await prisma.$transaction(async (tx) => {
      await tx.review.delete({ where: { id: reviewId } });

      const aggregate = await tx.review.aggregate({
        where: { businessId: review.businessId, isVisible: true },
        _avg: { rating: true },
        _count: { id: true },
      });

      await tx.business.update({
        where: { id: review.businessId },
        data: {
          avgRating: aggregate._avg.rating ?? 0,
          reviewCount: aggregate._count.id,
        },
      });
    });
  }

  async reply(reviewId: string, userId: string, role: string, reply: string) {
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
      include: { business: { select: { ownerId: true } } },
    });

    if (!review) {
      throw new AppError('Değerlendirme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    // Yanit yazmak artik sahibe kilitli degil: uyelik dogrulanir, sonra
    // reviews.reply yetkisi sorulur. Yanit isletme adina gorunur, bu yuzden
    // varsayilan personel yetkilerinde YOK; sahip acikca vermelidir.
    await assertBusinessMember(review.businessId, userId, role);
    const scope = await resolveViewerScope(review.businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.REVIEWS_REPLY);

    if (review.ownerReply) {
      throw new AppError('Bu değerlendirmeye zaten cevap verilmiş', 409, ErrorCodes.CONFLICT);
    }

    return prisma.review.update({
      where: { id: reviewId },
      data: {
        ownerReply: reply,
        ownerRepliedAt: new Date(),
      },
      select: {
        id: true,
        rating: true,
        comment: true,
        ownerReply: true,
        ownerRepliedAt: true,
        createdAt: true,
      },
    });
  }
}

export const reviewsService = new ReviewsService();
