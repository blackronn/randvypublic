import { Router } from 'express';
import { body } from 'express-validator';
import { authenticate, validateRequest } from './auth.middleware.js';
import { authController } from './auth.controller.js';
import {
  forgotPasswordIpRateLimiter,
  forgotPasswordRateLimiter,
  emailChangeConfirmRateLimiter,
  emailChangeRequestRateLimiter,
  loginAccountRateLimiter,
  loginRateLimiter,
  refreshTokenRateLimiter,
  registerRateLimiter,
  resendVerificationIpRateLimiter,
  resendVerificationRateLimiter,
  resetPasswordRateLimiter,
  verifyEmailAccountRateLimiter,
  verifyEmailRateLimiter,
} from './auth.rate-limit.js';
import {
  changePasswordValidator,
  confirmEmailChangeValidator,
  forgotPasswordValidator,
  resendVerificationValidator,
  loginValidator,
  logoutValidator,
  refreshTokenValidator,
  registerValidator,
  requestEmailChangeValidator,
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
  resendVerificationIpRateLimiter,
  resendVerificationRateLimiter,
  resendVerificationValidator,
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

authRouter.post('/logout', authenticate, logoutValidator, validateRequest, authController.logout);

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

/**
 * Hesabi kalici olarak siler. Geri alinamaz oldugu icin sifre zorunludur;
 * isletme sahibiyse isletmesi ve bagli kayitlari da silinir.
 */
authRouter.delete(
  '/me',
  authenticate,
  body('password').isString().notEmpty().withMessage('Şifre gerekli'),
  validateRequest,
  authController.deleteOwnAccount,
);

authRouter.post(
  '/email-change/request',
  authenticate,
  emailChangeRequestRateLimiter,
  requestEmailChangeValidator,
  validateRequest,
  authController.requestEmailChange,
);

authRouter.post(
  '/email-change/confirm',
  authenticate,
  emailChangeConfirmRateLimiter,
  confirmEmailChangeValidator,
  validateRequest,
  authController.confirmEmailChange,
);

authRouter.get('/me', authenticate, authController.getMe);

authRouter.put(
  '/me',
  authenticate,
  updateMeValidator,
  validateRequest,
  authController.updateMe,
);
