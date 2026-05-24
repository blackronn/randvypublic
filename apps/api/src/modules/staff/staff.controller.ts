import type { Request, Response } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { staffService } from './staff.service.js';

export class StaffController {
  list = asyncHandler(async (req: Request, res: Response) => {
    const staff = await staffService.listActive(req.params.businessId);
    sendSuccess(res, staff);
  });

  listManage = asyncHandler(async (req: Request, res: Response) => {
    const staff = await staffService.listAll(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, staff);
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const member = await staffService.create(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, member, 201, 'Personel eklendi');
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const member = await staffService.update(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, member, 200, 'Personel güncellendi');
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const member = await staffService.softDelete(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, member, 200, 'Personel pasifleştirildi');
  });
}

export const staffController = new StaffController();
