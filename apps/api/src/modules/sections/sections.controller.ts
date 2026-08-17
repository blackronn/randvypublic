import type { Request, Response } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { sectionsService } from './sections.service.js';

export class SectionsController {
  list = asyncHandler(async (req: Request, res: Response) => {
    // Panel pasif bolumleri de gorur; public liste yalnizca aktifleri.
    const includeInactive = !!req.user && req.query.includeInactive === 'true';
    const sections = await sectionsService.list(req.params.businessId, includeInactive);
    sendSuccess(res, sections);
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const section = await sectionsService.create(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, section, 201, 'Bölüm oluşturuldu');
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const section = await sectionsService.update(
      req.params.businessId,
      req.params.sectionId,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, section, 200, 'Bölüm güncellendi');
  });

  reorder = asyncHandler(async (req: Request, res: Response) => {
    const sections = await sectionsService.reorder(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      (req.body as { sectionIds: string[] }).sectionIds,
    );
    sendSuccess(res, sections, 200, 'Sıralama kaydedildi');
  });

  hide = asyncHandler(async (req: Request, res: Response) => {
    const section = await sectionsService.hide(
      req.params.businessId,
      req.params.sectionId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, section, 200, 'Bölüm gizlendi');
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    await sectionsService.remove(
      req.params.businessId,
      req.params.sectionId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, null, 200, 'Bölüm silindi');
  });
}

export const sectionsController = new SectionsController();
