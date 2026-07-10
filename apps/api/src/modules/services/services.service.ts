import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

export interface CreateServiceInput {
  name: string;
  description?: string;
  durationMinutes: number;
  price: number;
  currency?: string;
  categoryId?: string | null;
}

export interface UpdateServiceInput {
  name?: string;
  description?: string | null;
  durationMinutes?: number;
  price?: number;
  isActive?: boolean;
  categoryId?: string | null;
}

export class ServicesService {
  async listActive(businessId: string) {
    const services = await prisma.service.findMany({
      where: { businessId, isActive: true },
      orderBy: { name: 'asc' },
      include: { category: { select: { id: true, name: true, icon: true } } },
    });

    return services.map((s) => ({
      ...s,
      price: decimalToNumber(s.price),
    }));
  }

  async listAll(businessId: string, userId: string, role: string) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);
    const services = await prisma.service.findMany({
      where: { businessId },
      orderBy: { name: 'asc' },
      include: { category: { select: { id: true, name: true, icon: true } } },
    });
    return services.map((s) => ({
      ...s,
      price: decimalToNumber(s.price),
    }));
  }

  async create(businessId: string, userId: string, role: string, data: CreateServiceInput) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const service = await prisma.$transaction(async (tx) => {
      const created = await tx.service.create({
        data: {
          businessId,
          name: data.name,
          description: data.description,
          durationMinutes: data.durationMinutes,
          price: data.price,
          currency: data.currency ?? 'TRY',
          ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        },
        include: { category: { select: { id: true, name: true, icon: true } } },
      });

      const orphanStaff = await tx.staff.findMany({
        where: {
          businessId,
          isActive: true,
          staffServices: { none: {} },
        },
        select: { id: true },
      });

      if (orphanStaff.length > 0) {
        await tx.staffService.createMany({
          data: orphanStaff.map((member) => ({
            staffId: member.id,
            serviceId: created.id,
          })),
          skipDuplicates: true,
        });
      }

      return created;
    });

    return { ...service, price: decimalToNumber(service.price) };
  }

  async update(
    businessId: string,
    serviceId: string,
    userId: string,
    role: string,
    data: UpdateServiceInput,
  ) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const existing = await prisma.service.findFirst({
      where: { id: serviceId, businessId },
    });
    if (!existing) {
      throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const service = await prisma.service.update({
      where: { id: serviceId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.durationMinutes !== undefined && { durationMinutes: data.durationMinutes }),
        ...(data.price !== undefined && { price: data.price }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
      },
      include: { category: { select: { id: true, name: true, icon: true } } },
    });

    return { ...service, price: decimalToNumber(service.price) };
  }

  async softDelete(businessId: string, serviceId: string, userId: string, role: string) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const existing = await prisma.service.findFirst({
      where: { id: serviceId, businessId },
    });
    if (!existing) {
      throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const futureAppointments = await prisma.appointment.findMany({
      where: {
        serviceId,
        startTime: { gt: new Date() },
        status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
      },
      select: {
        id: true,
        startTime: true,
        endTime: true,
        status: true,
        staff: { select: { firstName: true, lastName: true } },
      },
      orderBy: { startTime: 'asc' },
    });

    if (futureAppointments.length > 0) {
      throw new AppError(
        'Bu hizmete bağlı gelecek randevular var. Önce randevuları iptal edin veya taşıyın.',
        400,
        ErrorCodes.BAD_REQUEST,
        { appointments: futureAppointments },
      );
    }

    const service = await prisma.service.update({
      where: { id: serviceId },
      data: { isActive: false },
    });

    return { ...service, price: decimalToNumber(service.price) };
  }
}

export const servicesService = new ServicesService();
