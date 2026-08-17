import type { Prisma } from '@prisma/client';
import { packagesService } from '../packages/packages.service.js';
import { revertCheckoutStock } from '../products/stock.service.js';
import { revertCouponInTransaction } from '../coupons/coupons.service.js';
import { revertCommissionsInTransaction } from '../commissions/commissions.service.js';
import { resolvePaymentStatus } from './sales-policy.js';

/**
 * ADISYON YAN ETKILERININ TEK SAHIBI
 *
 * Adisyon kesilirken ve iptal edilirken birden fazla defter etkileniyor: paket
 * seansi, (ilerideki fazlarda) stok, kupon ve prim. Her modul bu isi kendi
 * route'una eklerse ayni transaction'da tanimsiz sirada yazma olur; en somut
 * sonucu da tekil tahsilat iptalinde yan etkilerin hic calismamasidir.
 *
 * O yuzden sira BURADA sabit ve yorumlu tutulur; modul eklerken route'a degil
 * bu dosyaya yazilir.
 *
 * IPTAL SIRASI (yeni moduller bu siraya eklenir):
 *   1. kupon kullanimi iptali          — Faz 5
 *   2. stok satis iadesi (SALE_RETURN) — Faz 4
 *   3. paket seansinin geri verilmesi  — BURADA
 *   4. prim tahakkukunun guncellenmesi — Faz 6 (EN SON: digerlerinin sonucunu okur)
 */

export type RevertScope =
  /** Adisyonun tamami iptal ediliyor. */
  | { scope: 'FULL' }
  /** Tek bir tahsilat iptal ediliyor; adisyon ayakta kaliyor. */
  | { scope: 'PAYMENT'; paymentId: string };

export interface RevertActor {
  userId: string;
}

/**
 * Adisyonun yan etkilerini geri alir.
 *
 * FULL: adisyon iptal edilir, tahsilatlari iptal edilir, paket seansi geri verilir.
 * PAYMENT: yalnizca bir tahsilat iptal edilir; paket seansina DOKUNULMAZ (hizmet
 * verilmis durumda, yalnizca tahsilat kaydi yanlis girilmis).
 *
 * Her iki durumda da `paymentStatus` yeniden hesaplanir — aksi halde tahsilati
 * iptal edilen adisyon "ödendi" olarak kalir ve borc takibinde gorunmezdi.
 */
export async function revertCheckoutSideEffects(
  tx: Prisma.TransactionClient,
  checkoutId: string,
  actor: RevertActor,
  options: RevertScope,
): Promise<void> {
  const checkout = await tx.checkout.findUniqueOrThrow({
    where: { id: checkoutId },
    select: { id: true, total: true, appointmentId: true },
  });

  if (options.scope === 'FULL') {
    await tx.checkoutPayment.updateMany({
      where: { checkoutId, isCancelled: false },
      data: { isCancelled: true },
    });
  } else {
    await tx.checkoutPayment.update({
      where: { id: options.paymentId },
      data: { isCancelled: true },
    });
  }

  // 1. Kupon kullanimi geri verilir; musteri kuponu tekrar kullanabilir.
  if (options.scope === 'FULL') {
    await revertCouponInTransaction(tx, checkoutId);
  }

  // 2. Stok satis iadesi — satilan urunler stoga geri konur.
  if (options.scope === 'FULL') {
    const business = await tx.checkout.findUniqueOrThrow({
      where: { id: checkoutId },
      select: { businessId: true },
    });
    await revertCheckoutStock(tx, {
      checkoutId,
      businessId: business.businessId,
      createdById: actor.userId,
    });
  }

  // 3. Paket seansi — yalnizca adisyonun tamami iptal edildiginde.
  //
  // Randevunun DURUMUNA bilerek dokunulmuyor. Adisyon acilirken randevu
  // COMPLETED'a cekiliyor; iptalde eski duruma dondurmek icin "eski durum"
  // hicbir yerde saklanmiyor ve CONFIRMED'a cekmek yanlis olurdu: hizmet
  // verilmis, yalnizca adisyon yanlis kesilmis olabilir. Isletme randevuyu
  // ayrica iptal edebilir.
  if (options.scope === 'FULL' && checkout.appointmentId) {
    await packagesService.revertAppointmentConsumptionInTransaction(
      tx,
      checkout.appointmentId,
      { userId: actor.userId },
    );
  }

  // 4. Prim ters kaydi — EN SON, cunku digerlerinin sonucunu okur.
  if (options.scope === 'FULL') {
    await revertCommissionsInTransaction(tx, checkoutId);
  }

  // Kalan tahsilatlara gore odeme durumu. Iptal edilen adisyonun kendi durumu
  // `isCancelled` ile tasindigi icin burada yalnizca tutar-tahsilat iliskisi
  // guncellenir.
  const remaining = await tx.checkoutPayment.findMany({
    where: { checkoutId, isCancelled: false },
    select: { amount: true },
  });

  await tx.checkout.update({
    where: { id: checkoutId },
    data: {
      paymentStatus: resolvePaymentStatus(checkout.total, remaining) as never,
      updatedById: actor.userId,
    },
  });
}
