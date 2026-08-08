import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { parseDateOnlyUtc } from '../../utils/time.js';
import { dispatchInAppNotification } from '../../utils/notify.helpers.js';
import { deliverAppointmentCancellation } from '../../utils/appointment-cancellation.js';
import { syncAppointmentToGoogleCalendar } from '../calendar/google-calendar.service.js';
import { timeOffAppointmentRange, timeOffCancellationReason } from './time-off-policy.js';

export const timeOffRouter = Router({ mergeParams: true });

// ─── Listele ────────────────────────────────────────────────────────────────
// GET /api/businesses/:businessId/time-off?from=2026-06-01&to=2026-12-31
timeOffRouter.get(
  '/',
  authenticate,
  [
    param('businessId').isUUID(),
    query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
    query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
    query('staffId').optional().isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params as { businessId: string };
    const { from, to, staffId } = req.query as { from?: string; to?: string; staffId?: string };

    // Yetki: izin bilgisi gizlilik içerir (kim ne zaman müsait değil) — sadece sahibi/admin.
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    const where: any = { businessId };
    if (staffId) where.staffId = staffId;
    if (from || to) {
      where.AND = [];
      if (to)   where.AND.push({ startDate: { lte: parseDateOnlyUtc(to) } });
      if (from) where.AND.push({ endDate:   { gte: parseDateOnlyUtc(from) } });
    }

    const items = await prisma.timeOff.findMany({
      where,
      include: {
        staff: { select: { id: true, firstName: true, lastName: true, color: true } },
      },
      orderBy: { startDate: 'asc' },
    });

    sendSuccess(res, items);
  }),
);

// ─── Oluştur ─────────────────────────────────────────────────────────────────
// POST /api/businesses/:businessId/time-off
// Body: { staffId?, startDate, endDate, reason? }
timeOffRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [
    param('businessId').isUUID(),
    body('staffId').optional({ nullable: true }).isUUID(),
    body('startDate').matches(/^\d{4}-\d{2}-\d{2}$/),
    body('endDate').matches(/^\d{4}-\d{2}-\d{2}$/),
    body('reason').optional({ nullable: true }).isString().isLength({ max: 200 }),
    body('cancelConflictingAppointments').optional().isBoolean().toBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params as { businessId: string };
    const { staffId, startDate, endDate, reason, cancelConflictingAppointments } = req.body as {
      staffId?: string | null;
      startDate: string;
      endDate: string;
      reason?: string | null;
      cancelConflictingAppointments?: boolean;
    };

    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    const start = parseDateOnlyUtc(startDate);
    const end   = parseDateOnlyUtc(endDate);
    if (end < start) {
      throw new AppError('Bitiş tarihi başlangıçtan önce olamaz', 400, ErrorCodes.VALIDATION_ERROR);
    }

    // Personel doğrulama
    if (staffId) {
      const staff = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
      if (!staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const appointmentRange = timeOffAppointmentRange(startDate, endDate);
    const cancellationReason = timeOffCancellationReason(reason);

    const result = await prisma.$transaction(
      async (tx) => {
        const conflicts = await tx.appointment.findMany({
          where: {
            businessId,
            ...(staffId ? { staffId } : {}),
            status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
            startTime: { lte: appointmentRange.end },
            endTime: { gte: appointmentRange.start },
          },
          include: {
            customer: {
              select: { id: true, firstName: true, lastName: true, email: true, phone: true },
            },
            manualCustomer: {
              select: { id: true, firstName: true, lastName: true, email: true, phone: true },
            },
            staff: { select: { id: true, firstName: true, lastName: true } },
            service: { select: { id: true, name: true } },
            services: {
              orderBy: { sortOrder: 'asc' },
              select: { service: { select: { name: true } } },
            },
            business: { select: { id: true, name: true } },
          },
          orderBy: { startTime: 'asc' },
        });

        if (conflicts.length > 0 && !cancelConflictingAppointments) {
          throw new AppError(
            `Seçilen tarihlerde ${conflicts.length} aktif randevu var`,
            409,
            ErrorCodes.CONFLICT,
            {
              type: 'TIME_OFF_APPOINTMENT_CONFLICT',
              count: conflicts.length,
              appointments: conflicts.map((appointment) => {
                const customer = appointment.customer ?? appointment.manualCustomer;
                return {
                  id: appointment.id,
                  startTime: appointment.startTime.toISOString(),
                  endTime: appointment.endTime.toISOString(),
                  customerName: customer
                    ? `${customer.firstName} ${customer.lastName ?? ''}`.trim()
                    : appointment.walkInName ?? 'İsimsiz müşteri',
                  staffName: `${appointment.staff.firstName} ${appointment.staff.lastName}`.trim(),
                  serviceName: appointment.services.map((item) => item.service.name).join(', ')
                    || appointment.service.name,
                };
              }),
            },
          );
        }

        if (conflicts.length > 0) {
          await tx.appointment.updateMany({
            where: {
              id: { in: conflicts.map((appointment) => appointment.id) },
              status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
            },
            data: {
              status: AppointmentStatus.CANCELLED_BY_BUSINESS,
              cancellationReason,
            },
          });
        }

        const created = await tx.timeOff.create({
          data: {
            businessId,
            staffId: staffId ?? null,
            startDate: start,
            endDate: end,
            reason: reason ?? null,
          },
          include: {
            staff: { select: { id: true, firstName: true, lastName: true, color: true } },
          },
        });

        return { created, cancelledAppointments: conflicts };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    if (result.cancelledAppointments.length > 0) {
      setImmediate(() => {
        for (const appointment of result.cancelledAppointments) {
          void syncAppointmentToGoogleCalendar(appointment.id).catch(() => undefined);

          if (appointment.customerId) {
            dispatchInAppNotification({
              userId: appointment.customerId,
              type: 'APPOINTMENT_CANCELLED',
              title: 'Randevu iptal edildi',
              body: `${appointment.business.name} randevunuz izin veya tatil nedeniyle iptal edildi.`,
              data: { appointmentId: appointment.id, businessId },
            });
          }

          const contact = appointment.customer ?? appointment.manualCustomer;
          if (contact?.email || contact?.phone) {
            void deliverAppointmentCancellation({
              businessId,
              businessName: appointment.business.name,
              customerId: appointment.customerId,
              customerEmail: contact.email,
              customerPhone: contact.phone,
              customerName: `${contact.firstName} ${contact.lastName ?? ''}`.trim(),
              serviceName: appointment.services.map((item) => item.service.name).join(', ')
                || appointment.service.name,
              startTime: appointment.startTime,
              cancellationReason,
              sendWhatsAppAlongsidePush: appointment.isManual,
            });
          }
        }
      });
    }

    sendSuccess(
      res,
      {
        ...result.created,
        cancelledAppointmentCount: result.cancelledAppointments.length,
      },
      201,
      result.cancelledAppointments.length > 0
        ? `İzin oluşturuldu ve ${result.cancelledAppointments.length} randevu iptal edildi`
        : 'İzin oluşturuldu',
    );
  }),
);

// ─── Sil ─────────────────────────────────────────────────────────────────────
// DELETE /api/businesses/:businessId/time-off/:id
timeOffRouter.delete(
  '/:id',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('businessId').isUUID(), param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, id } = req.params as { businessId: string; id: string };
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    const existing = await prisma.timeOff.findFirst({ where: { id, businessId } });
    if (!existing) throw new AppError('İzin bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await prisma.timeOff.delete({ where: { id } });
    sendSuccess(res, { id }, 200, 'İzin silindi');
  }),
);
