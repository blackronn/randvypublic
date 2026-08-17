import { Router } from 'express';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { servicesController } from './services.controller.js';
import {
  businessIdParamValidator,
  createServiceValidator,
  moveServicesValidator,
  reorderServicesValidator,
  serviceIdParamValidator,
  updateServiceValidator,
} from './services.validators.js';

export const servicesRouter = Router({ mergeParams: true });

servicesRouter.get(
  '/',
  businessIdParamValidator,
  validateRequest,
  servicesController.list,
);

servicesRouter.get(
  '/manage',
  authenticate,
  businessIdParamValidator,
  validateRequest,
  servicesController.listManage,
);

servicesRouter.post(
  '/',
  authenticate,
  createServiceValidator,
  validateRequest,
  servicesController.create,
);

// '/:serviceId' rotalarindan once tanimlanmali; aksi halde 'reorder' id sanilir.
servicesRouter.patch(
  '/reorder',
  authenticate,
  reorderServicesValidator,
  validateRequest,
  servicesController.reorder,
);
// Ayni gerekce: '/:serviceId'den once.
servicesRouter.patch(
  '/move',
  authenticate,
  moveServicesValidator,
  validateRequest,
  servicesController.move,
);

servicesRouter.put(
  '/:serviceId',
  authenticate,
  updateServiceValidator,
  validateRequest,
  servicesController.update,
);

// Kalici silme ayri bir rota: '/:serviceId' pasiflestirme davranisini korur,
// boylece mevcut istemciler kazara kalici silme yapmaz.
servicesRouter.delete(
  '/:serviceId/permanent',
  authenticate,
  serviceIdParamValidator,
  validateRequest,
  servicesController.destroy,
);

servicesRouter.delete(
  '/:serviceId',
  authenticate,
  serviceIdParamValidator,
  validateRequest,
  servicesController.remove,
);
