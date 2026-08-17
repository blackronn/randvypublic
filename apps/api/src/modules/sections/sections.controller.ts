import type { Request, Response } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { sectionsService } from './sections.service.js';
import { assertBusinessMember } from '../../lib/business-access.js';

export class SectionsController {
  /** Public: yalnizca aktif bolumler. */
  list = asyncHandler(async (req: Request, res: Response) => {
    const sections = await sectionsService.list(req.params.businessId, false);
    sendSuccess(res, sections);
  });

  /** Panel: gizlenmis bolumler de doner. */
  listForPanel = asyncHandler(async (req: Request, res: Response) => {
    // Uyelik kontrolu SART: bu uc gizlenmis bolumleri de donduruyor ve yalnizca
    // `authenticate` ile korunuyordu, yani herhangi bir oturum acmis kullanici
    // baska bir isletmenin bolum yapisini okuyabiliyordu. Kardes uc
    // (/services/manage) kullaniciyi servise gecirip kontrol ettiriyor;
    // burada atlanmis.
    await assertBusinessMember(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
    );
    const sections = await sectionsService.list(req.params.businessId, true);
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

  createFromPresets = asyncHandler(async (req: Request, res: Response) => {
    const sections = await sectionsService.createFromPresets(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      (req.body as { names: string[] }).names,
    );
    sendSuccess(res, sections, 201, 'Bölümler eklendi');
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
