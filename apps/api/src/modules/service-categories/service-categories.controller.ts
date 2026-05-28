import type { Request, Response } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { serviceCategoriesService } from './service-categories.service.js';

export class ServiceCategoriesController {
  list = asyncHandler(async (req: Request, res: Response) => {
    const categories = await serviceCategoriesService.list(req.params.businessId);
    sendSuccess(res, categories);
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const category = await serviceCategoriesService.create(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, category, 201, 'Kategori oluşturuldu');
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const category = await serviceCategoriesService.update(
      req.params.businessId,
      req.params.categoryId,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, category, 200, 'Kategori güncellendi');
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    await serviceCategoriesService.remove(
      req.params.businessId,
      req.params.categoryId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, null, 200, 'Kategori silindi');
  });
}

export const serviceCategoriesController = new ServiceCategoriesController();
