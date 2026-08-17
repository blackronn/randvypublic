import { prisma } from '@appointly/database';
import type { Prisma } from '@prisma/client';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  type StaffPermission,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import {
  normalizeCouponCode,
  resolveCouponDiscount,
  type CouponContext,
} from './coupon-policy.js';

export interface CouponInput {
  code: string;
  description?: string | null;
  discountType?: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discountValue: number;
  maxDiscount?: number | null;
  minSubtotal?: number;
  usageLimit?: number | null;
  perCustomerLimit?: number | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  firstTimeOnly?: boolean;
  serviceIds?: string[];
  categoryIds?: string[];
  isActive?: boolean;
}

/**
 * Musteri daha once bu isletmeden hizmet aldi mi?
 *
 * "Ilk kez gelen musteri" kuponu ve musteri basina limit icin gerekli. Sorgu
 * KASADA MUSTERI BEKLERKEN calisiyor, o yuzden EXISTS + LIMIT 1 mantigiyla
 * (`findFirst`) ve migration'da acilan kismi indeksle yazildi.
 */
export async function isReturningCustomer(
  tx: Prisma.TransactionClient,
  businessId: string,
  identity: { customerId?: string | null; manualCustomerId?: string | null },
): Promise<boolean> {
  if (!identity.customerId && !identity.manualCustomerId) return false;

  const previous = await tx.checkout.findFirst({
    where: {
      businessId,
      isCancelled: false,
      ...(identity.customerId
        ? { customerId: identity.customerId }
        : { manualCustomerId: identity.manualCustomerId }),
    },
    select: { id: true },
  });
  return previous !== null;
}

/**
 * Adisyona kupon uygular ve kullanim satirini yazar.
 *
 * Adisyon olusturma transaction'i icinde cagrilir. Indirim tutarini DONER;
 * cagiran onu toplam hesabina katar. Kupon gecersizse hata firlatir — sessizce
 * indirimsiz devam etmek, musteriye soz verilen indirimi yutmak olurdu.
 */
export async function applyCouponInTransaction(
  tx: Prisma.TransactionClient,
  input: {
    businessId: string;
    code: string;
    customerId?: string | null;
    manualCustomerId?: string | null;
    items: CouponContext['items'];
  },
): Promise<{ couponId: string; discount: number }> {
  const code = normalizeCouponCode(input.code);

  // Kupon satirini kilitle: es zamanli iki adisyon son kullanim hakkini
  // paylasamasin.
  const coupon = await tx.coupon.findFirst({
    where: { businessId: input.businessId, code },
  });
  if (!coupon) throw new AppError('Kupon bulunamadı', 404, ErrorCodes.NOT_FOUND);

  await tx.$queryRaw`SELECT id FROM coupons WHERE id = ${coupon.id}::uuid FOR UPDATE`;

  const [totalUses, customerUses, returning] = await Promise.all([
    tx.couponRedemption.count({ where: { couponId: coupon.id, isCancelled: false } }),
    input.customerId || input.manualCustomerId
      ? tx.couponRedemption.count({
          where: {
            couponId: coupon.id,
            isCancelled: false,
            ...(input.customerId
              ? { customerId: input.customerId }
              : { manualCustomerId: input.manualCustomerId }),
          },
        })
      : Promise.resolve(0),
    isReturningCustomer(tx, input.businessId, input),
  ]);

  const result = resolveCouponDiscount(
    {
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      maxDiscount: coupon.maxDiscount,
      minSubtotal: coupon.minSubtotal,
      usageLimit: coupon.usageLimit,
      perCustomerLimit: coupon.perCustomerLimit,
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
      firstTimeOnly: coupon.firstTimeOnly,
      serviceIds: coupon.serviceIds,
      categoryIds: coupon.categoryIds,
      isActive: coupon.isActive,
    },
    { now: new Date(), items: input.items, totalUses, customerUses, isReturningCustomer: returning },
  );

  if (!result.ok) throw new AppError(result.reason, 409, ErrorCodes.CONFLICT);

  return { couponId: coupon.id, discount: result.discount };
}

/**
 * Musteri randevu alirken girdigi kodu SORAR — hicbir sey yazmaz.
 *
 * Neden ayri bir fonksiyon: applyCouponInTransaction kupon satirini FOR UPDATE
 * ile kilitler ve gecersizlikte HATA FIRLATIR. Ikisi de burada yanlis olurdu —
 * musteri kod yazarken satiri kilitlemek es zamanli adisyonlari bekletir,
 * gecersiz kodda 500 benzeri bir hata yerine "neden gecersiz" cevabi gerekir.
 *
 * BU BIR REZERVASYON DEGIL. Randevu aninda para tahsil edilmedigi icin kupon
 * hakki burada dusmez; son soz adisyonundur. Randevu ile adisyon arasinda
 * kuponun hakki dolabilir, o yuzden arayuz "indirim uygulandi" degil
 * "kasada uygulanacak" demeli.
 */
export async function previewCoupon(input: {
  businessId: string;
  code: string;
  serviceIds: string[];
  customerId?: string | null;
}): Promise<
  | { valid: true; code: string; discount: number; eligibleTotal: number }
  | { valid: false; reason: string }
> {
  const code = normalizeCouponCode(input.code);
  if (!code) return { valid: false, reason: 'Kupon kodu girin' };

  const coupon = await prisma.coupon.findFirst({
    where: { businessId: input.businessId, code },
  });
  // Kodun var olup olmadigini ayirt etmiyoruz — gecersiz kod ile yanlis yazilmis
  // kod musteri icin ayni sey.
  if (!coupon) return { valid: false, reason: 'Bu kupon kodu geçersiz' };

  const services = await prisma.service.findMany({
    where: { id: { in: input.serviceIds }, businessId: input.businessId, isActive: true },
    select: { id: true, categoryId: true, price: true },
  });

  const items = services.map((service) => ({
    serviceId: service.id,
    categoryId: service.categoryId,
    itemType: 'SERVICE' as const,
    // Service.price TL cinsinden Decimal; kupon matematiginin tamami KURUS.
    // Cevirmezsek indirim 100 kat yanlis cikar.
    lineTotal: Math.round(Number(service.price) * 100),
  }));

  const [totalUses, customerUses, returning] = await Promise.all([
    prisma.couponRedemption.count({ where: { couponId: coupon.id, isCancelled: false } }),
    input.customerId
      ? prisma.couponRedemption.count({
          where: { couponId: coupon.id, isCancelled: false, customerId: input.customerId },
        })
      : Promise.resolve(0),
    isReturningCustomer(prisma as never, input.businessId, { customerId: input.customerId }),
  ]);

  const result = resolveCouponDiscount(
    {
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      maxDiscount: coupon.maxDiscount,
      minSubtotal: coupon.minSubtotal,
      usageLimit: coupon.usageLimit,
      perCustomerLimit: coupon.perCustomerLimit,
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
      firstTimeOnly: coupon.firstTimeOnly,
      serviceIds: coupon.serviceIds,
      categoryIds: coupon.categoryIds,
      isActive: coupon.isActive,
    },
    { now: new Date(), items, totalUses, customerUses, isReturningCustomer: returning },
  );

  if (!result.ok) return { valid: false, reason: result.reason };
  return {
    valid: true,
    code,
    discount: result.discount,
    eligibleTotal: result.eligibleTotal,
  };
}

/** Adisyon iptalinde kupon kullanimini geri verir. */
export async function revertCouponInTransaction(
  tx: Prisma.TransactionClient,
  checkoutId: string,
): Promise<void> {
  await tx.couponRedemption.updateMany({
    where: { checkoutId, isCancelled: false },
    data: { isCancelled: true },
  });
}

/**
 * Kupon gorme ve kupon tanimlama AYRI anahtarlar: kasadaki personel hangi
 * kuponun gecerli oldugunu gorebilmeli ama indirim orani belirleyememeli.
 *
 * Adisyonda kupon UYGULAMA yetkisi (CHECKOUTS_COUPON) burada degil, adisyon
 * ucunda sorulur.
 */
async function assertCouponPermission(
  businessId: string,
  userId: string,
  role: string,
  permission: StaffPermission,
) {
  await assertBusinessMember(businessId, userId, role);
  const scope = await resolveViewerScope(businessId, userId, role);
  assertPermission(scope, permission);
}

export class CouponsService {
  async list(businessId: string, userId: string, role: string) {
    await assertCouponPermission(businessId, userId, role, STAFF_PERMISSIONS.COUPONS_VIEW);
    const coupons = await prisma.coupon.findMany({
      where: { businessId },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
      include: { _count: { select: { redemptions: true } } },
    });
    return coupons;
  }

  async create(businessId: string, userId: string, role: string, data: CouponInput) {
    await assertCouponPermission(businessId, userId, role, STAFF_PERMISSIONS.COUPONS_MANAGE);
    this.assertRules(data);

    try {
      return await prisma.coupon.create({
        data: {
          businessId,
          code: normalizeCouponCode(data.code),
          description: data.description ?? null,
          discountType: data.discountType ?? 'PERCENTAGE',
          discountValue: data.discountValue,
          maxDiscount: data.maxDiscount ?? null,
          minSubtotal: data.minSubtotal ?? 0,
          usageLimit: data.usageLimit ?? null,
          perCustomerLimit: data.perCustomerLimit ?? null,
          startsAt: data.startsAt ?? null,
          endsAt: data.endsAt ?? null,
          firstTimeOnly: data.firstTimeOnly ?? false,
          serviceIds: data.serviceIds ?? [],
          categoryIds: data.categoryIds ?? [],
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new AppError('Bu kod zaten kullanılıyor', 409, ErrorCodes.CONFLICT);
      }
      throw error;
    }
  }

  async update(
    businessId: string,
    couponId: string,
    userId: string,
    role: string,
    data: Partial<CouponInput>,
  ) {
    await assertCouponPermission(businessId, userId, role, STAFF_PERMISSIONS.COUPONS_MANAGE);
    const existing = await prisma.coupon.findFirst({
      where: { id: couponId, businessId },
      select: { id: true },
    });
    if (!existing) throw new AppError('Kupon bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (data.discountValue !== undefined) this.assertRules(data as CouponInput);

    try {
      return await prisma.coupon.update({
        where: { id: couponId },
        data: {
          ...(data.code !== undefined && { code: normalizeCouponCode(data.code) }),
          ...(data.description !== undefined && { description: data.description }),
          ...(data.discountType !== undefined && { discountType: data.discountType }),
          ...(data.discountValue !== undefined && { discountValue: data.discountValue }),
          ...(data.maxDiscount !== undefined && { maxDiscount: data.maxDiscount }),
          ...(data.minSubtotal !== undefined && { minSubtotal: data.minSubtotal }),
          ...(data.usageLimit !== undefined && { usageLimit: data.usageLimit }),
          ...(data.perCustomerLimit !== undefined && { perCustomerLimit: data.perCustomerLimit }),
          ...(data.startsAt !== undefined && { startsAt: data.startsAt }),
          ...(data.endsAt !== undefined && { endsAt: data.endsAt }),
          ...(data.firstTimeOnly !== undefined && { firstTimeOnly: data.firstTimeOnly }),
          ...(data.serviceIds !== undefined && { serviceIds: data.serviceIds }),
          ...(data.categoryIds !== undefined && { categoryIds: data.categoryIds }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new AppError('Bu kod zaten kullanılıyor', 409, ErrorCodes.CONFLICT);
      }
      throw error;
    }
  }

  /**
   * Kupon kullanilmissa SILINMEZ, pasife alinir: kullanim satirlari kupona
   * bagli ve gecmis adisyonun neden indirimli oldugu izlenebilir kalmali.
   */
  async remove(businessId: string, couponId: string, userId: string, role: string) {
    await assertCouponPermission(businessId, userId, role, STAFF_PERMISSIONS.COUPONS_MANAGE);
    const existing = await prisma.coupon.findFirst({
      where: { id: couponId, businessId },
      select: { id: true, _count: { select: { redemptions: true } } },
    });
    if (!existing) throw new AppError('Kupon bulunamadı', 404, ErrorCodes.NOT_FOUND);

    if (existing._count.redemptions > 0) {
      throw new AppError(
        'Bu kupon kullanılmış, silinemez. Kullanıma kapatmak için pasifleştirebilirsiniz.',
        409,
        ErrorCodes.CONFLICT,
      );
    }
    await prisma.coupon.delete({ where: { id: couponId } });
  }

  private assertRules(data: CouponInput) {
    if (data.discountValue <= 0) {
      throw new AppError('İndirim değeri sıfırdan büyük olmalı', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if ((data.discountType ?? 'PERCENTAGE') === 'PERCENTAGE' && data.discountValue > 100) {
      throw new AppError('Yüzde indirim 100’den büyük olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if (data.startsAt && data.endsAt && data.endsAt < data.startsAt) {
      throw new AppError('Bitiş tarihi başlangıçtan önce olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }
  }
}

export const couponsService = new CouponsService();
