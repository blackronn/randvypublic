import { prisma } from '@appointly/database';
import type { Prisma, ResourceType } from '@prisma/client';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
  type StaffPermission,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { allocateResource } from './resource-policy.js';

export interface CreateResourceInput {
  name: string;
  type?: ResourceType;
  capacity?: number;
  notes?: string | null;
  sortOrder?: number;
}

export interface UpdateResourceInput extends Partial<CreateResourceInput> {
  isActive?: boolean;
}

/**
 * Randevu icin kaynak tahsis eder ve tahsisi yazar.
 *
 * Randevu olusturma ve erteleme yollarinin HEPSI bunu cagirir; okuma tarafi
 * (musaitlik) ile yazma tarafi ayni karari vermek zorunda, aksi halde ekranda
 * musait gorunen saat kaydetmeye calisinca reddedilir.
 *
 * Hizmete hicbir kaynak adayi tanimlanmamissa hicbir sey yapmaz — kaynak
 * tanimlamamis isletmede randevu akisi bugunku gibi calisir.
 */
export async function allocateResourcesInTransaction(
  tx: Prisma.TransactionClient,
  input: {
    appointmentId: string;
    businessId: string;
    serviceIds: string[];
    startTime: Date;
    endTime: Date;
    /** Panelden zorlanan randevuda kaynak kontrolu atlanir. */
    skip?: boolean;
  },
): Promise<void> {
  if (input.skip) return;

  const requirements = await tx.serviceResourceRequirement.findMany({
    where: { serviceId: { in: input.serviceIds } },
    include: {
      resource: {
        select: { id: true, name: true, capacity: true, isActive: true, businessId: true },
      },
    },
  });

  const candidates = requirements
    .map((requirement) => requirement.resource)
    .filter((resource) => resource.isActive && resource.businessId === input.businessId)
    // Ayni kaynak birden fazla hizmete aday olabilir; tekillestir.
    .filter((resource, index, list) => list.findIndex((r) => r.id === resource.id) === index);

  if (candidates.length === 0) return;

  const resourceIds = candidates.map((resource) => resource.id);

  // FOR UPDATE: iki kasiyer ayni anda son odayi tahsis edemesin. Kilit sirasi
  // id ASC — sabit sira deadlock'u onler.
  await tx.$queryRaw`
    SELECT id FROM resources
    WHERE id = ANY(${resourceIds}::uuid[])
    ORDER BY id
    FOR UPDATE
  `;

  const [allocations, blackouts] = await Promise.all([
    tx.appointmentResource.findMany({
      where: {
        resourceId: { in: resourceIds },
        appointmentId: { not: input.appointmentId },
        startTime: { lt: input.endTime },
        endTime: { gt: input.startTime },
        // Iptal edilmis randevunun tahsisi kaynagi bloklamamali.
        appointment: { status: { in: ['PENDING', 'CONFIRMED'] } },
      },
      select: { resourceId: true, startTime: true, endTime: true },
    }),
    tx.resourceBlackout.findMany({
      where: {
        resourceId: { in: resourceIds },
        startsAt: { lt: input.endTime },
        endsAt: { gt: input.startTime },
      },
      select: { resourceId: true, startsAt: true, endsAt: true },
    }),
  ]);

  const result = allocateResource({
    range: { startTime: input.startTime, endTime: input.endTime },
    candidates,
    allocations,
    blackouts,
  });

  if (result.kind === 'UNAVAILABLE') {
    throw new AppError(result.reason, 409, ErrorCodes.CONFLICT);
  }
  if (result.kind === 'NOT_REQUIRED') return;

  await tx.appointmentResource.create({
    data: {
      appointmentId: input.appointmentId,
      resourceId: result.resourceId,
      startTime: input.startTime,
      endTime: input.endTime,
    },
  });
}

/**
 * Once uyelik (bu isletmede misin), sonra yetki (bu isi yapabilir misin).
 *
 * Kaynak uclarinin hepsi ayni ikiliyi kullaniyor; tek yerde tutulunca yeni bir
 * uc eklendiginde ikisinden biri unutulmuyor.
 */
async function assertResourceAccess(
  businessId: string,
  userId: string,
  role: string,
  permission: StaffPermission,
): Promise<void> {
  await assertBusinessMember(businessId, userId, role);
  const scope = await resolveViewerScope(businessId, userId, role);
  assertPermission(scope, permission);
}

export class ResourcesService {
  async list(businessId: string, userId: string, role: string) {
    await assertResourceAccess(businessId, userId, role, STAFF_PERMISSIONS.RESOURCES_VIEW);
    return prisma.resource.findMany({
      where: { businessId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { requirements: true } },
        // Bakim donemleri listeyle birlikte doner; ayri uc olmadan arayuz
        // yalnizca o oturumda eklenenleri gosterebiliyordu.
        blackouts: {
          where: { endsAt: { gte: new Date() } },
          orderBy: { startsAt: 'asc' },
        },
      },
    });
  }

  /** Hizmetin kayitli kaynak adaylari. Arayuz secimi geri okuyabilsin diye. */
  async getServiceRequirements(
    businessId: string,
    serviceId: string,
    userId: string,
    role: string,
  ) {
    await assertResourceAccess(businessId, userId, role, STAFF_PERMISSIONS.RESOURCES_VIEW);
    const rows = await prisma.serviceResourceRequirement.findMany({
      where: { serviceId, resource: { businessId } },
      select: { resourceId: true },
    });
    return { serviceId, resourceIds: rows.map((row) => row.resourceId) };
  }

  async create(businessId: string, userId: string, role: string, data: CreateResourceInput) {
    await assertResourceAccess(businessId, userId, role, STAFF_PERMISSIONS.RESOURCES_MANAGE);
    const last = await prisma.resource.findFirst({
      where: { businessId },
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });
    try {
      return await prisma.resource.create({
        data: {
          businessId,
          name: data.name,
          type: data.type ?? 'ROOM',
          capacity: data.capacity ?? 1,
          notes: data.notes ?? null,
          sortOrder: data.sortOrder ?? (last ? last.sortOrder + 1 : 0),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new AppError('Bu isimde bir kaynak zaten var', 409, ErrorCodes.CONFLICT);
      }
      throw error;
    }
  }

  async update(
    businessId: string,
    resourceId: string,
    userId: string,
    role: string,
    data: UpdateResourceInput,
  ) {
    await assertResourceAccess(businessId, userId, role, STAFF_PERMISSIONS.RESOURCES_MANAGE);
    const existing = await prisma.resource.findFirst({
      where: { id: resourceId, businessId },
      select: { id: true },
    });
    if (!existing) throw new AppError('Kaynak bulunamadı', 404, ErrorCodes.NOT_FOUND);

    try {
      return await prisma.resource.update({
        where: { id: resourceId },
        data: {
          ...(data.name !== undefined && { name: data.name }),
          ...(data.type !== undefined && { type: data.type }),
          ...(data.capacity !== undefined && { capacity: data.capacity }),
          ...(data.notes !== undefined && { notes: data.notes }),
          ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new AppError('Bu isimde bir kaynak zaten var', 409, ErrorCodes.CONFLICT);
      }
      throw error;
    }
  }

  /**
   * Kalici silme. Uzerinde tahsis varsa reddedilir: gecmis randevunun hangi
   * odada verildigi kaybolmamali. Gizlemek icin isActive kullanilir.
   */
  async remove(businessId: string, resourceId: string, userId: string, role: string) {
    await assertResourceAccess(businessId, userId, role, STAFF_PERMISSIONS.RESOURCES_MANAGE);
    const existing = await prisma.resource.findFirst({
      where: { id: resourceId, businessId },
      select: { id: true },
    });
    if (!existing) throw new AppError('Kaynak bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const allocationCount = await prisma.appointmentResource.count({ where: { resourceId } });
    if (allocationCount > 0) {
      throw new AppError(
        'Bu kaynak randevularda kullanılmış, silinemez. Listede görünmemesi için pasifleştirebilirsiniz.',
        409,
        ErrorCodes.CONFLICT,
      );
    }
    await prisma.resource.delete({ where: { id: resourceId } });
  }

  /** Hizmetin kullanabilecegi kaynaklar. Bos liste = kaynak gerektirmez. */
  async setServiceRequirements(
    businessId: string,
    serviceId: string,
    userId: string,
    role: string,
    resourceIds: string[],
  ) {
    await assertResourceAccess(businessId, userId, role, STAFF_PERMISSIONS.RESOURCES_MANAGE);

    const service = await prisma.service.findFirst({
      where: { id: serviceId, businessId },
      select: { id: true },
    });
    if (!service) throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);

    if (resourceIds.length > 0) {
      const owned = await prisma.resource.findMany({
        where: { id: { in: resourceIds }, businessId },
        select: { id: true },
      });
      if (owned.length !== resourceIds.length) {
        throw new AppError('Kaynak bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.serviceResourceRequirement.deleteMany({ where: { serviceId } });
      if (resourceIds.length > 0) {
        await tx.serviceResourceRequirement.createMany({
          data: resourceIds.map((resourceId) => ({ serviceId, resourceId })),
        });
      }
    });

    return { serviceId, resourceIds };
  }

  async addBlackout(
    businessId: string,
    resourceId: string,
    userId: string,
    role: string,
    data: { startsAt: Date; endsAt: Date; reason?: string | null },
  ) {
    await assertResourceAccess(businessId, userId, role, STAFF_PERMISSIONS.RESOURCES_MANAGE);
    const resource = await prisma.resource.findFirst({
      where: { id: resourceId, businessId },
      select: { id: true },
    });
    if (!resource) throw new AppError('Kaynak bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (data.endsAt <= data.startsAt) {
      throw new AppError('Bitiş, başlangıçtan sonra olmalı', 422, ErrorCodes.VALIDATION_ERROR);
    }

    return prisma.resourceBlackout.create({
      data: {
        resourceId,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
        reason: data.reason ?? null,
      },
    });
  }

  async removeBlackout(businessId: string, blackoutId: string, userId: string, role: string) {
    await assertResourceAccess(businessId, userId, role, STAFF_PERMISSIONS.RESOURCES_MANAGE);
    const blackout = await prisma.resourceBlackout.findFirst({
      where: { id: blackoutId, resource: { businessId } },
      select: { id: true },
    });
    if (!blackout) throw new AppError('Bakım kaydı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    await prisma.resourceBlackout.delete({ where: { id: blackoutId } });
  }
}

export const resourcesService = new ResourcesService();
