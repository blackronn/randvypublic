import { prisma } from '@appointly/database';
import type { Appointment } from '@prisma/client';
import { AppError, ErrorCodes } from '../utils/errors.js';

export async function getAppointmentOrThrow(appointmentId: string): Promise<
  Appointment & {
    business: { ownerId: string; name: string };
    staff: { userId: string | null; firstName: string; lastName: string };
    customer: { id: string; firstName: string; lastName: string };
  }
> {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      business: { select: { ownerId: true, name: true } },
      staff: { select: { userId: true, firstName: true, lastName: true } },
      customer: { select: { id: true, firstName: true, lastName: true } },
    },
  });

  if (!appointment) {
    throw new AppError('Randevu bulunamadı', 404, ErrorCodes.NOT_FOUND);
  }

  return appointment;
}

export async function assertCanViewAppointment(
  appointment: {
    customerId: string;
    business: { ownerId: string };
    staff: { userId: string | null };
  },
  userId: string,
  role: string,
): Promise<void> {
  if (role === 'ADMIN') return;
  if (appointment.customerId === userId) return;
  if (appointment.business.ownerId === userId) return;
  if (appointment.staff.userId === userId) return;

  throw new AppError('Bu randevuyu görüntüleme yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
}

export async function assertBusinessOwnerForAppointment(
  businessId: string,
  userId: string,
  role: string,
): Promise<void> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { ownerId: true },
  });

  if (!business) {
    throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
  }

  if (role !== 'ADMIN' && business.ownerId !== userId) {
    throw new AppError('Bu işlem için işletme sahibi olmalısınız', 403, ErrorCodes.FORBIDDEN);
  }
}
