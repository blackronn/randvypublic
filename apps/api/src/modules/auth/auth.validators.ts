import { body } from 'express-validator';
import { UserRole } from '@prisma/client';

const ALLOWED_REGISTER_ROLES = [UserRole.CUSTOMER, UserRole.BUSINESS_OWNER] as const;

const passwordRules = body('password')
  .isString()
  .isLength({ min: 8 })
  .withMessage('Şifre en az 8 karakter olmalıdır')
  .matches(/[A-Z]/)
  .withMessage('Şifre en az bir büyük harf içermelidir')
  .matches(/[a-z]/)
  .withMessage('Şifre en az bir küçük harf içermelidir')
  .matches(/\d/)
  .withMessage('Şifre en az bir rakam içermelidir');

export const registerValidator = [
  body('email').isEmail().withMessage('Geçerli bir e-posta adresi girin').normalizeEmail(),
  passwordRules,
  body('firstName').trim().notEmpty().withMessage('Ad zorunludur').isLength({ max: 100 }),
  body('lastName').trim().notEmpty().withMessage('Soyad zorunludur').isLength({ max: 100 }),
  body('phone').trim().notEmpty().withMessage('Telefon zorunludur').isMobilePhone('any').withMessage('Geçerli bir telefon girin'),
  body('role')
    .optional()
    .isIn(ALLOWED_REGISTER_ROLES)
    .withMessage(`Rol yalnızca ${ALLOWED_REGISTER_ROLES.join(' veya ')} olabilir`),
  body('termsAccepted')
    .custom((value) => value === true)
    .withMessage('Güncel üyelik sözleşmesinin kabul edilmesi zorunludur'),
  body('termsVersion').isString().trim().notEmpty().withMessage('Sözleşme sürümü zorunludur'),
];

export const loginValidator = [
  body('email').isEmail().withMessage('Geçerli bir e-posta adresi girin').normalizeEmail(),
  body('password').notEmpty().withMessage('Şifre zorunludur'),
];

export const verifyEmailValidator = [
  // GÜVENLİK: OTP'yi hesaba bağlamak için email zorunlu. Aksi halde 6 haneli kod
  // global aranıyordu → herhangi bir geçerli kodu tahmin eden, o hesabın oturumunu alırdı.
  body('email').isEmail().withMessage('Geçerli bir e-posta adresi girin').normalizeEmail(),
  body('token')
    .trim()
    .notEmpty()
    .withMessage('Doğrulama kodu zorunludur')
    .isLength({ min: 6, max: 6 })
    .withMessage('Doğrulama kodu 6 haneli olmalıdır')
    .isNumeric()
    .withMessage('Doğrulama kodu yalnızca rakam içermelidir'),
];

export const refreshTokenValidator = [
  body('refreshToken').trim().notEmpty().withMessage('Refresh token zorunludur'),
];

export const forgotPasswordValidator = [
  body('email').isEmail().withMessage('Geçerli bir e-posta adresi girin').normalizeEmail(),
];

export const resetPasswordValidator = [
  body('token').trim().notEmpty().withMessage('Sıfırlama token\'ı zorunludur'),
  body('newPassword')
    .isString()
    .isLength({ min: 8 })
    .withMessage('Yeni şifre en az 8 karakter olmalıdır')
    .matches(/[A-Z]/)
    .withMessage('Yeni şifre en az bir büyük harf içermelidir')
    .matches(/[a-z]/)
    .withMessage('Yeni şifre en az bir küçük harf içermelidir')
    .matches(/\d/)
    .withMessage('Yeni şifre en az bir rakam içermelidir'),
];

export const changePasswordValidator = [
  body('currentPassword').isString().notEmpty().withMessage('Mevcut şifre zorunludur'),
  body('newPassword')
    .isString()
    .isLength({ min: 8 })
    .withMessage('Yeni şifre en az 8 karakter olmalıdır')
    .matches(/[A-Z]/)
    .withMessage('Yeni şifre en az bir büyük harf içermelidir')
    .matches(/[a-z]/)
    .withMessage('Yeni şifre en az bir küçük harf içermelidir')
    .matches(/\d/)
    .withMessage('Yeni şifre en az bir rakam içermelidir'),
];

export const updateMeValidator = [
  body('firstName').optional().trim().notEmpty().isLength({ max: 100 }),
  body('lastName').optional().trim().notEmpty().isLength({ max: 100 }),
  body('phone').optional({ values: 'falsy' }).isMobilePhone('any'),
  body('avatarUrl').optional({ values: 'null' }).isURL().withMessage('Geçerli bir avatar URL girin'),
];
