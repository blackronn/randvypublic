import { Router } from 'express';
import { authenticate, validateRequest } from './auth.middleware.js';
import { authController } from './auth.controller.js';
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
  '/resend-verification',
  forgotPasswordValidator, // sadece email validation
  validateRequest,
  authController.resendVerification,
);

authRouter.post(
  '/login',
  // TODO: prod'da loginRateLimiter tekrar eklenecek (Redis gerektiriyor, dev'de kaldırıldı)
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
  // TODO: prod'da forgotPasswordRateLimiter tekrar eklenecek (Redis gerektiriyor, dev'de kaldırıldı)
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
