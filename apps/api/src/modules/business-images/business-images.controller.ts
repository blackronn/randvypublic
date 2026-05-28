import type { Request, Response } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { businessImagesService } from './business-images.service.js';

export class BusinessImagesController {
  list = asyncHandler(async (req: Request, res: Response) => {
    const images = await businessImagesService.list(req.params.businessId);
    sendSuccess(res, images);
  });

  add = asyncHandler(async (req: Request, res: Response) => {
    const image = await businessImagesService.add(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      req.body.url,
    );
    sendSuccess(res, image, 201, 'Fotoğraf eklendi');
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    await businessImagesService.remove(
      req.params.businessId,
      req.params.imageId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, null, 200, 'Fotoğraf silindi');
  });

  reorder = asyncHandler(async (req: Request, res: Response) => {
    const images = await businessImagesService.reorder(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      req.body.ids,
    );
    sendSuccess(res, images, 200, 'Sıralama güncellendi');
  });
}

export const businessImagesController = new BusinessImagesController();
