import { AdminAuditTargetType, DevicePlatform, type Prisma } from '@prisma/client';
import { prisma } from '@appointly/database';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { compareAppVersions, isValidAppVersion } from '../../utils/app-version.js';

const POLICY_CACHE_TTL_MS = 30_000;
const policyCache = new Map<
  DevicePlatform,
  { expiresAt: number; value: MobileReleasePolicyRecord }
>();

const STORE_HOSTS: Record<DevicePlatform, string> = {
  IOS: 'apps.apple.com',
  ANDROID: 'play.google.com',
};

type MobileReleasePolicyRecord = Awaited<ReturnType<typeof fetchPolicy>>;

export interface UpdateMobileReleasePolicyInput {
  minimumVersion?: string;
  latestVersion?: string;
  storeUrl?: string;
  forceUpdateTitle?: string;
  forceUpdateMessage?: string;
  recommendedUpdateEnabled?: boolean;
  maintenanceMode?: boolean;
  confirmMinimumVersionChange?: boolean;
}

function assertStoreUrl(platform: DevicePlatform, value: string): void {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new AppError('Magaza baglantisi gecersiz', 400, ErrorCodes.VALIDATION_ERROR);
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== STORE_HOSTS[platform]) {
    throw new AppError(
      platform === DevicePlatform.IOS
        ? 'iOS baglantisi apps.apple.com adresinde olmali'
        : 'Android baglantisi play.google.com adresinde olmali',
      400,
      ErrorCodes.VALIDATION_ERROR,
    );
  }
}

async function fetchPolicy(platform: DevicePlatform) {
  const policy = await prisma.mobileReleasePolicy.findUnique({ where: { platform } });
  if (!policy) {
    throw new AppError('Mobil surum politikasi bulunamadi', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  return policy;
}

async function getCachedPolicy(platform: DevicePlatform) {
  const cached = policyCache.get(platform);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = await fetchPolicy(platform);
  policyCache.set(platform, { value, expiresAt: Date.now() + POLICY_CACHE_TTL_MS });
  return value;
}

function invalidatePolicy(platform: DevicePlatform): void {
  policyCache.delete(platform);
}

export class MobileReleaseService {
  async getPolicy(platform: DevicePlatform) {
    return getCachedPolicy(platform);
  }

  async getClientConfig(input: {
    platform: DevicePlatform;
    version: string;
    build: string | null;
  }) {
    if (!isValidAppVersion(input.version)) {
      throw new AppError('Uygulama surumu gecersiz', 400, ErrorCodes.VALIDATION_ERROR);
    }
    const policy = await getCachedPolicy(input.platform);
    const minimumComparison = compareAppVersions(input.version, policy.minimumVersion);
    const latestComparison = compareAppVersions(input.version, policy.latestVersion);

    return {
      platform: input.platform === DevicePlatform.IOS ? 'ios' : 'android',
      installedVersion: input.version,
      installedBuild: input.build,
      minimumVersion: policy.minimumVersion,
      latestVersion: policy.latestVersion,
      updateRequired: minimumComparison < 0,
      updateRecommended:
        minimumComparison >= 0 && latestComparison < 0 && policy.recommendedUpdateEnabled,
      maintenanceMode: policy.maintenanceMode,
      storeUrl: policy.storeUrl,
      title: policy.forceUpdateTitle,
      message: policy.forceUpdateMessage,
      checkedAt: new Date().toISOString(),
    };
  }

  async listPolicies() {
    return prisma.mobileReleasePolicy.findMany({
      orderBy: { platform: 'asc' },
      include: {
        updatedBy: { select: { firstName: true, lastName: true, email: true } },
      },
    });
  }

  async updatePolicy(
    platform: DevicePlatform,
    input: UpdateMobileReleasePolicyInput,
    actorAdminId: string,
  ) {
    const current = await fetchPolicy(platform);
    const minimumVersion = input.minimumVersion ?? current.minimumVersion;
    const latestVersion = input.latestVersion ?? current.latestVersion;
    const storeUrl = input.storeUrl ?? current.storeUrl;

    if (!isValidAppVersion(minimumVersion) || !isValidAppVersion(latestVersion)) {
      throw new AppError(
        'Surumler major.minor.patch formatinda olmali',
        400,
        ErrorCodes.VALIDATION_ERROR,
      );
    }
    if (compareAppVersions(minimumVersion, latestVersion) > 0) {
      throw new AppError(
        'Minimum surum son surumden buyuk olamaz',
        400,
        ErrorCodes.VALIDATION_ERROR,
      );
    }
    if (
      input.minimumVersion !== undefined &&
      input.minimumVersion !== current.minimumVersion &&
      input.confirmMinimumVersionChange !== true
    ) {
      throw new AppError(
        'Minimum surum degisikligi icin onay gerekli',
        400,
        ErrorCodes.VALIDATION_ERROR,
      );
    }
    assertStoreUrl(platform, storeUrl);

    const changedFields = Object.entries(input)
      .filter(([key, value]) => key !== 'confirmMinimumVersionChange' && value !== undefined)
      .map(([key]) => key);

    const updated = await prisma.$transaction(async (tx) => {
      const policy = await tx.mobileReleasePolicy.update({
        where: { platform },
        data: {
          ...(input.minimumVersion !== undefined && { minimumVersion: input.minimumVersion }),
          ...(input.latestVersion !== undefined && { latestVersion: input.latestVersion }),
          ...(input.storeUrl !== undefined && { storeUrl: input.storeUrl }),
          ...(input.forceUpdateTitle !== undefined && { forceUpdateTitle: input.forceUpdateTitle }),
          ...(input.forceUpdateMessage !== undefined && {
            forceUpdateMessage: input.forceUpdateMessage,
          }),
          ...(input.recommendedUpdateEnabled !== undefined && {
            recommendedUpdateEnabled: input.recommendedUpdateEnabled,
          }),
          ...(input.maintenanceMode !== undefined && { maintenanceMode: input.maintenanceMode }),
          updatedById: actorAdminId,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorAdminId,
          targetType: AdminAuditTargetType.SYSTEM,
          targetId: policy.id,
          targetLabel: `${platform} mobil surum politikasi`,
          action: 'mobile-release-policy.updated',
          metadata: {
            platform,
            changedFields,
            previous: {
              minimumVersion: current.minimumVersion,
              latestVersion: current.latestVersion,
              maintenanceMode: current.maintenanceMode,
            },
            next: {
              minimumVersion: policy.minimumVersion,
              latestVersion: policy.latestVersion,
              maintenanceMode: policy.maintenanceMode,
            },
          } satisfies Prisma.InputJsonValue,
        },
      });
      return policy;
    });

    invalidatePolicy(platform);
    return updated;
  }
}

export const mobileReleaseService = new MobileReleaseService();
