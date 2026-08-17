import { Router } from 'express';
import { authenticate } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import {
  ALL_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  OWNER_ALWAYS_ALLOWED,
  PERMISSION_LABELS,
} from '../../lib/staff-permissions.js';

export const staffPermissionsRouter = Router();

/**
 * Yetki katalogu — arayuz yetki ekranini bundan cizer.
 *
 * Katalog sunucuda tek yerde (lib/staff-permissions.ts); istemciye kopyalanmis
 * bir liste tutulsaydi ikisi zamanla birbirinden kayar ve ekranda gorunen
 * yetki ile sunucunun uyguladigi yetki farklilasirdi.
 *
 * Kimlik dogrulama var ama YETKI ARANMIYOR: katalog kisisel veri icermez,
 * yalnizca hangi yetkilerin var oldugunu soyler. Kimin neye sahip oldugu
 * ayri bir uctan (personel listesi) gelir.
 *
 * Gruplar arayuzdeki siralamayi da belirler; katalogdaki tanim sirasi korunur.
 */
staffPermissionsRouter.get(
  '/',
  authenticate,
  asyncHandler(async (_req, res) => {
    const gruplar: Array<{
      group: string;
      permissions: Array<{ key: string; label: string; description: string }>;
    }> = [];

    for (const key of ALL_PERMISSIONS) {
      const meta = PERMISSION_LABELS[key];
      let grup = gruplar.find((g) => g.group === meta.group);
      if (!grup) {
        grup = { group: meta.group, permissions: [] };
        gruplar.push(grup);
      }
      grup.permissions.push({
        key,
        label: meta.label,
        description: meta.description,
      });
    }

    res.setHeader('Cache-Control', 'private, max-age=3600');
    sendSuccess(res, {
      groups: gruplar,
      defaults: DEFAULT_STAFF_PERMISSIONS,
      // Isletme sahibi kendini kisitlarken bu anahtarlari kapatamaz; arayuz
      // onlari kilitli gosterir. Sunucu da ayrica reddeder (assertCanGrant).
      ownerLocked: OWNER_ALWAYS_ALLOWED,
    });
  }),
);
