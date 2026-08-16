import { Router } from 'express';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { reviewsController } from './reviews.controller.js';
import { createReviewValidator, replyReviewValidator } from './reviews.validators.js';

export const reviewsRouter = Router();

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

reviewsRouter.put(
  '/:id/reply',
  authenticate,
  replyReviewValidator,
  validateRequest,
  reviewsController.reply,
);
