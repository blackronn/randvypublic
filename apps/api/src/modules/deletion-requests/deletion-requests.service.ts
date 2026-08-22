import { prisma } from '@appointly/database';
import {
  AdminAuditTargetType,
  BusinessAuditActorRole,
  BusinessDeletionRequestStatus,
  NotificationType,
} from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { anonymizeBusinessRecords, anonymizeUserAccount } from '../../lib/account-deletion.js';
import { dispatchInAppNotification } from '../../utils/notify.helpers.js';
import { recordBusinessChange, type RecordBusinessChangeInput } from '../../lib/business-audit.js';

/**
 * ISLETME SILME TALEBI
 *
 * NEDEN: Isletme sahibi "isletmemi sil" dediginde veri aninda anonimlesmiyor.
 * Talep admin panelde kuyruga dusuyor; admin onaylayinca mevcut anonimlestirme
 * akisi (anonymizeBusinessRecords + sahibin kullanici hesabi) calisiyor,
 * reddedince sahip bilgilendiriliyor. Bu arada isletme uygulamayi kullanmaya
 * devam eder.
 *
 * Onayda SAHIP HESABI DA anonimlesir: mobildeki talep metni "isletme hesabiniz
 * ve verileriniz silinir" der ve magaza hesap-silme kurali kullanicinin
 * hesabindan kurtulabilmesini ister. Yalnizca isletme anonimlesirse business
 * satiri (ownerId ile) ayakta kalir, deleteOwnAccount sonsuza kadar 422 doner
 * ve sahip hesabini hicbir yoldan silemezdi.
 *
 * Bagimliliklar (db / bildirim / anonimlestirme) disaridan verilebilir; boylece
 * testler gercek DB olmadan akisi dogrular.
 */

// Bildirim verisinde kullanilan action degerleri. NotificationType enum'una yeni
// deger EKLENMEZ (PostgreSQL enum'dan deger silinemez, eski istemciler bilmez);
// SYSTEM tipi + data.action kalibi kullanilir.
export const DELETION_NOTIFICATION_ACTIONS = {
  RECEIVED: 'DELETION_REQUEST_RECEIVED',
  APPROVED: 'DELETION_REQUEST_APPROVED',
  REJECTED: 'DELETION_REQUEST_REJECTED',
} as const;

export interface DeletionRequestDeps {
  db: {
    business: {
      findUnique: (args: unknown) => Promise<unknown>;
    };
    businessDeletionRequest: {
      findFirst: (args: unknown) => Promise<unknown>;
      findUnique: (args: unknown) => Promise<unknown>;
      findMany: (args: unknown) => Promise<unknown>;
      count: (args: unknown) => Promise<number>;
      create: (args: unknown) => Promise<unknown>;
      update: (args: unknown) => Promise<unknown>;
      // Atomik "sahiplenme" icin: where'de status=PENDING ile tek satir guncellenir.
      updateMany: (args: unknown) => Promise<{ count: number }>;
    };
    adminAuditLog: { create: (args: unknown) => Promise<unknown> };
  };
  notify: typeof dispatchInAppNotification;
  // Isletmenin kendi denetim gecmisi (BusinessAuditLog); hata firlatmaz.
  recordAudit: (input: RecordBusinessChangeInput) => Promise<boolean>;
  anonymizeBusiness: (businessId: string) => Promise<void>;
  // Sahibin kullanici hesabi (isletme zaten anonimlestigi icin businessId verilmez).
  anonymizeOwner: (userId: string) => Promise<void>;
}

export interface DeletionRequestRecord {
  id: string;
  businessId: string;
  requestedByUserId: string | null;
  reason: string | null;
  status: BusinessDeletionRequestStatus;
  adminNote: string | null;
  resolvedByAdminId: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

type BusinessSummary = { id: string; name: string; ownerId: string; isActive: boolean };

/** anonymizeBusinessRecords'un yazdigi sabit ad; "zaten silinmis" tespiti icin. */
export const DELETED_BUSINESS_NAME = 'Silinmiş İşletme';

/** Isletme daha once bir onayla anonimlestirilmis mi? (admin pasife alma sayilmaz) */
export function isBusinessAlreadyDeleted(business: { name: string; isActive: boolean }): boolean {
  return !business.isActive && business.name === DELETED_BUSINESS_NAME;
}

const defaultDeps: DeletionRequestDeps = {
  db: prisma as unknown as DeletionRequestDeps['db'],
  notify: dispatchInAppNotification,
  recordAudit: recordBusinessChange,
  anonymizeBusiness: (businessId) => anonymizeBusinessRecords(prisma, businessId),
  anonymizeOwner: (userId) => anonymizeUserAccount(prisma, userId),
};

export class DeletionRequestsService {
  constructor(private readonly deps: DeletionRequestDeps = defaultDeps) {}

  private async getBusinessSummary(businessId: string): Promise<BusinessSummary> {
    const business = (await this.deps.db.business.findUnique({
      where: { id: businessId },
      select: { id: true, name: true, ownerId: true, isActive: true },
    })) as BusinessSummary | null;
    if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    return business;
  }

  /**
   * Yalnizca SAHIP talep acabilir. Personel isletme uyesi olsa da isletmeyi
   * silmeye yetkisi yok; rol kontrolu tek basina yetmez (IDOR), ownerId ile
   * eslestirilir. Admin de bu ucu kullanmaz; admin dogrudan siler.
   */
  private assertOwner(business: BusinessSummary, userId: string) {
    if (business.ownerId !== userId) {
      throw new AppError('Silme talebini yalnızca işletme sahibi açabilir', 403, ErrorCodes.FORBIDDEN);
    }
  }

  private findPending(businessId: string) {
    return this.deps.db.businessDeletionRequest.findFirst({
      where: { businessId, status: BusinessDeletionRequestStatus.PENDING },
    }) as Promise<DeletionRequestRecord | null>;
  }

  /** Bekleyen talep varsa onu, yoksa en son talebi dondurur (istemci durum gosterir). */
  async getForBusiness(businessId: string, userId: string): Promise<DeletionRequestRecord | null> {
    const business = await this.getBusinessSummary(businessId);
    this.assertOwner(business, userId);
    const pending = await this.findPending(businessId);
    if (pending) return pending;
    return this.deps.db.businessDeletionRequest.findFirst({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    }) as Promise<DeletionRequestRecord | null>;
  }

  async create(businessId: string, userId: string, reason?: string | null): Promise<DeletionRequestRecord> {
    const business = await this.getBusinessSummary(businessId);
    this.assertOwner(business, userId);

    // Zaten onaylanip anonimlesmis isletme icin yeni talep acilamaz: admin
    // ikinci kez "Onayla ve Sil" yapamasin (anonimlestirme tekrar kosar, slug
    // yeniden degisir, cift bildirim/audit duser).
    if (isBusinessAlreadyDeleted(business)) {
      throw new AppError('Bu işletme zaten silinmiş', 409, ErrorCodes.CONFLICT);
    }

    // Tek aktif talep kurali: ikinci talep kuyrugu sisirmesin diye 409.
    const pending = await this.findPending(businessId);
    if (pending) {
      throw new AppError('Zaten inceleme bekleyen bir silme talebiniz var', 409, ErrorCodes.CONFLICT);
    }

    const trimmed = reason?.trim();
    let request: DeletionRequestRecord;
    try {
      request = (await this.deps.db.businessDeletionRequest.create({
        data: {
          businessId,
          requestedByUserId: userId,
          reason: trimmed ? trimmed : null,
        },
      })) as DeletionRequestRecord;
    } catch (error) {
      // findPending + create atomik degil; es zamanli iki POST'ta ikinci
      // satiri DB'deki kismi benzersiz indeks
      // (business_deletion_requests_one_pending_idx) reddeder -> P2002.
      if ((error as { code?: string })?.code === 'P2002') {
        throw new AppError('Zaten inceleme bekleyen bir silme talebiniz var', 409, ErrorCodes.CONFLICT);
      }
      throw error;
    }

    await this.deps.recordAudit({
      businessId,
      actor: { userId, role: BusinessAuditActorRole.OWNER },
      action: 'deletion.requested',
      entityType: 'deletion_request',
      entityId: request.id,
      entityLabel: business.name,
      after: { reason: request.reason },
    });

    // "Isleme alindi" bildirimi: sahip talebin dustugunu hemen gorsun.
    this.deps.notify({
      userId,
      type: NotificationType.SYSTEM,
      title: 'Silme talebiniz alındı',
      body: 'İşletme silme talebiniz alındı, inceleme sonucunu bildireceğiz. Bu sırada uygulamayı kullanmaya devam edebilirsiniz.',
      data: { action: DELETION_NOTIFICATION_ACTIONS.RECEIVED, requestId: request.id, businessId },
    });

    return request;
  }

  /** Sahip bekleyen talebinden vazgecer. */
  async cancel(businessId: string, userId: string): Promise<DeletionRequestRecord> {
    const business = await this.getBusinessSummary(businessId);
    this.assertOwner(business, userId);

    const pending = await this.findPending(businessId);
    if (!pending) {
      throw new AppError('İptal edilecek bekleyen talep yok', 404, ErrorCodes.NOT_FOUND);
    }

    const updated = (await this.deps.db.businessDeletionRequest.update({
      where: { id: pending.id },
      data: { status: BusinessDeletionRequestStatus.CANCELLED, resolvedAt: new Date() },
    })) as DeletionRequestRecord;

    await this.deps.recordAudit({
      businessId,
      actor: { userId, role: BusinessAuditActorRole.OWNER },
      action: 'deletion.cancelled',
      entityType: 'deletion_request',
      entityId: pending.id,
      entityLabel: business.name,
    });

    return updated;
  }

  // ─── Admin ───────────────────────────────────────────────────────────────

  async listForAdmin(query: { status?: BusinessDeletionRequestStatus; page?: number; limit?: number }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = query.status ? { status: query.status } : {};
    const [total, items] = await Promise.all([
      this.deps.db.businessDeletionRequest.count({ where }),
      this.deps.db.businessDeletionRequest.findMany({
        where,
        // Bekleyenler en eski once (kuyruk); digerleri en yeni once.
        orderBy: query.status === BusinessDeletionRequestStatus.PENDING
          ? { createdAt: 'asc' }
          : { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          business: { select: { id: true, name: true, slug: true, isActive: true } },
          requestedBy: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          resolvedByAdmin: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
    ]);
    return { items, total, page, limit };
  }

  pendingCount(): Promise<number> {
    return this.deps.db.businessDeletionRequest.count({
      where: { status: BusinessDeletionRequestStatus.PENDING },
    });
  }

  /**
   * Onay/red. Sira onemli:
   *  1. Talep ATOMIK olarak sahiplenilir (updateMany where status=PENDING).
   *     Cift tiklama ya da iki admin ayni anda onay/red gonderirse yalnizca
   *     biri kazanir; digeri 409 alir. Aksi halde anonimlestirme iki kez
   *     kosuyor ya da "isletme silindi ama talep REJECTED" tutarsizligi
   *     olusabiliyordu.
   *  2. Onayda bildirim anonimlestirmeden ONCE gonderilir: sahip hesabi da
   *     anonimlesecegi icin sonra gonderilen bildirimin gidecek hesabi kalmaz.
   *  3. Anonimlestirme (isletme + sahip hesabi). Hata verirse talep PENDING'e
   *     geri alinir ve hata yukselir; admin yeniden deneyebilir.
   *  4. Denetim kayitlari (admin + isletme gecmisi).
   */
  async resolve(
    requestId: string,
    adminId: string,
    action: 'approve' | 'reject',
    note?: string | null,
  ): Promise<DeletionRequestRecord> {
    const request = (await this.deps.db.businessDeletionRequest.findUnique({
      where: { id: requestId },
    })) as DeletionRequestRecord | null;
    if (!request) throw new AppError('Talep bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (request.status !== BusinessDeletionRequestStatus.PENDING) {
      throw new AppError('Bu talep zaten sonuçlandırılmış', 409, ErrorCodes.CONFLICT);
    }

    const business = await this.getBusinessSummary(request.businessId);
    const adminNote = note?.trim() ? note.trim() : null;

    const status = action === 'approve'
      ? BusinessDeletionRequestStatus.APPROVED
      : BusinessDeletionRequestStatus.REJECTED;
    const resolution = { status, adminNote, resolvedByAdminId: adminId, resolvedAt: new Date() };

    // Sahiplenme: yalnizca HALA PENDING olan satir guncellenir. count 0 ise
    // baska bir istek bizden once sonuclandirdi; yukaridaki okuma bayatladi.
    const claimed = await this.deps.db.businessDeletionRequest.updateMany({
      where: { id: request.id, status: BusinessDeletionRequestStatus.PENDING },
      data: resolution,
    });
    if (claimed.count !== 1) {
      throw new AppError('Bu talep zaten sonuçlandırılmış', 409, ErrorCodes.CONFLICT);
    }
    const updated: DeletionRequestRecord = { ...request, ...resolution };

    if (action === 'approve') {
      // Bildirim ONCE: hesap anonimlesince gidecek kullanici kalmaz. Isletme
      // adi anonimlesmeden once okundu, mesajda gercek ad yer alir.
      this.deps.notify({
        userId: business.ownerId,
        type: NotificationType.SYSTEM,
        title: 'İşletme silme talebiniz onaylandı',
        body: `"${business.name}" işletmeniz, hesabınız ve verileriniz kalıcı olarak silindi.${adminNote ? ` Not: ${adminNote}` : ''}`,
        data: { action: DELETION_NOTIFICATION_ACTIONS.APPROVED, requestId: request.id, businessId: business.id },
      });

      try {
        // Eski veride isletme zaten anonimse tekrar anonimlestirme yapilmaz
        // (slug yeniden degismesin); sahip hesabi yine de kapatilir.
        if (!isBusinessAlreadyDeleted(business)) {
          await this.deps.anonymizeBusiness(business.id);
        }
        await this.deps.anonymizeOwner(business.ownerId);
      } catch (error) {
        // Yarida kalan anonimlestirme: talep tekrar kuyruga dussun ki admin
        // hatayi gorup yeniden deneyebilsin; APPROVED gorunup eksik kalmasin.
        await this.deps.db.businessDeletionRequest.update({
          where: { id: request.id },
          data: { status: BusinessDeletionRequestStatus.PENDING, adminNote: null, resolvedByAdminId: null, resolvedAt: null },
        });
        throw error;
      }
    }

    await this.deps.db.adminAuditLog.create({
      data: {
        actorAdminId: adminId,
        targetType: AdminAuditTargetType.BUSINESS,
        targetId: business.id,
        action: action === 'approve' ? 'business.deletion.approved' : 'business.deletion.rejected',
        targetLabel: business.name,
        businessId: business.id,
        metadata: { requestId: request.id, adminNote },
      },
    });

    await this.deps.recordAudit({
      businessId: business.id,
      actor: { userId: adminId, role: BusinessAuditActorRole.ADMIN },
      action: action === 'approve' ? 'deletion.approved' : 'deletion.rejected',
      entityType: 'deletion_request',
      entityId: request.id,
      entityLabel: business.name,
      after: { adminNote },
    });

    if (action === 'reject') {
      this.deps.notify({
        userId: business.ownerId,
        type: NotificationType.SYSTEM,
        title: 'İşletme silme talebiniz reddedildi',
        body: adminNote
          ? `Silme talebiniz reddedildi: ${adminNote}`
          : 'Silme talebiniz reddedildi. Sorularınız için destek ekibimize yazabilirsiniz.',
        data: { action: DELETION_NOTIFICATION_ACTIONS.REJECTED, requestId: request.id, businessId: business.id },
      });
    }

    return updated;
  }
}

export const deletionRequestsService = new DeletionRequestsService();
