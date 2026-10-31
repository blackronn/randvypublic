import type { Request, Response } from 'express';
import { UserRole } from '@prisma/client';
import { AppError, ErrorCodes, asyncHandler, sendSuccess } from '../../utils/errors.js';
import { authService } from './auth.service.js';
import {
  assertTrustedBrowserOrigin,
  clearAuthCookies,
  isBrowserAuthClient,
  readAccessCookie,
  readRefreshCookie,
  setAuthCookies,
} from './auth.cookies.js';

function browserSessionResponse<T extends { accessToken: string; refreshToken: string }>(
  req: Request,
  res: Response,
  result: T,
): T | Omit<T, 'accessToken' | 'refreshToken'> {
  const usesBrowserCookies = Boolean(readAccessCookie(req) || readRefreshCookie(req));
  if (!isBrowserAuthClient(req) && !usesBrowserCookies) return result;
  assertTrustedBrowserOrigin(req);
  setAuthCookies(res, result);
  const { accessToken: _accessToken, refreshToken: _refreshToken, ...safe } = result;
  return safe;
}

export class AuthController {
  /**
   * POST /api/auth/register
   * Başarı (201):
   * { "success": true, "data": { "id", "email", "firstName", "lastName", "role", "isVerified": false, ... }, "message": "Kayıt başarılı. E-postanıza doğrulama kodu gönderildi." }
   * Hata (409): { "success": false, "error": "CONFLICT", "message": "Bu e-posta adresi zaten kayıtlı" }
   * Hata (422): { "success": false, "error": "VALIDATION_ERROR", "message": "Doğrulama hatası", "details": [...] }
   */
  register = asyncHandler(async (req: Request, res: Response) => {
    const user = await authService.register({
      email: req.body.email,
      password: req.body.password,
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      phone: req.body.phone,
      role: req.body.role as UserRole | undefined,
      termsAccepted: req.body.termsAccepted === true,
      termsVersion: req.body.termsVersion,
    }, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    sendSuccess(res, user, 201, 'Kayıt başarılı. Doğrulama kodunu WhatsApp veya e-posta ile gönderdik.');
  });

  /**
   * POST /api/auth/verify-email
   * Body: { "token": "123456" }
   * Başarı (200):
   * { "success": true, "data": { "id", "email", "isVerified": true, ... }, "message": "E-posta doğrulandı" }
   * Hata (400): { "success": false, "error": "VALIDATION_ERROR", "message": "Geçersiz veya süresi dolmuş doğrulama kodu" }
   */
  verifyEmail = asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.verifyEmail(req.body.email, req.body.token);
    sendSuccess(res, browserSessionResponse(req, res, result), 200, 'E-posta doğrulandı');
  });

  /**
   * POST /api/auth/resend-verification
   * Body: { email }
   * Başarı (200) — güvenlik için her zaman generic mesaj
   */
  resendVerification = asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.resendVerification(req.body.email, req.body.channel);
    sendSuccess(res, result);
  });

  /**
   * POST /api/auth/login
   * Body: { "email", "password" }
   * Başarı (200):
   * { "success": true, "data": { "user": {...}, "accessToken": "...", "refreshToken": "..." }, "message": null }
   * Hata (404): { "success": false, "error": "NOT_FOUND", "message": "E-posta veya şifre hatalı" }
   * Hata (401): { "success": false, "error": "UNAUTHORIZED", "message": "E-posta veya şifre hatalı" }
   * Hata (403): { "success": false, "error": "FORBIDDEN", "message": "E-posta adresiniz doğrulanmamış..." }
   * Hata (429): { "success": false, "error": "TOO_MANY_REQUESTS", "message": "Çok fazla giriş denemesi..." }
   */
  login = asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.login(req.body.email, req.body.password);
    sendSuccess(res, browserSessionResponse(req, res, result));
  });

  /**
   * POST /api/auth/refresh-token
   * Body: { "refreshToken": "..." }
   * Başarı (200):
   * { "success": true, "data": { "accessToken": "...", "refreshToken": "..." }, "message": null }
   * Hata (401): { "success": false, "error": "UNAUTHORIZED", "message": "Geçersiz veya süresi dolmuş refresh token" }
   */
  refreshToken = asyncHandler(async (req: Request, res: Response) => {
    const cookieToken = readRefreshCookie(req);
    const refreshToken = cookieToken ?? req.body.refreshToken;
    if (cookieToken) assertTrustedBrowserOrigin(req);
    if (typeof refreshToken !== 'string' || !refreshToken) {
      clearAuthCookies(res);
      throw new AppError('Refresh token zorunludur', 401, ErrorCodes.UNAUTHORIZED);
    }
    const tokens = await authService.refreshToken(refreshToken);
    sendSuccess(res, browserSessionResponse(req, res, tokens));
  });

  /**
   * POST /api/auth/logout
   * Header: Authorization: Bearer <accessToken>
   * Başarı (200):
   * { "success": true, "data": null, "message": "Çıkış yapıldı" }
   * Hata (401): { "success": false, "error": "UNAUTHORIZED", "message": "Yetkilendirme token'ı gerekli" }
   */
  logout = asyncHandler(async (req: Request, res: Response) => {
    await authService.logout(
      req.user!.userId,
      req.user!.sessionId,
      typeof req.body.deviceToken === 'string' ? req.body.deviceToken : undefined,
    );
    clearAuthCookies(res);
    sendSuccess(res, null, 200, 'Çıkış yapıldı');
  });

  /**
   * POST /api/auth/forgot-password
   * Body: { "email" }
   * Başarı (200) — her zaman aynı mesaj (güvenlik):
   * { "success": true, "data": { "message": "E-posta adresiniz kayıtlıysa..." }, "message": null }
   * Hata (429): { "success": false, "error": "TOO_MANY_REQUESTS", ... }
   */
  forgotPassword = asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.forgotPassword(req.body.email);
    sendSuccess(res, result);
  });

  /**
   * POST /api/auth/reset-password
   * Body: { "token", "newPassword" }
   * Başarı (200):
   * { "success": true, "data": null, "message": "Şifre başarıyla güncellendi" }
   * Hata (400): { "success": false, "error": "VALIDATION_ERROR", "message": "Geçersiz veya süresi dolmuş sıfırlama token'ı" }
   */
  resetPassword = asyncHandler(async (req: Request, res: Response) => {
    await authService.resetPassword(req.body.token, req.body.newPassword);
    sendSuccess(res, null, 200, 'Şifre başarıyla güncellendi');
  });

  /**
   * POST /api/auth/change-password  (authenticate gerekli)
   * Body: { currentPassword, newPassword }
   * Başarı (200): { success:true, data:{ accessToken, refreshToken }, message:"Şifre başarıyla güncellendi" }
   * Hata (400): { success:false, error:"VALIDATION_ERROR", message:"Mevcut şifreniz hatalı" }
   */
  changePassword = asyncHandler(async (req: Request, res: Response) => {
    const tokens = await authService.changePassword(
      req.user!.userId,
      req.body.currentPassword,
      req.body.newPassword,
    );
    sendSuccess(res, browserSessionResponse(req, res, tokens), 200, 'Şifre başarıyla güncellendi');
  });

  /** Kullanicinin kendi hesabini silmesi. Sifre dogrulamasi service icinde. */
  deleteOwnAccount = asyncHandler(async (req: Request, res: Response) => {
    await authService.deleteOwnAccount(req.user!.userId, req.body.password);
    clearAuthCookies(res);
    sendSuccess(res, null, 200, 'Hesabınız kalıcı olarak silindi');
  });

  requestEmailChange = asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.requestEmailChange(
      req.user!.userId,
      req.body.currentPassword,
      req.body.newEmail,
    );
    sendSuccess(res, result, 200, 'Yeni e-posta adresine doğrulama kodu gönderildi');
  });

  confirmEmailChange = asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.confirmEmailChange(req.user!.userId, req.body.token);
    sendSuccess(res, browserSessionResponse(req, res, result), 200, 'E-posta adresi güncellendi');
  });

  /**
   * GET /api/auth/me
   * Header: Authorization: Bearer <accessToken>
   * Başarı (200):
   * { "success": true, "data": { "id", "email", ..., "ownedBusiness": { ... } | null }, "message": null }
   * Hata (401): { "success": false, "error": "UNAUTHORIZED", ... }
   */
  getMe = asyncHandler(async (req: Request, res: Response) => {
    const user = await authService.getMe(req.user!.userId);
    sendSuccess(res, user);
  });

  /**
   * PUT /api/auth/me
   * Body: { "firstName?", "lastName?", "phone?", "avatarUrl?" }
   * Başarı (200):
   * { "success": true, "data": { ...güncellenmiş kullanıcı }, "message": "Profil güncellendi" }
   * Hata (409): { "success": false, "error": "CONFLICT", "message": "Bu telefon numarası başka bir hesapta kayıtlı" }
   */
  updateMe = asyncHandler(async (req: Request, res: Response) => {
    const user = await authService.updateMe(req.user!.userId, {
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      phone: req.body.phone,
      avatarUrl: req.body.avatarUrl,
    });
    sendSuccess(res, user, 200, 'Profil güncellendi');
  });
}

export const authController = new AuthController();
