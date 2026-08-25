import { body, param } from 'express-validator';

export const businessIdParamValidator = [
  param('businessId').isUUID().withMessage('Geçerli bir işletme ID girin'),
];

export const serviceIdParamValidator = [
  param('businessId').isUUID(),
  param('serviceId').isUUID(),
];

export const createServiceValidator = [
  param('businessId').isUUID(),
  body('name').trim().notEmpty().isLength({ max: 200 }),
  body('description').optional({ values: 'null' }).isString().isLength({ max: 2000 }),
  body('durationMinutes').isInt({ min: 5, max: 480 }),
  // "Fiyat belirtmek istemiyorum" isaretliyse fiyat gonderilmez; zorunluluk
  // servis katmaninda isPriceHidden'a gore denetlenir.
  body('price').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('maxPrice').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('isPriceHidden').optional().isBoolean(),
  body('currency').optional().isString().isLength({ min: 3, max: 3 }),
  // categoryId onceden HIC dogrulanmiyordu; baska bir isletmenin kategori
  // kimligi hizmete yazilabiliyordu. Sahiplik kontrolu servis katmaninda
  // (resolveServiceSection), bicim kontrolu burada.
  body('categoryId').optional({ values: 'null' }).isUUID(),
  body('sectionId').optional({ values: 'null' }).isUUID(),
];

export const reorderServicesValidator = [
  param('businessId').isUUID(),
  body('serviceIds')
    .isArray({ min: 1, max: 500 })
    .withMessage('Sıralanacak hizmet listesi gerekli'),
  body('serviceIds.*').isUUID().withMessage('Geçersiz hizmet ID'),
];

/** Surukle-birak ve coklu secim ayni ucu kullanir; tek hizmet de bir dizidir. */
export const moveServicesValidator = [
  param('businessId').isUUID(),
  body('serviceIds')
    .isArray({ min: 1, max: 500 })
    .withMessage('Taşınacak hizmet listesi gerekli'),
  body('serviceIds.*').isUUID().withMessage('Geçersiz hizmet ID'),
  // null = "Genel"e tasi (bolumden cikar).
  body('sectionId').optional({ values: 'null' }).isUUID().withMessage('Geçersiz bölüm ID'),
];

export const updateServiceValidator = [
  param('businessId').isUUID(),
  param('serviceId').isUUID(),
  body('name').optional().trim().notEmpty().isLength({ max: 200 }),
  body('description').optional({ values: 'null' }).isString(),
  body('durationMinutes').optional().isInt({ min: 5, max: 480 }),
  body('price').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('maxPrice').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('isPriceHidden').optional().isBoolean(),
  body('isActive').optional().isBoolean(),
  body('categoryId').optional({ values: 'null' }).isUUID(),
  body('sectionId').optional({ values: 'null' }).isUUID(),
];
