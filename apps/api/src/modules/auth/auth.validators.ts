import { body } from 'express-validator';
import { UserRole } from '@prisma/client';
import { isAllowedStoredImageUrl } from '../../utils/url-validation.js';

const ALLOWED_REGISTER_ROLES = [UserRole.CUSTOMER, UserRole.BUSINESS_OWNER] as const;

function isValidPhone(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

const passwordRules = body('password')
  .isString()
  .isLength({ min: 8 })
  .withMessage('Sifre en az 8 karakter olmalidir')
  .matches(/[A-Z]/)
  .withMessage('Sifre en az bir buyuk harf icermelidir')
  .matches(/[a-z]/)
  .withMessage('Sifre en az bir kucuk harf icermelidir')
  .matches(/\d/)
  .withMessage('Sifre en az bir rakam icermelidir');

export const registerValidator = [
  body('email').isEmail().withMessage('Gecerli bir e-posta adresi girin').normalizeEmail(),
  passwordRules,
  body('firstName').trim().notEmpty().withMessage('Ad zorunludur').isLength({ max: 100 }),
  body('lastName').trim().notEmpty().withMessage('Soyad zorunludur').isLength({ max: 100 }),
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Telefon zorunludur')
    .custom(isValidPhone)
    .withMessage('Gecerli bir telefon girin'),
  body('role')
    .optional()
    .isIn(ALLOWED_REGISTER_ROLES)
    .withMessage(`Rol yalnizca ${ALLOWED_REGISTER_ROLES.join(' veya ')} olabilir`),
  body('termsAccepted')
    .custom((value) => value === true)
    .withMessage('Guncel uyelik sozlesmesinin kabul edilmesi zorunludur'),
  body('termsVersion').isString().trim().notEmpty().withMessage('Sozlesme surumu zorunludur'),
];

export const loginValidator = [
  body('email').isEmail().withMessage('Gecerli bir e-posta adresi girin').normalizeEmail(),
  body('password').notEmpty().withMessage('Sifre zorunludur'),
];

export const verifyEmailValidator = [
  body('email').isEmail().withMessage('Gecerli bir e-posta adresi girin').normalizeEmail(),
  body('token')
    .trim()
    .notEmpty()
    .withMessage('Dogrulama kodu zorunludur')
    .isLength({ min: 6, max: 6 })
    .withMessage('Dogrulama kodu 6 haneli olmalidir')
    .isNumeric()
    .withMessage('Dogrulama kodu yalnizca rakam icermelidir'),
];

export const refreshTokenValidator = [
  body('refreshToken').optional().isString().trim().notEmpty().withMessage('Gecersiz refresh token'),
];

export const logoutValidator = [
  body('deviceToken')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 512 })
    .withMessage('Gecersiz cihaz tokeni'),
];

export const forgotPasswordValidator = [
  body('email').isEmail().withMessage('Gecerli bir e-posta adresi girin').normalizeEmail(),
];

export const resendVerificationValidator = [
  body('email').isEmail().withMessage('Gecerli bir e-posta adresi girin').normalizeEmail(),
  body('channel').optional().isIn(['email', 'whatsapp']).withMessage('Gecersiz iletim kanali'),
];

export const resetPasswordValidator = [
  body('token').trim().notEmpty().withMessage("Sifirlama token'i zorunludur"),
  body('newPassword')
    .isString()
    .isLength({ min: 8 })
    .withMessage('Yeni sifre en az 8 karakter olmalidir')
    .matches(/[A-Z]/)
    .withMessage('Yeni sifre en az bir buyuk harf icermelidir')
    .matches(/[a-z]/)
    .withMessage('Yeni sifre en az bir kucuk harf icermelidir')
    .matches(/\d/)
    .withMessage('Yeni sifre en az bir rakam icermelidir'),
];

export const changePasswordValidator = [
  body('currentPassword').isString().notEmpty().withMessage('Mevcut sifre zorunludur'),
  body('newPassword')
    .isString()
    .isLength({ min: 8 })
    .withMessage('Yeni sifre en az 8 karakter olmalidir')
    .matches(/[A-Z]/)
    .withMessage('Yeni sifre en az bir buyuk harf icermelidir')
    .matches(/[a-z]/)
    .withMessage('Yeni sifre en az bir kucuk harf icermelidir')
    .matches(/\d/)
    .withMessage('Yeni sifre en az bir rakam icermelidir'),
];

export const requestEmailChangeValidator = [
  body('currentPassword').isString().notEmpty().withMessage('Mevcut sifre zorunludur'),
  body('newEmail').isEmail().withMessage('Gecerli bir e-posta adresi girin').normalizeEmail(),
];

export const confirmEmailChangeValidator = [
  body('token')
    .trim()
    .notEmpty()
    .withMessage('Dogrulama kodu zorunludur')
    .isLength({ min: 6, max: 6 })
    .withMessage('Dogrulama kodu 6 haneli olmalidir')
    .isNumeric()
    .withMessage('Dogrulama kodu yalnizca rakam icermelidir'),
];

export const updateMeValidator = [
  body('firstName').optional().trim().notEmpty().isLength({ max: 100 }),
  body('lastName').optional().trim().notEmpty().isLength({ max: 100 }),
  body('phone')
    .optional({ values: 'falsy' })
    .custom(isValidPhone)
    .withMessage('Gecerli bir telefon girin'),
  body('avatarUrl')
    .optional({ values: 'null' })
    .custom(isAllowedStoredImageUrl)
    .withMessage('Avatar yalnızca Randvy görsel yükleme alanından seçilebilir'),
];
