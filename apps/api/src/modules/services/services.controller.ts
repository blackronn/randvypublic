import type { Request, Response } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { servicesService } from './services.service.js';

export class ServicesController {
  list = asyncHandler(async (req: Request, res: Response) => {
    const services = await servicesService.listActive(req.params.businessId);
    sendSuccess(res, services);
  });

  listManage = asyncHandler(async (req: Request, res: Response) => {
    const services = await servicesService.listAll(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, services);
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const service = await servicesService.create(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, service, 201, 'Hizmet oluşturuldu');
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const service = await servicesService.update(
      req.params.businessId,
      req.params.serviceId,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, service, 200, 'Hizmet güncellendi');
  });

  reorder = asyncHandler(async (req: Request, res: Response) => {
    const services = await servicesService.reorder(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      req.body.serviceIds,
    );
    sendSuccess(res, services, 200, 'Sıralama güncellendi');
  });

  move = asyncHandler(async (req: Request, res: Response) => {
    const services = await servicesService.moveToSection(
      req.params.businessId,
      req.user!.userId,
      req.user!.role,
      req.body.serviceIds,
      // Alan hic gonderilmediyse de "Genel"e tasi: arayuzde bolumsuz birakma
      // hedefi de bir birakma hedefidir.
      (req.body.sectionId as string | null | undefined) ?? null,
    );
    sendSuccess(res, services, 200, 'Hizmetler taşındı');
  });

  destroy = asyncHandler(async (req: Request, res: Response) => {
    const result = await servicesService.hardDelete(
      req.params.businessId,
      req.params.serviceId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, result, 200, 'Hizmet silindi');
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const service = await servicesService.softDelete(
      req.params.businessId,
      req.params.serviceId,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, service, 200, 'Hizmet pasifleştirildi');
  });
}

export const servicesController = new ServicesController();
