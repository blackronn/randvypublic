import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DevicePlatform } from '@prisma/client';

const { getPolicy } = vi.hoisted(() => ({ getPolicy: vi.fn() }));

vi.mock('../modules/mobile-release/mobile-release.service.js', () => ({
  mobileReleaseService: { getPolicy },
}));

import { enforceMobileVersion } from './mobile-version.js';

function request(headers: Record<string, string>) {
  const normalized = Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );
  return {
    get: (name: string) => normalized[name.toLowerCase()],
  } as never;
}

function response() {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  return { value: { status, json } as never, status, json };
}

const basePolicy = {
  minimumVersion: '1.0.2',
  latestVersion: '1.0.2',
  storeUrl: 'https://apps.apple.com/tr/app/randvy/id6792024039',
  forceUpdateTitle: "Randvy'yi güncelle",
  forceUpdateMessage: 'Güncel sürümü yükle.',
  maintenanceMode: false,
};

describe('mobile version middleware', () => {
  beforeEach(() => {
    getPolicy.mockReset();
    getPolicy.mockResolvedValue(basePolicy);
  });

  it('does not affect web traffic', async () => {
    const next = vi.fn();
    await enforceMobileVersion(request({}), response().value, next);
    expect(next).toHaveBeenCalledOnce();
    expect(getPolicy).not.toHaveBeenCalled();
  });

  it('keeps legacy mobile clients without version headers working during transition', async () => {
    const next = vi.fn();
    await enforceMobileVersion(request({ 'X-Randvy-Client': 'mobile' }), response().value, next);
    expect(next).toHaveBeenCalledOnce();
    expect(getPolicy).not.toHaveBeenCalled();
  });

  it('returns 426 for a mobile version below the minimum', async () => {
    const next = vi.fn();
    const res = response();
    await enforceMobileVersion(
      request({
        'X-Randvy-Client': 'mobile',
        'X-App-Platform': 'ios',
        'X-App-Version': '1.0.1',
      }),
      res.value,
      next,
    );

    expect(getPolicy).toHaveBeenCalledWith(DevicePlatform.IOS);
    expect(res.status).toHaveBeenCalledWith(426);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'APP_UPDATE_REQUIRED' }),
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('lets the minimum version continue', async () => {
    const next = vi.fn();
    await enforceMobileVersion(
      request({
        'X-Randvy-Client': 'mobile',
        'X-App-Platform': 'ios',
        'X-App-Version': '1.0.2',
      }),
      response().value,
      next,
    );
    expect(next).toHaveBeenCalledOnce();
  });
});
