import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { prisma } from '@appointly/database';
import { UserRole } from '@prisma/client';
import {
  notifyEmailChangedSecurity,
  notifyEmailChangeCode,
  notifyPasswordResetEmail,
  notifyWelcomeEmail,
} from '../../utils/notify.helpers.js';
import { sendVerificationCodeWhatsApp } from '../../utils/whatsapp.service.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { comparePassword, hashPassword } from '../../utils/hash.js';
import { anonymizeUserAccount } from '../../lib/account-deletion.js';
import { isBusinessAlreadyDeleted } from '../deletion-requests/deletion-requests.service.js';
import { generateTokens, revokeRefreshToken, revokeSession, verifyRefreshToken } from '../../utils/jwt.js';
import {
  registrationDocumentForRole,
  requireCurrentLegalAcceptance,
} from '../legal/legal-policy.js';
import { getTrustedWebBaseUrl } from '../../utils/public-url.js';

const EMAIL_VERIFICATION_HOURS = 1;
const EMAIL_CHANGE_MINUTES = 15;
const MAX_EMAIL_CHANGE_ATTEMPTS = 5;
const PASSWORD_RESET_HOURS = 1;

// E-posta içindeki doğrulama/sıfırlama linkleri WEB uygulamasına gider (randvy.com).
// KURŞUNGEÇİRMEZ: e-posta gerçek kullanıcıya gider → link ASLA localhost olmamalı.
// APP_URL boşsa VEYA localhost/127.0.0.1/0.0.0.0 içeriyorsa (deploy env'i yanlış
// ayarlanmış olsa bile) canlı domaine düşülür. Yalnızca gerçek bir http(s) adresi
// olduğu gibi kullanılır (ör. staging domaini).
const WEB_APP_URL = getTrustedWebBaseUrl();

async function notifyVerificationCode(params: {
  email: string;
  phone: string | null;
  firstName: string;
  verificationLink: string;
  otp: string;
}): Promise<void> {
  const sentViaWhatsApp = params.phone
    ? await sendVerificationCodeWhatsApp(params.phone, params.otp)
    : false;

  if (!sentViaWhatsApp) {
    await notifyWelcomeEmail(params.email, params.firstName, params.verificationLink, params.otp);
  }
}

const publicUserSelect = {
  id: true,
  email: true,
  phone: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
  role: true,
  isVerified: true,
  isActive: true,
  mustChangePassword: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface RegisterInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role?: UserRole;
  termsAccepted: boolean;
  termsVersion: string;
}

export interface LegalRequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface UpdateMeInput {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  avatarUrl?: string | null;
}

function generateOtp(): string {
  return String(randomInt(100000, 999999));
}

function hashEmailOtp(otp: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is required');
  return createHmac('sha256', secret).update(`email-verification:${otp}`).digest('hex');
}

function hashEmailChangeOtp(otp: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is required');
  return createHmac('sha256', secret).update(`email-change:${otp}`).digest('hex');
}

function safeTokenEquals(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function generateResetToken(): string {
  return randomBytes(32).toString('hex');
}

// Şifre sıfırlama token'ı DB'de düz metin yerine SHA-256 hash olarak saklanır
// (refresh token ile aynı desen). DB/yedek sızıntısında token'lar doğrudan
// kullanılamaz; ham token yalnızca e-posta ile kullanıcıya gider.
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Kullanıcı enumeration'ını engellemek için sabit, geçerli formatta bir bcrypt
// hash'i. Kayıtlı olmayan e-postada da gerçek bir bcrypt karşılaştırması yapılır;
// böylece "kayıtlı değil" ile "yanlış şifre" arasında zamanlama farkı oluşmaz.
// Bu değer hiçbir gerçek şifreyle eşleşmez.
const DUMMY_PASSWORD_HASH = '$2b$12$dM5xfbFWsaLupmf/mkzpDelSz6.ZqPcgiI6m/fggYiJ9pQ3G9XsFG';

export class AuthService {
  async register(data: RegisterInput, requestContext: LegalRequestContext = {}) {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new AppError('Bu e-posta adresi zaten kayıtlı', 409, ErrorCodes.CONFLICT);
    }

    if (data.phone) {
      const phoneTaken = await prisma.user.findUnique({ where: { phone: data.phone } });
      if (phoneTaken) {
        throw new AppError('Bu telefon numarası zaten kayıtlı', 409, ErrorCodes.CONFLICT);
      }
    }

    const passwordHash = await hashPassword(data.password);
    const role = data.role ?? UserRole.CUSTOMER;

    let legalAcceptance: ReturnType<typeof requireCurrentLegalAcceptance>;
    try {
      legalAcceptance = requireCurrentLegalAcceptance({
        documentKey: registrationDocumentForRole(role),
        accepted: data.termsAccepted,
        version: data.termsVersion,
      });
    } catch (error) {
      throw new AppError(
        error instanceof Error ? error.message : 'Güncel sözleşmenin kabul edilmesi zorunludur',
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_HOURS * 60 * 60 * 1000);

    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: data.email,
          passwordHash,
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          role,
        },
        select: publicUserSelect,
      });

      await tx.legalAcceptance.create({
        data: {
          userId: createdUser.id,
          documentKey: legalAcceptance.documentKey,
          documentVersion: legalAcceptance.documentVersion,
          ipAddress: requestContext.ipAddress,
          userAgent: requestContext.userAgent,
          context: { role },
        },
      });

      await tx.emailVerification.create({
        data: {
          userId: createdUser.id,
          token: hashEmailOtp(otp),
          expiresAt,
        },
      });

      return createdUser;
    });

    const appUrl = WEB_APP_URL;
    const verificationLink = `${appUrl}/verify-email?token=${otp}&email=${encodeURIComponent(user.email)}`;
    void notifyVerificationCode({
      email: user.email,
      phone: user.phone,
      firstName: user.firstName,
      verificationLink,
      otp,
    });

    return user;
  }

  async verifyEmail(email: string, token: string) {
    // GÜVENLİK: OTP'yi e-postaya (hesaba) bağla. Global arama, 6 haneli bir kodu
    // tahmin eden saldırgana o kodun sahibi hesabın oturum token'larını verirdi.
    const verification = await prisma.emailVerification.findFirst({
      where: {
        token: { in: [hashEmailOtp(token), token] },
        usedAt: null,
        expiresAt: { gt: new Date() },
        user: { email },
      },
      include: { user: true },
    });

    if (!verification) {
      throw new AppError('Geçersiz veya süresi dolmuş doğrulama kodu', 400, ErrorCodes.VALIDATION_ERROR);
    }

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.emailVerification.updateMany({
        where: { id: verification.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new AppError('Geçersiz veya süresi dolmuş doğrulama kodu', 400, ErrorCodes.VALIDATION_ERROR);
      }
      await tx.user.update({
        where: { id: verification.userId },
        data: { isVerified: true },
      });
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: verification.userId },
      select: publicUserSelect,
    });

    // Doğrulama sonrası otomatik giriş için token üret
    const tokens = await generateTokens(user.id, user.email, user.role);
    return { user, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
  }

  /**
   * E-posta doğrulama kodunu yeniden gönder.
   * Güvenlik: e-posta kayıtlı olmasa veya zaten doğrulanmış olsa bile aynı
   * generic mesajı döner (enumeration'a karşı). Sadece doğrulanmamış ve aktif
   * kullanıcılar için gerçekten yeni kod üretir; eski kodlar invalidate edilir.
   */
  async resendVerification(email: string, channel?: 'whatsapp' | 'email') {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user && !user.isVerified && user.isActive) {
      const otp = generateOtp();
      const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_HOURS * 60 * 60 * 1000);
      await prisma.$transaction([
        // Bekleyen tüm OTP'leri kullanıldı olarak işaretle (yeni kod tek geçerli olsun)
        prisma.emailVerification.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        }),
        prisma.emailVerification.create({
          data: { userId: user.id, token: hashEmailOtp(otp), expiresAt },
        }),
      ]);
      const appUrl = WEB_APP_URL;
      const verificationLink = `${appUrl}/verify-email?token=${otp}&email=${encodeURIComponent(user.email)}`;

      if (channel === 'email') {
        // Kullanıcı özellikle e-posta istediyse doğrudan e-posta gönder (WhatsApp'ı bekleme)
        await notifyWelcomeEmail(user.email, user.firstName, verificationLink, otp);
      } else {
        void notifyVerificationCode({
          email: user.email,
          phone: user.phone,
          firstName: user.firstName,
          verificationLink,
          otp,
        });
      }
    }
    return {
      message:
        channel === 'email'
          ? 'Doğrulama kodunu e-posta adresinize gönderdik. Lütfen gelen kutunuzu ve Spam klasörünüzü kontrol edin.'
          : 'Eğer e-posta adresiniz kayıtlı ve henüz doğrulanmadıysa yeni bir doğrulama kodu gönderdik.',
    };
  }

  async login(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      // Zamanlamayı eşitlemek için gerçek kullanıcıdaki gibi bir bcrypt karşılaştırması
      // yap, ardından "yanlış şifre" ile AYNI 401'i dön. Böylece HTTP durumu (404 vs 401)
      // ve süre üzerinden e-posta kayıtlı mı anlaşılamaz.
      await comparePassword(password, DUMMY_PASSWORD_HASH);
      throw new AppError('E-posta veya şifre hatalı', 401, ErrorCodes.UNAUTHORIZED);
    }

    const passwordValid = await comparePassword(password, user.passwordHash);
    if (!passwordValid) {
      throw new AppError('E-posta veya şifre hatalı', 401, ErrorCodes.UNAUTHORIZED);
    }

    if (!user.isVerified) {
      throw new AppError(
        'Hesabınız doğrulanmamış. WhatsApp veya e-posta ile gönderilen doğrulama kodunu kullanın.',
        403,
        ErrorCodes.FORBIDDEN,
      );
    }

    if (!user.isActive) {
      throw new AppError('Hesabınız devre dışı bırakılmış', 403, ErrorCodes.FORBIDDEN);
    }

    const tokens = await generateTokens(user.id, user.email, user.role);

    return {
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        isVerified: user.isVerified,
        isActive: user.isActive,
        mustChangePassword: user.mustChangePassword,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  /** Giriş yapmış kullanıcı: mevcut şifre + yeni şifre. Başarıda taze token döner (oturum düşmez). */
  /**
   * Kullanicinin KENDI hesabini silmesi.
   *
   * Geri alinamaz oldugu icin sifre dogrulamasi zorunlu: oturumu ele geciren
   * biri tek istekle hesabi kapatamamali. Isletme SAHIBI bu uctan silinemez;
   * isletme silme admin onayli talep akisindadir (deletion-requests).
   *
   * Personel (STAFF) hesaplarinda isletmeye dokunulmaz; yalnizca kisinin kendi
   * kaydi anonimlesir. Kisisel veriler temizlenir, e-posta ve telefon serbest
   * kalir; randevu/tahsilat kayitlari muhasebe izi olarak korunur.
   */
  async deleteOwnAccount(userId: string, password: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        passwordHash: true,
        ownedBusiness: { select: { id: true, name: true, isActive: true } },
      },
    });
    if (!user) {
      throw new AppError('Kullanıcı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    if (user.role === 'ADMIN') {
      throw new AppError('Admin hesabı bu yoldan silinemez', 400, ErrorCodes.BAD_REQUEST);
    }

    const valid = await comparePassword(password, user.passwordHash);
    if (!valid) {
      throw new AppError('Şifreniz hatalı', 400, ErrorCodes.VALIDATION_ERROR);
    }

    // Isletme sahibi icin dogrudan silme KAPALI: isletme verisi (randevular,
    // adisyonlar, musteriler) ancak admin onayli talep akisiyla silinir
    // (POST /api/businesses/:id/deletion-request). Eski surum istemciler bu
    // ucu cagirirsa acik mesajla yonlendirilir. Isletmesi olmayan musteri ve
    // personel hesaplari magaza kurali geregi aninda silinmeye devam eder.
    //
    // ISTISNA: isletme daha once admin onayiyla anonimlesmis ama sahip hesabi
    // ayakta kalmissa (bu duzeltmeden onceki onaylar) business satiri hala
    // ownedBusiness olarak gorunur; kosulu "aktif/anonimlesmemis isletme" ile
    // sinirlamazsak sahip hesabini hicbir yoldan silemez (sonsuz 422).
    if (user.ownedBusiness && !isBusinessAlreadyDeleted(user.ownedBusiness)) {
      throw new AppError(
        'İşletme hesapları doğrudan silinemez. Lütfen "İşletmeyi Sil" ile silme talebi oluşturun; talebiniz admin onayından sonra işleme alınır.',
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }

    try {
      // Silme degil anonimlestirme: `package_ledger_entries` uzerindeki
      // append-only tetikleyici paket hareketlerinin silinmesini reddediyor
      // (P0001). Kisisel veriler temizlenir, muhasebe izi korunur.
      // Buraya isletmesi olmayan ya da isletmesi ZATEN anonimlesmis hesaplar
      // ulasir (ustteki 422); isletme tekrar anonimlestirilmez.
      await anonymizeUserAccount(prisma, userId);
    } catch (error) {
      // Tam hata sunucu loguna: AppError'a sarilinca yigin kayboluyor.
      console.error('[silme] islem basarisiz', error);
      // Prisma'nin hata kodunu mesaja tasiyoruz: aksi halde her sorun ayni
      // "Sunucu hatasi" olarak gorunuyor ve sebebi loglara bakmadan
      // anlasilamiyordu (P2003 = yabanci anahtar, P2028 = islem zaman asimi).
      // `runSteps` hangi adimda dusuldugunu mesaja yaziyor; onu aktariyoruz.
      const err = error as { code?: string; message?: string };
      const detail = (err.message ?? '').split('\n').filter(Boolean).slice(-1)[0]
        || err.code
        || 'bilinmeyen hata';
      throw new AppError(`Hesap silinemedi: ${detail}`, 500, ErrorCodes.INTERNAL_ERROR);
    }

    // Refresh token kullanici satirinda tutuluyor; kayit silindigi icin ayrica
    // iptal etmeye gerek yok. `revokeRefreshToken` burada cagrilirsa silinmis
    // kaydi guncellemeye calisip hata firlatiyor ve islem basarili olmasina
    // ragmen kullaniciya "Sunucu hatasi" donuyordu.
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError('Kullanıcı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    const valid = await comparePassword(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError('Mevcut şifreniz hatalı', 400, ErrorCodes.VALIDATION_ERROR);
    }
    const passwordHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false },
    });
    // Sifre degisikliginde diger cihazlardaki oturumlari guvenlik icin kapat.
    await revokeRefreshToken(user.id);
    return generateTokens(user.id, user.email, user.role);
  }

  async requestEmailChange(userId: string, currentPassword: string, newEmail: string) {
    const normalizedEmail = newEmail.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError('Kullanıcı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const valid = await comparePassword(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError('Mevcut şifreniz hatalı', 400, ErrorCodes.VALIDATION_ERROR);
    }

    if (user.email.toLowerCase() === normalizedEmail) {
      throw new AppError('Yeni e-posta mevcut e-posta ile aynı olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new AppError('Bu e-posta adresi başka bir hesapta kayıtlı', 409, ErrorCodes.CONFLICT);
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + EMAIL_CHANGE_MINUTES * 60 * 1000);

    await prisma.$transaction([
      prisma.emailChangeRequest.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.emailChangeRequest.create({
        data: {
          userId,
          newEmail: normalizedEmail,
          tokenHash: hashEmailChangeOtp(otp),
          expiresAt,
        },
      }),
    ]);

    void notifyEmailChangeCode(normalizedEmail, user.firstName, otp);
    return {
      newEmail: normalizedEmail,
      expiresAt,
      message: 'Yeni e-posta adresine doğrulama kodu gönderdik.',
    };
  }

  async confirmEmailChange(userId: string, token: string) {
    const request = await prisma.emailChangeRequest.findFirst({
      where: {
        userId,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      include: { user: true },
    });

    if (!request || request.attemptCount >= MAX_EMAIL_CHANGE_ATTEMPTS) {
      throw new AppError('Geçersiz veya süresi dolmuş doğrulama kodu', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const submittedHash = hashEmailChangeOtp(token);
    if (!safeTokenEquals(request.tokenHash, submittedHash)) {
      const nextAttemptCount = request.attemptCount + 1;
      await prisma.emailChangeRequest.updateMany({
        where: { id: request.id, usedAt: null },
        data: {
          attemptCount: { increment: 1 },
          ...(nextAttemptCount >= MAX_EMAIL_CHANGE_ATTEMPTS ? { usedAt: new Date() } : {}),
        },
      });
      throw new AppError('Geçersiz veya süresi dolmuş doğrulama kodu', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const duplicate = await prisma.user.findUnique({ where: { email: request.newEmail } });
    if (duplicate && duplicate.id !== userId) {
      throw new AppError('Bu e-posta adresi başka bir hesapta kayıtlı', 409, ErrorCodes.CONFLICT);
    }

    const oldEmail = request.user.email;
    const firstName = request.user.firstName;
    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.emailChangeRequest.updateMany({
        where: {
          id: request.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
          attemptCount: { lt: MAX_EMAIL_CHANGE_ATTEMPTS },
        },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new AppError('Geçersiz veya süresi dolmuş doğrulama kodu', 400, ErrorCodes.VALIDATION_ERROR);
      }
      await tx.emailChangeRequest.updateMany({
        where: { userId, id: { not: request.id }, usedAt: null },
        data: { usedAt: new Date() },
      });
      return tx.user.update({
        where: { id: userId },
        data: { email: request.newEmail, isVerified: true },
        select: publicUserSelect,
      });
    });

    await revokeRefreshToken(userId);
    void notifyEmailChangedSecurity(oldEmail, firstName, request.newEmail);
    const tokens = await generateTokens(updated.id, updated.email, updated.role);
    return { user: updated, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
  }

  async refreshToken(refreshToken: string) {
    let payload;
    try {
      payload = await verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError('Geçersiz veya süresi dolmuş refresh token', 401, ErrorCodes.UNAUTHORIZED);
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive) {
      await revokeSession(payload.userId, payload.sessionId);
      throw new AppError('Hesap bulunamadı veya devre dışı', 401, ErrorCodes.UNAUTHORIZED);
    }

    const tokens = await generateTokens(user.id, user.email, user.role, payload.sessionId);

    return tokens;
  }

  async logout(userId: string, sessionId?: string, deviceToken?: string) {
    const tokenFilter = sessionId && deviceToken
      ? { OR: [{ sessionId }, { token: deviceToken }] }
      : sessionId
        ? { sessionId }
        : deviceToken
          ? { token: deviceToken }
          : {};

    await prisma.deviceToken.updateMany({
      where: {
        userId,
        isActive: true,
        ...tokenFilter,
      },
      // Cihaz genel duyuruları almaya devam eder; yalnızca hesaptan ayrılır.
      data: { userId: null, sessionId: null },
    });
    await revokeSession(userId, sessionId);
  }

  async forgotPassword(email: string) {
    const user = await prisma.user.findUnique({ where: { email } });

    if (user) {
      const token = generateResetToken();
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_HOURS * 60 * 60 * 1000);

      await prisma.passwordReset.create({
        data: {
          userId: user.id,
          token: hashToken(token), // DB'de hash saklanır; ham token e-posta ile gider
          expiresAt,
        },
      });

      const appUrl = WEB_APP_URL;
      const resetUrl = `${appUrl}/reset-password?token=${token}`;
      void notifyPasswordResetEmail(user.email, user.firstName, resetUrl);
    }

    return {
      message:
        'E-posta adresiniz kayıtlıysa şifre sıfırlama bağlantısı gönderildi. Gelen kutunuzu kontrol edin.',
    };
  }

  async resetPassword(token: string, newPassword: string) {
    const reset = await prisma.passwordReset.findFirst({
      where: {
        token: hashToken(token), // gelen ham token'ı hash'leyip sakladığımız hash ile eşle
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!reset) {
      throw new AppError('Geçersiz veya süresi dolmuş sıfırlama token\'ı', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const passwordHash = await hashPassword(newPassword);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: reset.userId },
        data: { passwordHash },
      }),
      prisma.passwordReset.update({
        where: { id: reset.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await revokeRefreshToken(reset.userId);
  }

  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...publicUserSelect,
        ownedBusiness: {
          include: {
            address: true,
            category: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
        staffProfiles: {
          where: { isActive: true },
          take: 1,
          include: {
            business: {
              include: {
                address: true,
                category: {
                  select: { id: true, name: true, slug: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new AppError('Kullanıcı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const { staffProfiles, ...rest } = user;
    const staffBusiness = staffProfiles[0]?.business ?? null;

    return {
      ...rest,
      ownedBusiness: rest.ownedBusiness ?? staffBusiness,
      // Istemciler kendi yetkilerini /staff/manage listesinde bu id ile
      // bulur; sahip icin de kendi personel satiridir. Gonderilmezse
      // personel kendini taniyamayip tum ekranlari kilitli gorur.
      staffId: staffProfiles[0]?.id ?? null,
    };
  }

  async updateMe(userId: string, data: UpdateMeInput) {
    if (data.phone) {
      const phoneTaken = await prisma.user.findFirst({
        where: { phone: data.phone, NOT: { id: userId } },
      });
      if (phoneTaken) {
        throw new AppError('Bu telefon numarası başka bir hesapta kayıtlı', 409, ErrorCodes.CONFLICT);
      }
    }

    return prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.firstName !== undefined && { firstName: data.firstName }),
        ...(data.lastName !== undefined && { lastName: data.lastName }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
      },
      select: {
        ...publicUserSelect,
        ownedBusiness: {
          include: {
            address: true,
            category: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
      },
    });
  }
}

export const authService = new AuthService();
