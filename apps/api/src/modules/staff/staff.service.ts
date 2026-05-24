import { prisma } from '@appointly/database';
import { AppointmentStatus, type Prisma } from '@prisma/client';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

export interface CreateStaffInput {
  firstName: string;
  lastName: string;
  bio?: string;
  avatarUrl?: string;
  serviceIds: string[];
}

export interface UpdateStaffInput {
  firstName?: string;
  lastName?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  serviceIds?: string[];
  isActive?: boolean;
}

export class StaffService {
  async listActive(businessId: string) {
    const staff = await prisma.staff.findMany({
      where: { businessId, isActive: true },
      include: {
        staffServices: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                durationMinutes: true,
                price: true,
                currency: true,
                isActive: true,
              },
            },
          },
        },
      },
      orderBy: { firstName: 'asc' },
    });

    return staff.map((member) => ({
      id: member.id,
      firstName: member.firstName,
      lastName: member.lastName,
      avatarUrl: member.avatarUrl,
      bio: member.bio,
      services: member.staffServices
        .filter((ss) => ss.service?.isActive)
        .map((ss) => ({
          ...ss.service!,
          price: decimalToNumber(ss.service!.price),
        })),
    }));
  }

  async listAll(businessId: string, userId: string, role: string) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);
    const staff = await prisma.staff.findMany({
      where: { businessId },
      include: {
        staffServices: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                durationMinutes: true,
                price: true,
                currency: true,
                isActive: true,
              },
            },
          },
        },
      },
      orderBy: { firstName: 'asc' },
    });

    return staff.map((member) => ({
      id: member.id,
      firstName: member.firstName,
      lastName: member.lastName,
      avatarUrl: member.avatarUrl,
      bio: member.bio,
      isActive: member.isActive,
      services: member.staffServices.map((ss) => ({
        ...ss.service!,
        price: decimalToNumber(ss.service!.price),
      })),
    }));
  }

  private async validateServiceIds(businessId: string, serviceIds: string[]) {
    const services = await prisma.service.findMany({
      where: { businessId, id: { in: serviceIds }, isActive: true },
    });
    if (services.length !== serviceIds.length) {
      throw new AppError(
        'Geçersiz veya pasif hizmet ID\'leri var',
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }
  }

  async create(businessId: string, userId: string, role: string, data: CreateStaffInput) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);
    await this.validateServiceIds(businessId, data.serviceIds);

    return prisma.$transaction(async (tx) => {
      const member = await tx.staff.create({
        data: {
          businessId,
          firstName: data.firstName,
          lastName: data.lastName,
          bio: data.bio,
          avatarUrl: data.avatarUrl,
        },
      });

      await tx.staffService.createMany({
        data: data.serviceIds.map((serviceId) => ({
          staffId: member.id,
          serviceId,
        })),
      });

      return this.getStaffWithServices(tx, member.id);
    });
  }

  private async getStaffWithServices(
    client: Prisma.TransactionClient,
    staffId: string,
  ) {
    const member = await client.staff.findUniqueOrThrow({
      where: { id: staffId },
      include: {
        staffServices: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                durationMinutes: true,
                price: true,
                currency: true,
              },
            },
          },
        },
      },
    });

    return {
      id: member.id,
      firstName: member.firstName,
      lastName: member.lastName,
      avatarUrl: member.avatarUrl,
      bio: member.bio,
      isActive: member.isActive,
      services: member.staffServices.map((ss) => ({
        ...ss.service,
        price: decimalToNumber(ss.service.price),
      })),
    };
  }

  async update(
    businessId: string,
    staffId: string,
    userId: string,
    role: string,
    data: UpdateStaffInput,
  ) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const existing = await prisma.staff.findFirst({
      where: { id: staffId, businessId },
    });
    if (!existing) {
      throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    if (data.serviceIds) {
      await this.validateServiceIds(businessId, data.serviceIds);
    }

    return prisma.$transaction(async (tx) => {
      await tx.staff.update({
        where: { id: staffId },
        data: {
          ...(data.firstName !== undefined && { firstName: data.firstName }),
          ...(data.lastName !== undefined && { lastName: data.lastName }),
          ...(data.bio !== undefined && { bio: data.bio }),
          ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
      });

      if (data.serviceIds) {
        await tx.staffService.deleteMany({ where: { staffId } });
        await tx.staffService.createMany({
          data: data.serviceIds.map((serviceId) => ({ staffId, serviceId })),
        });
      }

      return this.getStaffWithServices(tx, staffId);
    });
  }

  async softDelete(businessId: string, staffId: string, userId: string, role: string) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const existing = await prisma.staff.findFirst({
      where: { id: staffId, businessId },
    });
    if (!existing) {
      throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const futureAppointments = await prisma.appointment.findMany({
      where: {
        staffId,
        startTime: { gt: new Date() },
        status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
      },
      select: {
        id: true,
        startTime: true,
        endTime: true,
        status: true,
        service: { select: { name: true } },
      },
      orderBy: { startTime: 'asc' },
    });

    if (futureAppointments.length > 0) {
      throw new AppError(
        'Bu personele bağlı gelecek randevular var. Önce randevuları iptal edin veya başka personele aktarın.',
        400,
        ErrorCodes.BAD_REQUEST,
        { appointments: futureAppointments },
      );
    }

    const member = await prisma.staff.update({
      where: { id: staffId },
      data: { isActive: false },
    });

    return member;
  }
}

export const staffService = new StaffService();
