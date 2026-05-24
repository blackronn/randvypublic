import { Router } from 'express';
import { authenticate, validateRequest } from './auth.middleware.js';
import { authController } from './auth.controller.js';
import { forgotPasswordRateLimiter, loginRateLimiter } from './auth.rate-limit.js';
import {
  forgotPasswordValidator,
  loginValidator,
  refreshTokenValidator,
  registerValidator,
  resetPasswordValidator,
  updateMeValidator,
  verifyEmailValidator,
} from './auth.validators.js';

export const authRouter = Router();

authRouter.post(
  '/register',
  registerValidator,
  validateRequest,
  authController.register,
);

authRouter.post(
  '/verify-email',
  verifyEmailValidator,
  validateRequest,
  authController.verifyEmail,
);

authRouter.post(
  '/login',
  loginRateLimiter,
  loginValidator,
  validateRequest,
  authController.login,
);

authRouter.post(
  '/refresh-token',
  refreshTokenValidator,
  validateRequest,
  authController.refreshToken,
);

authRouter.post('/logout', authenticate, authController.logout);

authRouter.post(
  '/forgot-password',
  forgotPasswordRateLimiter,
  forgotPasswordValidator,
  validateRequest,
  authController.forgotPassword,
);

authRouter.post(
  '/reset-password',
  resetPasswordValidator,
  validateRequest,
  authController.resetPassword,
);

authRouter.get('/me', authenticate, authController.getMe);

authRouter.put(
  '/me',
  authenticate,
  updateMeValidator,
  validateRequest,
  authController.updateMe,
);
