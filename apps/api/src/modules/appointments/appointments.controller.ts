import type { Request, Response } from 'express';
import { AppointmentStatus } from '@prisma/client';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { appointmentsService } from './appointments.service.js';

export class AppointmentsController {
  create = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.create(req.user!.userId, req.body, {
      source: req.get('x-randvy-client') === 'mobile' ? 'mobile' : 'web',
    });
    sendSuccess(res, result, 201, 'Randevu oluşturuldu');
  });

  // Misafir randevu — auth gerekmez, sadece ad/soyad/telefon ile
  requestGuestOtp = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.requestGuestOtp(req.body);
    sendSuccess(res, result, 200, 'Dogrulama kodu gonderildi');
  });

  resendGuestEmailOtp = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.resendGuestOtpViaEmail(req.body);
    sendSuccess(res, result, 200, 'Doğrulama kodu e-postanıza gönderildi');
  });

  confirmGuestOtp = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.confirmGuestOtp(req.body);
    sendSuccess(res, result, 201, 'Randevu olusturuldu');
  });

  createGuest = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.createGuestForVerifiedPhone(req.body);
    sendSuccess(res, result, 201, 'Randevu oluşturuldu');
  });

  listMine = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.listMine(req.user!.userId, req.user!.role, {
      status: req.query.status as AppointmentStatus | undefined,
      filter: req.query.filter as 'upcoming' | 'past' | 'all' | undefined,
      page: req.query.page !== undefined ? Number(req.query.page) : undefined,
      limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
    });
    sendSuccess(res, result);
  });

  getById = asyncHandler(async (req: Request, res: Response) => {
    const appointment = await appointmentsService.getById(
      req.params.id,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, { appointment });
  });

  confirm = asyncHandler(async (req: Request, res: Response) => {
    const appointment = await appointmentsService.confirm(
      req.params.id,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, { appointment }, 200, 'Randevu onaylandı');
  });

  cancel = asyncHandler(async (req: Request, res: Response) => {
    const appointment = await appointmentsService.cancel(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      req.body.cancellationReason,
    );
    sendSuccess(res, { appointment }, 200, 'Randevu iptal edildi');
  });

  reschedule = asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as { startTime: string; staffId?: string; allowOverlap?: boolean };
    const appointment = await appointmentsService.reschedule(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      {
        startTime: new Date(body.startTime),
        staffId: body.staffId,
        allowOverlap: body.allowOverlap,
      },
    );
    sendSuccess(res, { appointment }, 200, 'Randevu ertelendi');
  });

  complete = asyncHandler(async (req: Request, res: Response) => {
    const appointment = await appointmentsService.complete(
      req.params.id,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, { appointment }, 200, 'Randevu tamamlandı');
  });

  markNoShow = asyncHandler(async (req: Request, res: Response) => {
    const appointment = await appointmentsService.markNoShow(
      req.params.id,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, { appointment }, 200, 'Randevu gelmedi olarak işaretlendi');
  });

  listBusinessCalendar = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.listBusinessCalendar(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      {
        date: req.query.date as string | undefined,
        dateFrom: req.query.dateFrom as string | undefined,
        dateTo: req.query.dateTo as string | undefined,
        staffId: req.query.staffId as string | undefined,
        status: req.query.status as AppointmentStatus | undefined,
        page: req.query.page !== undefined ? Number(req.query.page) : undefined,
        limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
        mine: req.query.mine === 'true' || req.query.mine === '1',
      },
    );
    sendSuccess(res, result);
  });

  createManual = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.createManual(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      {
        staffId: req.body.staffId,
        serviceId: req.body.serviceId,
        serviceIds: Array.isArray(req.body.serviceIds) ? req.body.serviceIds : undefined,
        startTime: req.body.startTime,
        customerId: req.body.customerId,
        manualCustomerId: req.body.manualCustomerId,
        walkInName: req.body.walkInName,
        notes: req.body.notes,
        allowOverlap: req.body.allowOverlap === true,
        durationMinutes:
          req.body.durationMinutes != null ? Number(req.body.durationMinutes) : undefined,
      },
    );
    sendSuccess(res, result, 201, 'Randevu oluşturuldu');
  });
}

export const appointmentsController = new AppointmentsController();
