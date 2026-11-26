import type { Request, Response } from 'express';
import { AppError, ErrorCodes, asyncHandler, sendSuccess } from '../../utils/errors.js';
import { processAndSaveImage } from '../../utils/upload.js';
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

  getHours = asyncHandler(async (req: Request, res: Response) => {
    const hours = await staffService.getStaffHours(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, hours);
  });

  updateHours = asyncHandler(async (req: Request, res: Response) => {
    const hours = await staffService.updateStaffHours(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
      req.body.hours,
    );
    sendSuccess(res, hours, 200, 'Çalışma saatleri güncellendi');
  });

  resetHours = asyncHandler(async (req: Request, res: Response) => {
    const hours = await staffService.resetStaffHours(req.params.businessId, req.params.staffId, req.user!.userId, req.user!.role);
    sendSuccess(res, hours, 200, 'İşletme çalışma saatleri varsayılanına dönüldü');
  });

  toggleAvailability = asyncHandler(async (req: Request, res: Response) => {
    const member = await staffService.toggleAvailability(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, member, 200, member.isAvailable ? 'Müsait duruma getirildi' : 'Müsait değil duruma getirildi');
  });

  setAutoConfirm = asyncHandler(async (req: Request, res: Response) => {
    const member = await staffService.setAutoConfirm(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
      req.body.autoConfirmAppointments === true,
    );
    sendSuccess(
      res,
      member,
      200,
      member.autoConfirmAppointments ? 'Otomatik onay açıldı' : 'Otomatik onay kapatıldı',
    );
  });

  updateServices = asyncHandler(async (req: Request, res: Response) => {
    const member = await staffService.updateServices(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
      req.body.serviceIds,
    );
    sendSuccess(res, member, 200, 'Hizmetler güncellendi');
  });

  uploadAvatar = asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new AppError('image dosyası zorunludur', 422, ErrorCodes.VALIDATION_ERROR);
    }
    const result = await processAndSaveImage(req.file.buffer, 'avatar', req.file.originalname);
    const member = await staffService.updateAvatar(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
      result.url,
    );
    sendSuccess(res, member, 201, 'Fotoğraf yüklendi');
  });

  deleteAvatar = asyncHandler(async (req: Request, res: Response) => {
    const member = await staffService.updateAvatar(
      req.params.businessId,
      req.params.staffId,
      req.user!.userId,
      req.user!.role,
      null,
    );
    sendSuccess(res, member, 200, 'Fotoğraf silindi');
  });
}

export const staffController = new StaffController();
