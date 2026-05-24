import type { Request, Response } from 'express';
import { AppointmentStatus } from '@prisma/client';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { appointmentsService } from './appointments.service.js';

export class AppointmentsController {
  create = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.create(req.user!.userId, req.body);
    sendSuccess(res, result, 201, 'Randevu oluşturuldu');
  });

  listMine = asyncHandler(async (req: Request, res: Response) => {
    const result = await appointmentsService.listMine(req.user!.userId, req.user!.role, {
      status: req.query.status as AppointmentStatus | undefined,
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
        staffId: req.query.staffId as string | undefined,
        status: req.query.status as AppointmentStatus | undefined,
        page: req.query.page !== undefined ? Number(req.query.page) : undefined,
        limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      },
    );
    sendSuccess(res, result);
  });
}

export const appointmentsController = new AppointmentsController();
