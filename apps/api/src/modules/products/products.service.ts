import { prisma } from '@appointly/database';
import type { StockMovementType } from '@prisma/client';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  type StaffPermission,
  STAFF_PERMISSIONS,
  type ViewerScope,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { recordStockMovement } from './stock.service.js';

/**
 * Urun modulunde gorme, yonetme, stok hareketi ve kar raporu AYRI anahtarlar.
 * Kasadaki personel urunu gorur (PRODUCTS_VIEW) ama alis fiyatini ve kar
 * marjini gormez (PRODUCTS_REPORT), stok sayimi giremez (PRODUCTS_STOCK).
 */
async function assertProductPermission(
  businessId: string,
  userId: string,
  role: string,
  permission: StaffPermission,
): Promise<ViewerScope> {
  await assertBusinessMember(businessId, userId, role);
  const scope = await resolveViewerScope(businessId, userId, role);
  assertPermission(scope, permission);
  // Kapsam geri veriliyor: ayni istekte ikinci bir anahtar sorulacaksa
  // (ornek: acilis stogu) yeniden cozmeye gerek kalmasin.
  return scope;
}

export interface CreateProductInput {
  name: string;
  supplierId?: string | null;
  barcode?: string | null;
  unit?: string;
  purchasePrice?: number;
  salePrice?: number;
  vatRate?: number;
  criticalLevel?: number;
  isConsumable?: boolean;
  /** Ilk stok. Verilirse acilis hareketi olarak yazilir. */
  openingStock?: number;
}

export interface UpdateProductInput extends Omit<CreateProductInput, 'openingStock'> {
  isActive?: boolean;
}

export class ProductsService {
  async list(businessId: string, userId: string, role: string, onlyCritical = false) {
    await assertProductPermission(businessId, userId, role, STAFF_PERMISSIONS.PRODUCTS_VIEW);
    const products = await prisma.product.findMany({
      where: { businessId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: { supplier: { select: { id: true, name: true } } },
    });
    // Kritik seviye filtresi bellekte: urun sayisi az, ek indeks gerektirmez.
    return onlyCritical
      ? products.filter((product) => product.stockQuantity <= product.criticalLevel)
      : products;
  }

  async create(businessId: string, userId: string, role: string, data: CreateProductInput) {
    const scope = await assertProductPermission(
      businessId, userId, role, STAFF_PERMISSIONS.PRODUCTS_MANAGE,
    );
    // Acilis stogu bir stok hareketidir; urun tanimlama yetkisi tek basina
    // depoya miktar yazmaya yetmez.
    if (data.openingStock) {
      assertPermission(scope, STAFF_PERMISSIONS.PRODUCTS_STOCK);
    }

    if (data.supplierId) {
      const supplier = await prisma.supplier.findFirst({
        where: { id: data.supplierId, businessId },
        select: { id: true },
      });
      if (!supplier) throw new AppError('Tedarikçi bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            businessId,
            supplierId: data.supplierId ?? null,
            name: data.name,
            barcode: data.barcode ?? null,
            unit: data.unit ?? 'adet',
            purchasePrice: data.purchasePrice ?? 0,
            salePrice: data.salePrice ?? 0,
            vatRate: data.vatRate ?? 20,
            criticalLevel: data.criticalLevel ?? 0,
            isConsumable: data.isConsumable ?? false,
          },
        });

        // Acilis stogu da hareket olarak yazilir; aksi halde sayac ile defter
        // en basindan birbirini tutmazdi.
        if (data.openingStock && data.openingStock !== 0) {
          await recordStockMovement(tx, {
            businessId,
            productId: product.id,
            type: 'ADJUSTMENT',
            quantity: data.openingStock,
            unitCost: data.purchasePrice ?? null,
            reason: 'Açılış stoğu',
            createdById: userId,
          });
        }

        return tx.product.findUniqueOrThrow({ where: { id: product.id } });
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        // Hangi benzersiz kisit patladi? target'a bakilmazsa barkod cakismasi
        // da "bu isimde urun var" diye anlatilir ve kullanici yanlis alani arar.
        const target = ((error as { meta?: { target?: string[] } }).meta?.target ?? []).join(',');
        throw new AppError(
          target.includes('barcode')
            ? 'Bu barkod başka bir ürüne kayıtlı'
            : 'Bu isimde bir ürün zaten var',
          409,
          ErrorCodes.CONFLICT,
        );
      }
      throw error;
    }
  }

  async update(
    businessId: string,
    productId: string,
    userId: string,
    role: string,
    data: UpdateProductInput,
  ) {
    await assertProductPermission(businessId, userId, role, STAFF_PERMISSIONS.PRODUCTS_MANAGE);
    const existing = await prisma.product.findFirst({
      where: { id: productId, businessId },
      select: { id: true },
    });
    if (!existing) throw new AppError('Ürün bulunamadı', 404, ErrorCodes.NOT_FOUND);

    try {
      return await prisma.product.update({
        where: { id: productId },
        data: {
          ...(data.name !== undefined && { name: data.name }),
          ...(data.supplierId !== undefined && { supplierId: data.supplierId }),
          ...(data.barcode !== undefined && { barcode: data.barcode }),
          ...(data.unit !== undefined && { unit: data.unit }),
          ...(data.purchasePrice !== undefined && { purchasePrice: data.purchasePrice }),
          ...(data.salePrice !== undefined && { salePrice: data.salePrice }),
          ...(data.vatRate !== undefined && { vatRate: data.vatRate }),
          ...(data.criticalLevel !== undefined && { criticalLevel: data.criticalLevel }),
          ...(data.isConsumable !== undefined && { isConsumable: data.isConsumable }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        // Hangi benzersiz kisit patladi? target'a bakilmazsa barkod cakismasi
        // da "bu isimde urun var" diye anlatilir ve kullanici yanlis alani arar.
        const target = ((error as { meta?: { target?: string[] } }).meta?.target ?? []).join(',');
        throw new AppError(
          target.includes('barcode')
            ? 'Bu barkod başka bir ürüne kayıtlı'
            : 'Bu isimde bir ürün zaten var',
          409,
          ErrorCodes.CONFLICT,
        );
      }
      throw error;
    }
  }

  /**
   * Elle stok hareketi: alim, sayim duzeltmesi, fire.
   * Satis hareketleri adisyondan otomatik dogar, buradan girilmez.
   */
  async addMovement(
    businessId: string,
    productId: string,
    userId: string,
    role: string,
    data: { type: StockMovementType; quantity: number; unitCost?: number | null; reason?: string | null },
  ) {
    await assertProductPermission(businessId, userId, role, STAFF_PERMISSIONS.PRODUCTS_STOCK);
    const product = await prisma.product.findFirst({
      where: { id: productId, businessId },
      select: { id: true },
    });
    if (!product) throw new AppError('Ürün bulunamadı', 404, ErrorCodes.NOT_FOUND);

    if (data.type === 'SALE' || data.type === 'SALE_RETURN') {
      throw new AppError(
        'Satış hareketleri adisyondan otomatik oluşur, elle girilemez',
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }
    if (data.quantity === 0) {
      throw new AppError('Miktar sıfır olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }

    await prisma.$transaction(async (tx) => {
      await recordStockMovement(tx, {
        businessId,
        productId,
        type: data.type,
        // Fire ve tuketim daima cikis; alim daima giris. Isaret kullanicinin
        // elinde birakilirsa "10 fire" yazip stogu artiran kaza kacinilmaz.
        quantity: data.type === 'WASTE' || data.type === 'CONSUMPTION'
          ? -Math.abs(data.quantity)
          : data.type === 'PURCHASE'
            ? Math.abs(data.quantity)
            : data.quantity,
        unitCost: data.unitCost ?? null,
        reason: data.reason ?? null,
        createdById: userId,
      });
    });

    return prisma.product.findUniqueOrThrow({ where: { id: productId } });
  }

  /**
   * Barkoddan urun bulur — kameradan okunan kod buraya gelir.
   *
   * Barkod isletmeye ozeldir, evrensel degil: ayni EAN kodu iki isletmede
   * farkli urune baglanmis olabilir, o yuzden arama her zaman businessId ile
   * daraltilir (indeks: @@index([businessId, barcode])).
   *
   * Bulunamayan kodda 404 DEGIL, null doner. Kasada bilinmeyen bir kod
   * okutmak bir hata degil, bir soru: "bu barkodu hangi urune baglayalim?"
   * Arayuz bu soruyu sorup barkodu urune yazar; ikinci okutmada urun
   * dogrudan gelir. Barkodun "aklinda tutulmasi" budur.
   */
  async findByBarcode(businessId: string, userId: string, role: string, barcode: string) {
    await assertProductPermission(businessId, userId, role, STAFF_PERMISSIONS.PRODUCTS_VIEW);
    const code = barcode.trim();
    if (!code) return null;
    return prisma.product.findFirst({
      where: { businessId, barcode: code, isActive: true },
      include: { supplier: { select: { id: true, name: true } } },
    });
  }

  async listMovements(
    businessId: string,
    userId: string,
    role: string,
    filters: { productId?: string; limit?: number },
  ) {
    // Stok gecmisi de PRODUCTS_VIEW altinda (bkz. anahtarin aciklamasi).
    await assertProductPermission(businessId, userId, role, STAFF_PERMISSIONS.PRODUCTS_VIEW);
    return prisma.stockMovement.findMany({
      where: { businessId, ...(filters.productId ? { productId: filters.productId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: filters.limit ?? 100,
      include: { product: { select: { id: true, name: true, unit: true } } },
    });
  }

  /**
   * Urun satis raporu: ciro, maliyet ve kar.
   *
   * Maliyet satis anindaki `unitCost` snapshot'indan okunur; urunun bugunku
   * alis fiyatindan DEGIL. Aksi halde fiyat degisince gecmis kar kayardi.
   */
  async report(businessId: string, userId: string, role: string, from: Date, to: Date) {
    await assertProductPermission(businessId, userId, role, STAFF_PERMISSIONS.PRODUCTS_REPORT);

    const items = await prisma.checkoutItem.findMany({
      where: {
        itemType: 'PRODUCT',
        productId: { not: null },
        checkout: { businessId, isCancelled: false, checkedOutAt: { gte: from, lte: to } },
      },
      select: {
        productId: true,
        nameSnapshot: true,
        quantity: true,
        unitPrice: true,
        unitCost: true,
        discount: true,
        allocatedDiscount: true,
      },
    });

    const byProduct = new Map<string, {
      name: string; quantity: number; revenue: number; cost: number;
    }>();

    for (const item of items) {
      const key = item.productId!;
      if (!byProduct.has(key)) {
        byProduct.set(key, { name: item.nameSnapshot, quantity: 0, revenue: 0, cost: 0 });
      }
      const entry = byProduct.get(key)!;
      entry.quantity += item.quantity;
      // Net ciro: satir indirimi ve adisyon geneli indiriminin bu satira dusen
      // payi dusulur.
      entry.revenue += item.unitPrice * item.quantity - item.discount - item.allocatedDiscount;
      entry.cost += (item.unitCost ?? 0) * item.quantity;
    }

    const rows = Array.from(byProduct.entries())
      .map(([productId, entry]) => ({
        productId,
        name: entry.name,
        quantity: entry.quantity,
        revenue: entry.revenue,
        cost: entry.cost,
        profit: entry.revenue - entry.cost,
        marginPct: entry.revenue > 0
          ? Math.round(((entry.revenue - entry.cost) / entry.revenue) * 100)
          : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      from,
      to,
      rows,
      summary: {
        revenue: rows.reduce((sum, row) => sum + row.revenue, 0),
        cost: rows.reduce((sum, row) => sum + row.cost, 0),
        profit: rows.reduce((sum, row) => sum + row.profit, 0),
      },
    };
  }
}

export const productsService = new ProductsService();
