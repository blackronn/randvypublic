import { DevicePlatform } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { compareAppVersions, isValidAppVersion } from '../utils/app-version.js';
import { mobileReleaseService } from '../modules/mobile-release/mobile-release.service.js';

function resolvePlatform(value: string | undefined): DevicePlatform | null {
  if (value?.toLowerCase() === 'ios') return DevicePlatform.IOS;
  if (value?.toLowerCase() === 'android') return DevicePlatform.ANDROID;
  return null;
}

export async function enforceMobileVersion(req: Request, res: Response, next: NextFunction) {
  if (req.get('x-randvy-client') !== 'mobile') {
    next();
    return;
  }

  const platform = resolvePlatform(req.get('x-app-platform'));
  const version = req.get('x-app-version');

  // Eski binary'ler bu basliklari gondermiyor. Ilk gecis doneminde bunlari
  // kilitlemeyip yalnizca yeni istemciler icin surum politikasini uygulariz.
  if (!platform || !version || !isValidAppVersion(version)) {
    next();
    return;
  }

  try {
    const policy = await mobileReleaseService.getPolicy(platform);
    if (policy.maintenanceMode) {
      res.status(503).json({
        success: false,
        data: { platform: platform === DevicePlatform.IOS ? 'ios' : 'android' },
        error: 'APP_MAINTENANCE',
        message: 'Randvy kisa sureli bakimda. Lutfen biraz sonra tekrar deneyin.',
      });
      return;
    }

    if (compareAppVersions(version, policy.minimumVersion) < 0) {
      res.status(426).json({
        success: false,
        data: {
          minimumVersion: policy.minimumVersion,
          latestVersion: policy.latestVersion,
          storeUrl: policy.storeUrl,
          title: policy.forceUpdateTitle,
        },
        error: 'APP_UPDATE_REQUIRED',
        message: policy.forceUpdateMessage,
      });
      return;
    }
    next();
  } catch (error) {
    // Surum politikasi DB'den okunamazsa tum mobil trafigi kilitleme.
    console.error('[mobile-version] Politika kontrol edilemedi:', error);
    next();
  }
}
