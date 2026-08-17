import { prisma } from '@appointly/database';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

export interface CreateCategoryInput {
  name: string;
  icon?: string;
  sortOrder?: number;
  /** Kategorinin bagli oldugu bolum. Bos = "Genel": her bolumde gecerli. */
  sectionId?: string | null;
}

export interface UpdateCategoryInput {
  name?: string;
  icon?: string | null;
  sortOrder?: number;
  sectionId?: string | null;
}

/**
 * Bolum kimliginin bu isletmeye ait oldugunu dogrular. Baska bir isletmenin
 * bolum kimligi kategoriye yazilamamali.
 */
async function assertSectionBelongsToBusiness(businessId: string, sectionId?: string | null) {
  if (!sectionId) return;
  const section = await prisma.section.findFirst({
    where: { id: sectionId, businessId },
    select: { id: true },
  });
  if (!section) throw new AppError('Bölüm bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
}

/** Kategori yazma uclarinin tamami tek anahtara bagli: CATEGORIES_MANAGE. */
async function assertCanManageCategories(businessId: string, userId: string, role: string) {
  await assertBusinessMember(businessId, userId, role);
  const scope = await resolveViewerScope(businessId, userId, role);
  assertPermission(scope, STAFF_PERMISSIONS.CATEGORIES_MANAGE);
}

export class ServiceCategoriesService {
  async list(businessId: string) {
    return prisma.serviceCategory.findMany({
      where: { businessId },
      orderBy: { sortOrder: 'asc' },
      include: {
        _count: { select: { services: true } },
      },
    });
  }

  async create(businessId: string, userId: string, role: string, data: CreateCategoryInput) {
    await assertCanManageCategories(businessId, userId, role);

    // Auto-increment sortOrder
    const last = await prisma.serviceCategory.findFirst({
      where: { businessId },
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });
    const sortOrder = data.sortOrder ?? (last ? last.sortOrder + 1 : 0);

    await assertSectionBelongsToBusiness(businessId, data.sectionId);

    return prisma.serviceCategory.create({
      data: {
        businessId,
        name: data.name,
        icon: data.icon,
        sortOrder,
        ...(data.sectionId !== undefined && { sectionId: data.sectionId }),
      },
    });
  }

  async update(
    businessId: string,
    categoryId: string,
    userId: string,
    role: string,
    data: UpdateCategoryInput,
  ) {
    await assertCanManageCategories(businessId, userId, role);

    const existing = await prisma.serviceCategory.findFirst({
      where: { id: categoryId, businessId },
    });
    if (!existing) throw new AppError('Kategori bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await assertSectionBelongsToBusiness(businessId, data.sectionId);

    const sectionChanged =
      data.sectionId !== undefined && data.sectionId !== existing.sectionId;

    return prisma.$transaction(async (tx) => {
      const updated = await tx.serviceCategory.update({
        where: { id: categoryId },
        data: {
          ...(data.name !== undefined && { name: data.name }),
          ...(data.icon !== undefined && { icon: data.icon }),
          ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
          ...(data.sectionId !== undefined && { sectionId: data.sectionId }),
        },
      });

      // Kategori bolum degistirince ICINDEKI HIZMETLER de tasinir. Aksi halde
      // "Sac Kesimi" kategorisi Erkek'ten Kadin'a alinsa hizmetleri Erkek'te
      // kalir ve hizmetin bolumu kategorisininkiyle celisirdi.
      if (sectionChanged) {
        await tx.service.updateMany({
          where: { businessId, categoryId },
          data: { sectionId: data.sectionId ?? null },
        });
      }

      return updated;
    });
  }

  async remove(businessId: string, categoryId: string, userId: string, role: string) {
    await assertCanManageCategories(businessId, userId, role);

    const existing = await prisma.serviceCategory.findFirst({
      where: { id: categoryId, businessId },
    });
    if (!existing) throw new AppError('Kategori bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Hizmetlerin categoryId'si onDelete: SetNull ile bosalir; sectionId ise
    // AYNEN KALIR. Istenen davranis bu: hizmet kategorisini kaybeder ama
    // bolumunde durur, arayuzde "Erkek Bolumu > (kategorisiz)" altinda gorunur.
    await prisma.serviceCategory.delete({ where: { id: categoryId } });

    return { deleted: true };
  }
}

export const serviceCategoriesService = new ServiceCategoriesService();
