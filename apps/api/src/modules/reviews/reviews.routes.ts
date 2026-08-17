import { Router } from 'express';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { reviewsController } from './reviews.controller.js';
import {
  createReviewValidator,
  deleteReviewValidator,
  replyReviewValidator,
} from './reviews.validators.js';

export const reviewsRouter = Router();

// Sabit yol, '/:id' rotalarindan ONCE tanimlanir.
reviewsRouter.get('/my', authenticate, reviewsController.listMine);

reviewsRouter.post(
  '/',
  authenticate,
  // Isletme sahibi de baska bir isletmeden randevu alip yorum yapabilir;
  // yorum hakki randevu sahipligine bagli, role degil.
  requireRole('CUSTOMER', 'BUSINESS_OWNER', 'STAFF'),
  createReviewValidator,
  validateRequest,
  reviewsController.create,
);

reviewsRouter.delete(
  '/:id',
  authenticate,
  deleteReviewValidator,
  validateRequest,
  reviewsController.remove,
);

reviewsRouter.put(
  '/:id/reply',
  authenticate,
  replyReviewValidator,
  validateRequest,
  reviewsController.reply,
);
