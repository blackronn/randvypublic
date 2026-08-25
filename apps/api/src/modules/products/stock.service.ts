import type { Prisma, StockMovementType } from '@prisma/client';

/**
 * STOK HAREKETI YAZIMI — tek giris noktasi.
 *
 * Her hareket hem defter satirini hem denormalize sayaci gunceller. Ikisi ayri
 * yerlerden yazilirsa kacinilmaz olarak birbirinden kayar; o yuzden stok
 * yalnizca buradan degisir.
 *
 * `quantity` ISARETLIDIR: giriste pozitif, cikista negatif.
 */
export async function recordStockMovement(
  tx: Prisma.TransactionClient,
  input: {
    businessId: string;
    productId: string;
    type: StockMovementType;
    quantity: number;
    unitCost?: number | null;
    reason?: string | null;
    checkoutId?: string | null;
    createdById?: string | null;
  },
): Promise<void> {
  if (input.quantity === 0) return;

  await tx.stockMovement.create({
    data: {
      businessId: input.businessId,
      productId: input.productId,
      type: input.type,
      quantity: input.quantity,
      unitCost: input.unitCost ?? null,
      reason: input.reason ?? null,
      checkoutId: input.checkoutId ?? null,
      createdById: input.createdById ?? null,
    },
  });

  await tx.product.update({
    where: { id: input.productId },
    data: { stockQuantity: { increment: input.quantity } },
  });
}

/**
 * Adisyondaki urun kalemlerinden stok duser.
 *
 * Stok NEGATIFE DUSEBILIR ve bu bilincli: kasada musteri beklerken satisi
 * reddetmek, sayimi eksik olan bir isletmeyi calisamaz hale getirir. Eksi
 * bakiye urun raporunda gorunur ve isletme sayim yaparak duzeltir.
 */
export async function applyCheckoutStock(
  tx: Prisma.TransactionClient,
  input: { checkoutId: string; businessId: string; createdById?: string | null },
): Promise<void> {
  const items = await tx.checkoutItem.findMany({
    where: { checkoutId: input.checkoutId, itemType: 'PRODUCT', productId: { not: null } },
    select: { productId: true, quantity: true, unitCost: true },
  });

  for (const item of items) {
    await recordStockMovement(tx, {
      businessId: input.businessId,
      productId: item.productId!,
      type: 'SALE',
      quantity: -Math.abs(item.quantity),
      unitCost: item.unitCost,
      reason: 'Adisyon satışı',
      checkoutId: input.checkoutId,
      createdById: input.createdById,
    });
  }
}

/**
 * Adisyon iptalinde satilan urunleri stoga geri koyar.
 *
 * Iki kez cagrilmaya karsi korumali: ayni adisyon icin daha once SALE_RETURN
 * yazilmissa tekrar yazmaz. Aksi halde iptal edilen bir adisyon iki kez
 * islenirse stok gercekte olmayan urunle sisirdi.
 */
export async function revertCheckoutStock(
  tx: Prisma.TransactionClient,
  input: { checkoutId: string; businessId: string; createdById?: string | null },
): Promise<void> {
  const alreadyReturned = await tx.stockMovement.count({
    where: { checkoutId: input.checkoutId, type: 'SALE_RETURN' },
  });
  if (alreadyReturned > 0) return;

  const sales = await tx.stockMovement.findMany({
    where: { checkoutId: input.checkoutId, type: 'SALE' },
    select: { productId: true, quantity: true, unitCost: true },
  });

  for (const sale of sales) {
    await recordStockMovement(tx, {
      businessId: input.businessId,
      productId: sale.productId,
      type: 'SALE_RETURN',
      // Satis negatifti; ters kayit pozitif.
      quantity: Math.abs(sale.quantity),
      unitCost: sale.unitCost,
      reason: 'Adisyon iptali',
      checkoutId: input.checkoutId,
      createdById: input.createdById,
    });
  }
}

/**
 * Randevu tamamlandiginda hizmetin sarf malzemesini stoktan duser.
 *
 * Sarf malzeme adisyonda kalem olarak gorunmez; boya, folyo gibi seyler
 * musteriye satilmaz ama stoktan eksilir.
 */
export async function consumeServiceProducts(
  tx: Prisma.TransactionClient,
  input: {
    businessId: string;
    serviceIds: string[];
    checkoutId?: string | null;
    createdById?: string | null;
  },
): Promise<void> {
  if (input.serviceIds.length === 0) return;

  const usages = await tx.serviceProductUsage.findMany({
    where: { serviceId: { in: input.serviceIds } },
    select: { productId: true, quantity: true },
  });
  if (usages.length === 0) return;

  // Ayni urun birden fazla hizmette gecebilir; miktarlar toplanir.
  const totals = new Map<string, number>();
  for (const usage of usages) {
    totals.set(usage.productId, (totals.get(usage.productId) ?? 0) + usage.quantity);
  }

  for (const [productId, quantity] of totals) {
    await recordStockMovement(tx, {
      businessId: input.businessId,
      productId,
      type: 'CONSUMPTION',
      quantity: -quantity,
      reason: 'Hizmet sarf malzemesi',
      checkoutId: input.checkoutId,
      createdById: input.createdById,
    });
  }
}

/**
 * Randevu tamamlandiginda o randevunun TUM hizmetlerinin sarf malzemesini duser.
 *
 * NEDEN RANDEVUDA, ADISYONDA DEGIL: sarf malzeme hizmet YAPILINCA tukenir,
 * para alininca degil. Adisyona baglasaydik paketten seans kullanan musteri
 * (yeni adisyon acilmiyor) ve adisyonu sonra kesilen randevu atlanirdi.
 *
 * TAM OLARAK BIR KEZ calisir: iki cagiran da (manuel `complete()` ve otomatik
 * tamamlama job'u) CONFIRMED -> COMPLETED gecisini atomik yapiyor ve bu
 * fonksiyon o gecisin icinde cagriliyor.
 */
export async function consumeAppointmentServiceProducts(
  tx: Prisma.TransactionClient,
  input: { appointmentId: string; businessId: string; createdById?: string | null },
): Promise<void> {
  const appointment = await tx.appointment.findUnique({
    where: { id: input.appointmentId },
    select: {
      serviceId: true,
      services: { select: { serviceId: true } },
    },
  });
  if (!appointment) return;

  // Cok hizmetli randevuda birincil hizmet `services` icinde de gecer; tekille.
  const serviceIds = [
    ...new Set([appointment.serviceId, ...appointment.services.map((s) => s.serviceId)]),
  ];

  await consumeServiceProducts(tx, {
    businessId: input.businessId,
    serviceIds,
    createdById: input.createdById,
  });
}
