import { prisma } from '@appointly/database';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

const MAX_IMAGES = 6;

/** Salon galerisi tek anahtarla yonetilir: ekleme, silme, siralama. */
async function assertCanManageGallery(businessId: string, userId: string, role: string) {
  await assertBusinessMember(businessId, userId, role);
  const scope = await resolveViewerScope(businessId, userId, role);
  assertPermission(scope, STAFF_PERMISSIONS.GALLERY_MANAGE);
}

export class BusinessImagesService {
  async list(businessId: string) {
    return prisma.businessImage.findMany({
      where: { businessId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async add(businessId: string, userId: string, role: string, url: string) {
    await assertCanManageGallery(businessId, userId, role);

    const count = await prisma.businessImage.count({ where: { businessId } });
    if (count >= MAX_IMAGES) {
      throw new AppError(`Maksimum ${MAX_IMAGES} galeri fotoğrafı eklenebilir`, 400, ErrorCodes.BAD_REQUEST);
    }

    return prisma.businessImage.create({
      data: { businessId, url, sortOrder: count },
    });
  }

  async remove(businessId: string, imageId: string, userId: string, role: string) {
    await assertCanManageGallery(businessId, userId, role);

    const image = await prisma.businessImage.findFirst({
      where: { id: imageId, businessId },
    });
    if (!image) throw new AppError('Fotoğraf bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await prisma.businessImage.delete({ where: { id: imageId } });
    return { deleted: true };
  }

  async reorder(businessId: string, userId: string, role: string, ids: string[]) {
    await assertCanManageGallery(businessId, userId, role);

    await prisma.$transaction(
      ids.map((id, index) =>
        prisma.businessImage.updateMany({
          where: { id, businessId },
          data: { sortOrder: index },
        }),
      ),
    );

    return this.list(businessId);
  }
}

export const businessImagesService = new BusinessImagesService();
