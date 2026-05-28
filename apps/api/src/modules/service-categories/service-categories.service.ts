import { prisma } from '@appointly/database';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

export interface CreateCategoryInput {
  name: string;
  icon?: string;
  sortOrder?: number;
}

export interface UpdateCategoryInput {
  name?: string;
  icon?: string | null;
  sortOrder?: number;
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
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    // Auto-increment sortOrder
    const last = await prisma.serviceCategory.findFirst({
      where: { businessId },
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });
    const sortOrder = data.sortOrder ?? (last ? last.sortOrder + 1 : 0);

    return prisma.serviceCategory.create({
      data: {
        businessId,
        name: data.name,
        icon: data.icon,
        sortOrder,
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
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const existing = await prisma.serviceCategory.findFirst({
      where: { id: categoryId, businessId },
    });
    if (!existing) throw new AppError('Kategori bulunamadı', 404, ErrorCodes.NOT_FOUND);

    return prisma.serviceCategory.update({
      where: { id: categoryId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.icon !== undefined && { icon: data.icon }),
        ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
      },
    });
  }

  async remove(businessId: string, categoryId: string, userId: string, role: string) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const existing = await prisma.serviceCategory.findFirst({
      where: { id: categoryId, businessId },
    });
    if (!existing) throw new AppError('Kategori bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Services' categoryId set to null via onDelete: SetNull
    await prisma.serviceCategory.delete({ where: { id: categoryId } });

    return { deleted: true };
  }
}

export const serviceCategoriesService = new ServiceCategoriesService();
