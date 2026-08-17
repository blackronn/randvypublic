import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { packagesService } from '../packages/packages.service.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
  type StaffPermission,
  type ViewerScope,
} from '../../lib/staff-permissions.js';
import { getIstanbulDateRange } from '../../utils/time.js';
import { dispatchInAppNotification } from '../../utils/notify.helpers.js';
import { deliverAppointmentCancellation } from '../../utils/appointment-cancellation.js';
import { syncAppointmentToGoogleCalendar } from '../calendar/google-calendar.service.js';
import { timeOffAppointmentRanges, timeOffCancellationReason } from './time-off-policy.js';

export const timeOffRouter = Router({ mergeParams: true });

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const timeOffBodyValidation = [
  body('staffId').optional({ nullable: true }).isUUID(),
  body('startDate').matches(datePattern),
  body('endDate').matches(datePattern),
  body('isAllDay').optional().isBoolean().toBoolean(),
  body('startTime').optional().matches(timePattern),
  body('endTime').optional().matches(timePattern),
  body().custom((value) => {
    const isAllDay = value.isAllDay ?? true;
    const hasStartTime = value.startTime !== undefined;
    const hasEndTime = value.endTime !== undefined;
    if (isAllDay && (hasStartTime || hasEndTime)) {
      throw new Error('Tam gün izinde saat aralığı gönderilemez');
    }
    if (!isAllDay && (!hasStartTime || !hasEndTime)) {
      throw new Error('Saatlik izinde startTime ve endTime zorunludur');
    }
    return true;
  }),
  body('reason').optional({ nullable: true }).isString().isLength({ max: 200 }),
  body('cancelConflictingAppointments').optional().isBoolean().toBoolean(),
];

interface TimeOffBody {
  staffId?: string | null;
  startDate: string;
  endDate: string;
  isAllDay?: boolean;
  startTime?: string;
  endTime?: string;
  reason?: string | null;
  cancelConflictingAppointments?: boolean;
}

/**
 * Izin kimin uzerine yaziliyor?
 *
 * staffId null ise izin ISLETME GENELI: butun takvimi kapatir ve cakisan tum
 * randevulari toplu iptal edebilir, o yuzden dar yetki yetmez.
 */
function timeOffManageKey(scope: ViewerScope, staffId: string | null): StaffPermission {
  return staffId !== null && staffId === scope.staffId
    ? STAFF_PERMISSIONS.TIMEOFF_MANAGE_OWN
    : STAFF_PERMISSIONS.TIMEOFF_MANAGE_ALL;
}

function parseTimeOffBody(value: TimeOffBody) {
  const isAllDay = value.isAllDay ?? true;
  // Saatlik izin cok gunluyse her gun icin ayri aralik doner.
  const ranges = timeOffAppointmentRanges({ ...value, isAllDay });
  for (const range of ranges) {
    if (range.end <= range.start) {
      throw new AppError('Bitiş başlangıçtan sonra olmalıdır', 400, ErrorCodes.VALIDATION_ERROR);
    }
  }
  return { ...value, isAllDay, ranges, range: ranges[0] };
}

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

    // Izin bilgisi gizlilik icerir (kim ne zaman musait degil), bu yuzden ayri
    // bir yetkiye bagli. ONCEDEN SAHIP DISINDA HERKESE 403 DONUYORDU: takvim
    // ekrani bu ucu kosulsuz cagirdigi icin personelin takviminde izinler hic
    // gorunmuyor, dolu gunlere randevu yaziliyordu.
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.TIMEOFF_VIEW);

    const where: any = { businessId };
    if (staffId) where.staffId = staffId;
    if (from || to) {
      where.AND = [];
      if (to)   where.AND.push({ startDate: { lte: getIstanbulDateRange(to).end } });
      if (from) where.AND.push({ endDate:   { gte: getIstanbulDateRange(from).start } });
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
// Body: { staffId?, startDate, endDate, isAllDay?, startTime?, endTime?, reason? }
timeOffRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    ...timeOffBodyValidation,
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params as { businessId: string };
    const input = parseTimeOffBody(req.body as TimeOffBody);
    const {
      staffId, isAllDay, reason, cancelConflictingAppointments, ranges,
    } = input;

    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, timeOffManageKey(scope, staffId ?? null));

    // Personel doğrulama
    if (staffId) {
      const staff = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
      if (!staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const cancellationReason = timeOffCancellationReason(reason);

    const result = await prisma.$transaction(
      async (tx) => {
        const conflicts = await tx.appointment.findMany({
          where: {
            businessId,
            ...(staffId ? { staffId } : {}),
            status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
            OR: ranges.map((range) => ({
              startTime: { lt: range.end },
              endTime: { gt: range.start },
            })),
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
          // Toplu iptalde paket seansi da birakilmali. Onceden yalnizca randevu
          // durumu degistiriliyordu; rezerve edilen seans kalici olarak asili
          // kaliyor ve musterinin paketinden dusmus gorunuyordu.
          for (const appointment of conflicts) {
            await packagesService.settleAppointmentInTransaction(
              tx, appointment.id, 'RELEASE', { userId: req.user!.userId },
            );
          }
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

        // Her aralik ayri kayit: saatlik izinde gunler birbirine baglanmamali.
        const createdRows = [];
        for (const range of ranges) {
          createdRows.push(await tx.timeOff.create({
            data: {
              businessId,
              staffId: staffId ?? null,
              startDate: range.start,
              endDate: range.end,
              isAllDay,
              reason: reason ?? null,
            },
            include: {
              staff: { select: { id: true, firstName: true, lastName: true, color: true } },
            },
          }));
        }
        const created = createdRows[0];

        return { created, createdCount: createdRows.length, cancelledAppointments: conflicts };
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

// ─── Güncelle ────────────────────────────────────────────────────────────────
// PATCH /api/businesses/:businessId/time-off/:id
// Body uses the same complete resource shape as POST.
timeOffRouter.patch(
  '/:id',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('id').isUUID(), ...timeOffBodyValidation],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, id } = req.params as { businessId: string; id: string };
    const input = parseTimeOffBody(req.body as TimeOffBody);
    const { staffId, isAllDay, reason, cancelConflictingAppointments, range, ranges } = input;

    // Guncelleme tek kayit uzerinde calisiyor. Saatlik izni cok gune yaymak
    // birden fazla kayit gerektirdigi icin burada desteklenmiyor.
    if (ranges.length > 1) {
      throw new AppError(
        'Saatlik izni birden fazla güne yaymak için kaydı silip yeniden oluşturun',
        400,
        ErrorCodes.VALIDATION_ERROR,
      );
    }

    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);

    const [existing, staff] = await Promise.all([
      prisma.timeOff.findFirst({ where: { id, businessId }, select: { id: true, staffId: true } }),
      staffId
        ? prisma.staff.findFirst({ where: { id: staffId, businessId }, select: { id: true } })
        : Promise.resolve(null),
    ]);
    if (!existing) throw new AppError('İzin bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (staffId && !staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // HEM MEVCUT HEM YENI sahip icin yetki gerekir. Yalnizca yenisine bakilsa,
    // dar yetkili personel isletme genelindeki bir izni alip kendi uzerine
    // tasiyarak etkisiz hale getirebilirdi.
    assertPermission(scope, timeOffManageKey(scope, existing.staffId));
    assertPermission(scope, timeOffManageKey(scope, staffId ?? null));

    const cancellationReason = timeOffCancellationReason(reason);
    const result = await prisma.$transaction(
      async (tx) => {
        const conflicts = await tx.appointment.findMany({
          where: {
            businessId,
            ...(staffId ? { staffId } : {}),
            status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
            OR: ranges.map((range) => ({
              startTime: { lt: range.end },
              endTime: { gt: range.start },
            })),
          },
          include: {
            customer: { select: { firstName: true, lastName: true } },
            manualCustomer: { select: { firstName: true, lastName: true } },
            staff: { select: { firstName: true, lastName: true } },
            service: { select: { name: true } },
            services: {
              orderBy: { sortOrder: 'asc' },
              select: { service: { select: { name: true } } },
            },
          },
          orderBy: { startTime: 'asc' },
        });

        if (conflicts.length > 0 && !cancelConflictingAppointments) {
          throw new AppError(
            `Seçilen aralıkta ${conflicts.length} aktif randevu var`,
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
          // Bkz. yukarisi: paket seansi birakilmadan randevu iptal edilemez.
          for (const appointment of conflicts) {
            await packagesService.settleAppointmentInTransaction(
              tx, appointment.id, 'RELEASE', { userId: req.user!.userId },
            );
          }
          await tx.appointment.updateMany({
            where: {
              id: { in: conflicts.map((appointment) => appointment.id) },
              status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
            },
            data: { status: AppointmentStatus.CANCELLED_BY_BUSINESS, cancellationReason },
          });
        }

        const updated = await tx.timeOff.update({
          where: { id },
          data: {
            staffId: staffId ?? null,
            startDate: range.start,
            endDate: range.end,
            isAllDay,
            reason: reason ?? null,
          },
          include: {
            staff: { select: { id: true, firstName: true, lastName: true, color: true } },
          },
        });
        return { updated, cancelledAppointmentCount: conflicts.length };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    sendSuccess(res, {
      ...result.updated,
      cancelledAppointmentCount: result.cancelledAppointmentCount,
    }, 200, 'İzin güncellendi');
  }),
);

// ─── Sil ─────────────────────────────────────────────────────────────────────
// DELETE /api/businesses/:businessId/time-off/:id
timeOffRouter.delete(
  '/:id',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, id } = req.params as { businessId: string; id: string };
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);

    const existing = await prisma.timeOff.findFirst({
      where: { id, businessId },
      select: { id: true, staffId: true },
    });
    if (!existing) throw new AppError('İzin bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Kimin izni siliniyor: kendi izni dar, baskasininki ya da isletme
    // geneli genis yetki ister.
    assertPermission(scope, timeOffManageKey(scope, existing.staffId));

    await prisma.timeOff.delete({ where: { id } });
    sendSuccess(res, { id }, 200, 'İzin silindi');
  }),
);
