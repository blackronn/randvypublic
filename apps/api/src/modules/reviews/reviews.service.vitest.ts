import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewsService } from './reviews.service.js';

/**
 * Mobil "Yorumlarim" ekrani (apps/mobile/app/profile-yorumlar.tsx) GET /my ve
 * DELETE /:id uclarini cagiriyordu ama router'da tanimli degillerdi; ekran her
 * acilista bos liste gosteriyor, silme her zaman "Silinemedi" diyordu.
 *
 * Silmede asil risk listeleme degil MUHASEBE: yorum silinince isletmenin
 * ortalama puani ve yorum sayisi yeniden hesaplanmazsa silinen yorum isletme
 * kartindaki puanda yasamaya devam eder.
 */
const mockPrisma = vi.hoisted(() => {
  const tx = {
    review: {
      delete: vi.fn(async () => ({})),
      aggregate: vi.fn(async () => ({ _avg: { rating: 4 }, _count: { id: 2 } })),
    },
    business: { update: vi.fn(async () => ({})) },
  };
  const prisma = {
    business: {
      findFirst: vi.fn(),
    },
    review: {
      // Parametre imzalari bilincli: mock.calls tipinin bos demet olmamasi icin.
      findMany: vi.fn(async (_args?: unknown) => [] as unknown),
      findUnique: vi.fn(async (_args?: unknown) => null as unknown),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { prisma, tx };
});

vi.mock('@appointly/database', () => ({ prisma: mockPrisma.prisma }));
vi.mock('@prisma/client', () => ({ AppointmentStatus: {}, Prisma: {} }));
// Yanit ucu artik uyelik + reviews.reply yetkisi ile korunuyor.
vi.mock('../../lib/business-access.js', () => ({ assertBusinessMember: vi.fn() }));
vi.mock('../../utils/notify.helpers.js', () => ({
  dispatchInAppNotification: vi.fn(),
}));

describe('ReviewsService.listByBusiness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.prisma.business.findFirst.mockResolvedValue({
      id: 'business-1',
      isActive: true,
    });
  });

  it('returns rating average and counts for the visible review list', async () => {
    mockPrisma.prisma.review.findMany.mockResolvedValue([
      {
        id: 'review-1',
        rating: 5,
        comment: 'Superdi',
        ownerReply: null,
        ownerRepliedAt: null,
        createdAt: new Date('2026-07-16T09:00:00.000Z'),
        customer: {
          firstName: 'Enes',
          avatarUrl: null,
        },
      },
    ]);
    mockPrisma.prisma.review.count.mockResolvedValue(1);
    mockPrisma.prisma.review.groupBy.mockResolvedValue([{ rating: 5, _count: { rating: 1 } }]);

    const result = await new ReviewsService().listByBusiness('business-1', {});

    expect(result.total).toBe(1);
    expect(result.ratingAvg).toBe(5);
    expect(result.ratingCounts).toEqual({
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 1,
    });
  });
});

describe('ReviewsService.remove', () => {
  beforeEach(() => vi.clearAllMocks());

  it('recomputes the business rating after deleting a review', async () => {
    mockPrisma.prisma.review.findUnique.mockResolvedValue({
      id: 'review-1',
      customerId: 'user-1',
      businessId: 'biz-1',
    });

    await new ReviewsService().remove('review-1', 'user-1');

    expect(mockPrisma.tx.review.delete).toHaveBeenCalledWith({ where: { id: 'review-1' } });
    expect(mockPrisma.tx.business.update).toHaveBeenCalledWith({
      where: { id: 'biz-1' },
      data: { avgRating: 4, reviewCount: 2 },
    });
    // Silme ve yeniden hesaplama ayni transaction'da olmali.
    expect(mockPrisma.prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('drops the rating to zero when the last review is deleted', async () => {
    mockPrisma.prisma.review.findUnique.mockResolvedValue({
      id: 'review-1',
      customerId: 'user-1',
      businessId: 'biz-1',
    });
    // Son yorum silindiginde aggregate _avg.rating NULL doner.
    mockPrisma.tx.review.aggregate.mockResolvedValue({
      _avg: { rating: null },
      _count: { id: 0 },
    } as never);

    await new ReviewsService().remove('review-1', 'user-1');

    expect(mockPrisma.tx.business.update).toHaveBeenCalledWith({
      where: { id: 'biz-1' },
      data: { avgRating: 0, reviewCount: 0 },
    });
  });

  it('refuses to delete someone else’s review', async () => {
    mockPrisma.prisma.review.findUnique.mockResolvedValue({
      id: 'review-1',
      customerId: 'baskasi',
      businessId: 'biz-1',
    });

    await expect(new ReviewsService().remove('review-1', 'user-1')).rejects.toThrow(
      'Bu değerlendirmeyi silemezsiniz',
    );
    expect(mockPrisma.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing review', async () => {
    mockPrisma.prisma.review.findUnique.mockResolvedValue(null);

    await expect(new ReviewsService().remove('yok', 'user-1')).rejects.toThrow(
      'Değerlendirme bulunamadı',
    );
  });
});

describe('ReviewsService.listMine', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns only the caller’s own reviews, newest first', async () => {
    await new ReviewsService().listMine('user-1');

    const [args] = mockPrisma.prisma.review.findMany.mock.calls[0] ?? [];
    const query = args as unknown as {
      where: { customerId: string };
      orderBy: { createdAt: string };
    };
    expect(query.where).toEqual({ customerId: 'user-1' });
    expect(query.orderBy).toEqual({ createdAt: 'desc' });
  });
});
