import type { Request, Response } from 'express';
import { AppointmentStatus, UserRole } from '@prisma/client';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { adminService } from './admin.service.js';

export class AdminController {
  getDashboard = asyncHandler(async (_req: Request, res: Response) => {
    const data = await adminService.getDashboard();
    sendSuccess(res, data);
  });

  listBusinesses = asyncHandler(async (req: Request, res: Response) => {
    const result = await adminService.listBusinesses({
      page: req.query.page !== undefined ? Number(req.query.page) : undefined,
      limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      search: req.query.search as string | undefined,
      status: req.query.status as string | undefined,
      categoryId: req.query.categoryId as string | undefined,
      city: req.query.city as string | undefined,
    });
    sendSuccess(res, result);
  });

  getBusiness = asyncHandler(async (req: Request, res: Response) => {
    const business = await adminService.getBusiness(req.params.id);
    sendSuccess(res, business);
  });

  updateBusiness = asyncHandler(async (req: Request, res: Response) => {
    const business = await adminService.updateBusiness(req.params.id, req.body);
    sendSuccess(res, business, 200, 'İşletme güncellendi');
  });

  deleteBusiness = asyncHandler(async (req: Request, res: Response) => {
    await adminService.deleteBusiness(req.params.id);
    sendSuccess(res, null, 200, 'İşletme silindi');
  });

  listUsers = asyncHandler(async (req: Request, res: Response) => {
    const result = await adminService.listUsers({
      page: req.query.page !== undefined ? Number(req.query.page) : undefined,
      limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      search: req.query.search as string | undefined,
      role: req.query.role as UserRole | undefined,
    });
    sendSuccess(res, result);
  });

  updateUser = asyncHandler(async (req: Request, res: Response) => {
    const user = await adminService.updateUser(req.params.id, req.body);
    sendSuccess(res, user, 200, 'Kullanıcı güncellendi');
  });

  deleteUser = asyncHandler(async (req: Request, res: Response) => {
    await adminService.deleteUser(req.params.id);
    sendSuccess(res, null, 200, 'Kullanıcı silindi');
  });

  sendPasswordReset = asyncHandler(async (req: Request, res: Response) => {
    const result = await adminService.sendPasswordResetEmail(req.params.id);
    sendSuccess(res, result);
  });

  listAppointments = asyncHandler(async (req: Request, res: Response) => {
    const result = await adminService.listAppointments({
      page: req.query.page !== undefined ? Number(req.query.page) : undefined,
      limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      status: req.query.status as AppointmentStatus | undefined,
      businessId: req.query.businessId as string | undefined,
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    });
    sendSuccess(res, result);
  });

  listCategories = asyncHandler(async (_req: Request, res: Response) => {
    const categories = await adminService.listCategories();
    sendSuccess(res, categories);
  });

  createCategory = asyncHandler(async (req: Request, res: Response) => {
    const category = await adminService.createCategory(req.body);
    sendSuccess(res, category, 201, 'Kategori oluşturuldu');
  });

  updateCategory = asyncHandler(async (req: Request, res: Response) => {
    const category = await adminService.updateCategory(req.params.id, req.body);
    sendSuccess(res, category, 200, 'Kategori güncellendi');
  });

  deleteCategory = asyncHandler(async (req: Request, res: Response) => {
    await adminService.deleteCategory(req.params.id);
    sendSuccess(res, null, 200, 'Kategori silindi');
  });

  createBusiness = asyncHandler(async (req: Request, res: Response) => {
    const business = await adminService.createBusiness(req.body);
    sendSuccess(res, business, 201, 'İşletme oluşturuldu');
  });
}

export const adminController = new AdminController();
