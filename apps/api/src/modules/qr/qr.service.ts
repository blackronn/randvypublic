import { prisma } from '@appointly/database';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { recordBusinessChange } from '../../lib/business-audit.js';

/**
 * Baskı-öncesi QR kod sistemi.
 *
 * Akış: 50 QR üret → bastır → sahada işletmeye ata. QR her zaman
 * randvy.com/q/{code} adresine basılır; atama sadece DB'de değişir.
 * Hedef URL değil businessId tutulur — işletmenin slug'ı değişse bile QR kırılmaz.
 */
export class QrService {
  /** Okutma: sayacı artır + log yaz; hedef path döner (atanmamış/bilinmeyen kod → null). */
  async scan(code: string, userAgent?: string) {
    try {
      const qr = await prisma.qrCode.update({
        where: { code },
        data: {
          scanCount: { increment: 1 },
          lastScanAt: new Date(),
          scans: { create: { userAgent: userAgent?.slice(0, 500) } },
        },
        include: {
          business: { select: { slug: true, isActive: true, isApproved: true } },
        },
      });
      const b = qr.business;
      if (!b || !b.isActive || !b.isApproved) return { target: null };
      return { target: `/salon/${b.slug}` };
    } catch (err) {
      // P2025 = kod DB'de yok → yakında sayfası (hata değil, basılmamış/silinmiş QR olabilir)
      if ((err as { code?: string })?.code === 'P2025') return { target: null };
      throw err;
    }
  }

  /**
   * Puanlama QR'ı okutma (afişteki 2. QR — /q/{code}/puanla).
   * Sayaç + log aynı şekilde işler; hedef işletmenin Google yorum linkidir.
   * Link girilmemişse salon sayfasına, işletme yoksa "yakında"ya düşer.
   */
  async scanReview(code: string, userAgent?: string) {
    try {
      const qr = await prisma.qrCode.update({
        where: { code },
        data: {
          scanCount: { increment: 1 },
          lastScanAt: new Date(),
          scans: { create: { userAgent: userAgent?.slice(0, 500) } },
        },
        include: {
          business: {
            select: { slug: true, isActive: true, isApproved: true, googleReviewUrl: true },
          },
        },
      });
      const b = qr.business;
      if (!b || !b.isActive || !b.isApproved) return { target: null };
      return { target: b.googleReviewUrl ?? `/salon/${b.slug}` };
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2025') return { target: null };
      throw err;
    }
  }

  async listAll() {
    return prisma.qrCode.findMany({
      orderBy: { code: 'asc' },
      include: {
        business: { select: { id: true, name: true, slug: true, googleReviewUrl: true } },
      },
    });
  }

  /** Sıradaki N kodu üret — mevcut en büyük numaradan devam eder (001, 002, ...). */
  async createBatch(count: number) {
    const existing = await prisma.qrCode.findMany({ select: { code: true } });
    let max = 0;
    for (const e of existing) {
      const n = parseInt(e.code, 10);
      if (!Number.isNaN(n) && n > max) max = n;
    }
    const codes = Array.from({ length: count }, (_, i) => String(max + i + 1).padStart(3, '0'));
    await prisma.qrCode.createMany({ data: codes.map((code) => ({ code })) });
    return codes;
  }

  /** QR'ı işletmeye bağla (businessId=null → boşa çıkar, tekrar "yakında"ya döner). */
  async assign(code: string, businessId: string | null) {
    const existing = await prisma.qrCode.findUnique({ where: { code } });
    if (!existing) throw new AppError('QR kod bulunamadı', 404, ErrorCodes.NOT_FOUND);

    if (businessId) {
      const biz = await prisma.business.findUnique({ where: { id: businessId }, select: { id: true } });
      if (!biz) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    return prisma.qrCode.update({
      where: { code },
      data: { businessId, assignedAt: businessId ? new Date() : null },
      include: {
        business: { select: { id: true, name: true, slug: true, googleReviewUrl: true } },
      },
    });
  }

  /** QR kodu kalıcı sil (okutma logları cascade ile gider). Basılı QR'ı silme — okutulunca "yakında"ya düşer. */
  async remove(code: string) {
    const existing = await prisma.qrCode.findUnique({ where: { code }, select: { id: true } });
    if (!existing) throw new AppError('QR kod bulunamadı', 404, ErrorCodes.NOT_FOUND);
    await prisma.qrCode.delete({ where: { code } });
  }

  /**
   * QR'a atanmış işletmenin Google yorum linkini güncelle (null → linki kaldır).
   * Link işletmede tutulur; baskılı /q/{code}/puanla adresi her zaman güncel linke yönlenir.
   */
  async setReviewUrl(code: string, googleReviewUrl: string | null, adminId?: string) {
    const qr = await prisma.qrCode.findUnique({
      where: { code },
      select: { businessId: true, business: { select: { name: true, googleReviewUrl: true } } },
    });
    if (!qr) throw new AppError('QR kod bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (!qr.businessId)
      throw new AppError('Önce QR koda bir işletme atayın', 400, ErrorCodes.VALIDATION_ERROR);

    await prisma.business.update({
      where: { id: qr.businessId },
      data: { googleReviewUrl },
    });

    // googleReviewUrl isletme profil alani: admin degistirince isletme
    // gecmisinde de gorunsun (diger profil alanlariyla ayni iz).
    await recordBusinessChange({
      businessId: qr.businessId,
      actor: { userId: adminId ?? null, role: 'ADMIN' },
      action: 'business.update',
      entityType: 'business',
      entityId: qr.businessId,
      entityLabel: qr.business?.name ?? null,
      before: { googleReviewUrl: qr.business?.googleReviewUrl ?? null },
      after: { googleReviewUrl },
    });

    return prisma.qrCode.findUnique({
      where: { code },
      include: {
        business: { select: { id: true, name: true, slug: true, googleReviewUrl: true } },
      },
    });
  }
}

export const qrService = new QrService();
