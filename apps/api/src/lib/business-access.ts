import { prisma } from '@appointly/database';
import type { Business } from '@prisma/client';
import { AppError, ErrorCodes } from '../utils/errors.js';

export async function getBusinessOrThrow(businessId: string): Promise<Business> {
  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) {
    throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
  }
  return business;
}

export async function assertBusinessOwnerOrAdmin(
  businessId: string,
  userId: string,
  role: string,
): Promise<Business> {
  const business = await getBusinessOrThrow(businessId);

  if (role === 'ADMIN') {
    return business;
  }

  if (business.ownerId !== userId) {
    throw new AppError('Bu işletme üzerinde yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
  }

  return business;
}

/** İşletme sahibi, bağlı personel veya admin */
export async function assertBusinessMember(
  businessId: string,
  userId: string,
  role: string,
): Promise<Business> {
  const business = await getBusinessOrThrow(businessId);

  if (role === 'ADMIN' || business.ownerId === userId) {
    return business;
  }

  if (role === 'STAFF') {
    const staff = await prisma.staff.findFirst({
      where: { businessId, userId, isActive: true },
    });
    if (staff) {
      return business;
    }
  }

  throw new AppError('Bu işletme üzerinde yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
}
