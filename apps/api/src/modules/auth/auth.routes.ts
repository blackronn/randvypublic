import { Router } from 'express';
import { authenticate, validateRequest } from './auth.middleware.js';
import { authController } from './auth.controller.js';
import { loginRateLimiter, forgotPasswordRateLimiter, verifyEmailRateLimiter, registerRateLimiter } from './auth.rate-limit.js';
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
  verifyEmailRateLimiter, // OTP brute-force koruması (IP başına 10/15dk)
  verifyEmailValidator,
  validateRequest,
  authController.verifyEmail,
);

authRouter.post(
  '/resend-verification',
  forgotPasswordRateLimiter, // email enumeration + spam koruması
  forgotPasswordValidator,
  validateRequest,
  authController.resendVerification,
);

authRouter.post(
  '/login',
  loginRateLimiter, // brute-force koruması (IP başına 15dk/5)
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
  forgotPasswordRateLimiter, // email enumeration + spam koruması (saatte 3)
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
