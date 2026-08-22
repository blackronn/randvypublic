import { prisma } from '@appointly/database';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { recordBusinessChange, resolveAuditActor } from '../../lib/business-audit.js';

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
  // Denetim aktoru icin scope geri verilir (ikinci kez cozmeye gerek kalmasin).
  return scope;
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
    const scope = await assertCanManageCategories(businessId, userId, role);

    const existing = await prisma.serviceCategory.findFirst({
      where: { id: categoryId, businessId },
    });
    if (!existing) throw new AppError('Kategori bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await assertSectionBelongsToBusiness(businessId, data.sectionId);

    const sectionChanged =
      data.sectionId !== undefined && data.sectionId !== existing.sectionId;

    // Denetim: bolum degisince tasinacak hizmetler (guncellemeden once okunur).
    const movedServices = sectionChanged
      ? await prisma.service.findMany({
          where: { businessId, categoryId },
          select: { id: true, name: true, sectionId: true },
        })
      : [];

    const result = await prisma.$transaction(async (tx) => {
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

    // Transaction disinda: kategoriyle birlikte tasinan hizmetler de gecmiste
    // gorunsun; tek tek "bolum degisti" kaydiyla ayni iz.
    for (const svc of movedServices) {
      if (svc.sectionId === (data.sectionId ?? null)) continue;
      await recordBusinessChange({
        businessId,
        actor: resolveAuditActor(userId, role, scope),
        action: 'service.move_section',
        entityType: 'service',
        entityId: svc.id,
        entityLabel: svc.name,
        before: { sectionId: svc.sectionId },
        after: { sectionId: data.sectionId ?? null },
      });
    }

    return result;
  }

  async remove(businessId: string, categoryId: string, userId: string, role: string) {
    const scope = await assertCanManageCategories(businessId, userId, role);

    const existing = await prisma.serviceCategory.findFirst({
      where: { id: categoryId, businessId },
    });
    if (!existing) throw new AppError('Kategori bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Denetim: silmeyle kategorisiz kalacak hizmetler (SetNull oncesi okunur).
    const orphaned = await prisma.service.findMany({
      where: { businessId, categoryId },
      select: { id: true, name: true },
    });

    // Hizmetlerin categoryId'si onDelete: SetNull ile bosalir; sectionId ise
    // AYNEN KALIR. Istenen davranis bu: hizmet kategorisini kaybeder ama
    // bolumunde durur, arayuzde "Erkek Bolumu > (kategorisiz)" altinda gorunur.
    await prisma.serviceCategory.delete({ where: { id: categoryId } });

    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'category.delete',
      entityType: 'category',
      entityId: categoryId,
      entityLabel: existing.name,
      before: { name: existing.name, sectionId: existing.sectionId, serviceCount: orphaned.length },
    });
    for (const svc of orphaned) {
      await recordBusinessChange({
        businessId,
        actor: resolveAuditActor(userId, role, scope),
        action: 'service.update',
        entityType: 'service',
        entityId: svc.id,
        entityLabel: svc.name,
        before: { categoryId },
        after: { categoryId: null },
      });
    }

    return { deleted: true };
  }
}

export const serviceCategoriesService = new ServiceCategoriesService();
