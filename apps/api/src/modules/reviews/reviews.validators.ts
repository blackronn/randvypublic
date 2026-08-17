import { body, param, query } from 'express-validator';

export const createReviewValidator = [
  body('appointmentId').isUUID(),
  body('rating').isInt({ min: 1, max: 5 }),
  body('comment').optional({ values: 'null' }).isString().isLength({ max: 2000 }),
];

export const listBusinessReviewsValidator = [
  param('businessId').isUUID(),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).toInt(),
  query('rating').optional().isInt({ min: 1, max: 5 }).toInt(),
];

export const deleteReviewValidator = [param('id').isUUID()];

export const replyReviewValidator = [
  param('id').isUUID(),
  body('reply').trim().notEmpty().isLength({ max: 500 }),
];
