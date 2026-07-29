import { Router } from 'express';
import { authenticate, validateRequest } from './auth.middleware.js';
import { authController } from './auth.controller.js';
import {
  forgotPasswordIpRateLimiter,
  forgotPasswordRateLimiter,
  loginAccountRateLimiter,
  loginRateLimiter,
  refreshTokenRateLimiter,
  registerRateLimiter,
  resetPasswordRateLimiter,
  verifyEmailAccountRateLimiter,
  verifyEmailRateLimiter,
} from './auth.rate-limit.js';
import {
  changePasswordValidator,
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
  registerRateLimiter, // enumeration + spam koruması (IP başına saatte 20)
  registerValidator,
  validateRequest,
  authController.register,
);

authRouter.post(
  '/verify-email',
  verifyEmailRateLimiter,
  verifyEmailAccountRateLimiter,
  verifyEmailValidator,
  validateRequest,
  authController.verifyEmail,
);

authRouter.post(
  '/resend-verification',
  forgotPasswordIpRateLimiter,
  forgotPasswordRateLimiter,
  forgotPasswordValidator,
  validateRequest,
  authController.resendVerification,
);

authRouter.post(
  '/login',
  loginRateLimiter,
  loginAccountRateLimiter,
  loginValidator,
  validateRequest,
  authController.login,
);

authRouter.post(
  '/refresh-token',
  refreshTokenRateLimiter,
  refreshTokenValidator,
  validateRequest,
  authController.refreshToken,
);

authRouter.post('/logout', authenticate, authController.logout);

authRouter.post(
  '/forgot-password',
  forgotPasswordIpRateLimiter,
  forgotPasswordRateLimiter,
  forgotPasswordValidator,
  validateRequest,
  authController.forgotPassword,
);

authRouter.post(
  '/reset-password',
  resetPasswordRateLimiter,
  resetPasswordValidator,
  validateRequest,
  authController.resetPassword,
);

authRouter.post(
  '/change-password',
  authenticate,
  changePasswordValidator,
  validateRequest,
  authController.changePassword,
);

authRouter.get('/me', authenticate, authController.getMe);

authRouter.put(
  '/me',
  authenticate,
  updateMeValidator,
  validateRequest,
  authController.updateMe,
);
