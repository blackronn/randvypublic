import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewsService } from './reviews.service.js';

const mockPrisma = vi.hoisted(() => ({
  business: {
    findFirst: vi.fn(),
  },
  review: {
    findMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  },
}));

vi.mock('@appointly/database', () => ({ prisma: mockPrisma }));
vi.mock('../../utils/notify.helpers.js', () => ({
  dispatchInAppNotification: vi.fn(),
}));

describe('ReviewsService.listByBusiness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.business.findFirst.mockResolvedValue({
      id: 'business-1',
      isActive: true,
    });
  });

  it('returns rating average and counts for the visible review list', async () => {
    mockPrisma.review.findMany.mockResolvedValue([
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
    mockPrisma.review.count.mockResolvedValue(1);
    mockPrisma.review.groupBy.mockResolvedValue([{ rating: 5, _count: { rating: 1 } }]);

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
