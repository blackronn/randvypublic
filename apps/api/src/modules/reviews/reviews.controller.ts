import type { Request, Response } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { reviewsService } from './reviews.service.js';

export class ReviewsController {
  create = asyncHandler(async (req: Request, res: Response) => {
    const review = await reviewsService.create(req.user!.userId, req.body);
    sendSuccess(res, { review }, 201, 'Değerlendirme kaydedildi');
  });

  listByBusiness = asyncHandler(async (req: Request, res: Response) => {
    const result = await reviewsService.listByBusiness(req.params.businessId, {
      page: req.query.page !== undefined ? Number(req.query.page) : undefined,
      limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      rating: req.query.rating !== undefined ? Number(req.query.rating) : undefined,
    });
    sendSuccess(res, result);
  });

  reply = asyncHandler(async (req: Request, res: Response) => {
    const review = await reviewsService.reply(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      req.body.reply,
    );
    sendSuccess(res, { review }, 200, 'Cevap kaydedildi');
  });
}

export const reviewsController = new ReviewsController();
