import { prisma } from '@appointly/database';
import type { BusinessAuditActorRole, Prisma } from '@prisma/client';
import type { ViewerScope } from './staff-permissions.js';

/**
 * ISLETME DENETIM KAYDI (BusinessAuditLog)
 *
 * "Calisma saatini kim degistirdi?", "bu hizmetin fiyati ne zaman 300'den
 * 450'ye cikti?" sorularinin tek cevabi. AdminAuditLog yalnizca admin
 * eylemlerini tutar; burasi isletmenin KENDI gecmisidir (sahip/personel/admin
 * ayrimiyla).
 *
 * Tasarim kararlari:
 *  - Kayit yazmak ana islemi ASLA bozmaz: DB hatasi yutulur ve loglanir.
 *    Saat guncellemesi denetim tablosu yuzunden 500 donmemeli.
 *  - before/after'a tum satir degil, yalnizca ANLAMLI ve DEGISEN alanlar
 *    yazilir (diff); admin bir bakista "ne degisti"yi gorsun. Saatler gibi
 *    kucuk tam tablolarda diff kapatilip 7 satir oldugu gibi tutulur.
 *  - Silme talebi gibi baska isler de ayni yardimciyi kullanir; imza sabit.
 */

export type BusinessAuditActor = {
  userId: string | null;
  /** OWNER | STAFF | ADMIN | SYSTEM — req.user.role DEGIL; resolveAuditActor ile turet. */
  role: BusinessAuditActorRole;
};

export interface RecordBusinessChangeInput {
  businessId: string;
  actor: BusinessAuditActor;
  /** Noktali serbest kalip: 'hours.update', 'service.create', 'deletion.requested'. */
  action: string;
  /** 'business' | 'address' | 'hours' | 'staff_hours' | 'service' | ... */
  entityType: string;
  entityId?: string | null;
  /** Hizmet/personel adi; nesne silinse de gecmiste okunabilsin. */
  entityLabel?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  /**
   * true (varsayilan): before/after'dan esit alanlar dusurulur, hic fark
   * yoksa kayit YAZILMAZ. false: verilen nesneler oldugu gibi yazilir
   * (saat tablosu gibi kucuk tam nesneler icin).
   */
  diff?: boolean;
}

/**
 * req.user.role + resolveViewerScope sonucundan denetim aktor rolunu turetir.
 * Sahip ayni zamanda personel kaydina da sahip olabilir; OWNER oncelikli.
 */
export function resolveAuditActor(
  userId: string,
  reqRole: string,
  scope: Pick<ViewerScope, 'isOwner' | 'staffId'> | null | undefined,
): BusinessAuditActor {
  if (reqRole === 'ADMIN') return { userId, role: 'ADMIN' };
  if (scope?.isOwner) return { userId, role: 'OWNER' };
  if (scope?.staffId) return { userId, role: 'STAFF' };
  // Rol bilinemiyorsa (beklenmedik yol) SYSTEM: kayit yine dussun, rol yalan olmasin.
  return { userId, role: 'SYSTEM' };
}

/**
 * Prisma Decimal ve Date gibi JSON'a dogrudan gitmeyen degerleri duz tiplere
 * cevirir; karsilastirma ve JSONB yazimi ayni temsille yapilir.
 */
export function normalizeAuditValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const maybeDecimal = value as { toNumber?: () => number };
    if (typeof maybeDecimal.toNumber === 'function') return maybeDecimal.toNumber();
    if (Array.isArray(value)) return value.map(normalizeAuditValue);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normalizeAuditValue(v);
    }
    return out;
  }
  return value;
}

/**
 * before/after'i yalnizca DEGISEN alanlara indirger. Alan yalnizca bir
 * tarafta varsa (olusturma/silme) o da degisiklik sayilir. Hic fark yoksa
 * null doner.
 */
export function diffAuditSnapshots(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
): { before: Record<string, unknown> | null; after: Record<string, unknown> | null } | null {
  if (!before && !after) return null;
  if (!before || !after) {
    return {
      before: before ? (normalizeAuditValue(before) as Record<string, unknown>) : null,
      after: after ? (normalizeAuditValue(after) as Record<string, unknown>) : null,
    };
  }
  const b = normalizeAuditValue(before) as Record<string, unknown>;
  const a = normalizeAuditValue(after) as Record<string, unknown>;
  const outBefore: Record<string, unknown> = {};
  const outAfter: Record<string, unknown> = {};
  let changed = false;
  for (const key of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (JSON.stringify(b[key] ?? null) === JSON.stringify(a[key] ?? null)) continue;
    outBefore[key] = b[key] ?? null;
    outAfter[key] = a[key] ?? null;
    changed = true;
  }
  return changed ? { before: outBefore, after: outAfter } : null;
}

/**
 * Denetim kaydini yazar. Hata firlatmaz; basarisizlik console.error ile
 * loglanir. Donus: yazildi mi (test/izleme icin).
 */
export async function recordBusinessChange(input: RecordBusinessChangeInput): Promise<boolean> {
  try {
    let before: Record<string, unknown> | null = null;
    let after: Record<string, unknown> | null = null;

    if (input.diff === false) {
      before = input.before ? (normalizeAuditValue(input.before) as Record<string, unknown>) : null;
      after = input.after ? (normalizeAuditValue(input.after) as Record<string, unknown>) : null;
      // Tam nesne tutulsa da hic fark yoksa kayit yazilmaz: "Kaydet"e her
      // basista bos bir "saatler guncellendi" satiri gecmise dusmesin.
      if (before && after && JSON.stringify(before) === JSON.stringify(after)) return false;
    } else {
      const diffed = diffAuditSnapshots(input.before, input.after);
      // Ikisi de verilmis ama hic fark yoksa gurultu yazma.
      if (!diffed && (input.before || input.after)) return false;
      before = diffed?.before ?? null;
      after = diffed?.after ?? null;
    }

    await prisma.businessAuditLog.create({
      data: {
        businessId: input.businessId,
        actorUserId: input.actor.userId,
        actorRole: input.actor.role,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        entityLabel: input.entityLabel ?? null,
        before: before === null ? undefined : (before as Prisma.InputJsonValue),
        after: after === null ? undefined : (after as Prisma.InputJsonValue),
      },
    });
    return true;
  } catch (err) {
    // Denetim kaydi ana islemin parcasi degil; hata yukari cikarsa saat
    // guncellemesi bosuna 500 doner.
    console.error('[business-audit] denetim kaydi yazilamadi:', input.action, err);
    return false;
  }
}

/* ---- Anlamli alan secicileri (her kanca ayni sekli yazsin) ---- */

export function hoursSnapshot(
  rows: Array<{ dayOfWeek: number; openTime: string; closeTime: string; isClosed: boolean }>,
): Record<string, unknown> {
  // 7 gunluk kucuk tablo; diff yerine tamami tutulur, panelde yan yana gosterilir.
  const days = [...rows]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
    .map((r) => ({ day: r.dayOfWeek, open: r.openTime, close: r.closeTime, closed: r.isClosed }));
  return { days };
}

export function serviceSnapshot(service: {
  name: string;
  price: { toNumber(): number } | number;
  maxPrice?: { toNumber(): number } | number | null;
  durationMinutes: number;
  isActive: boolean;
  categoryId?: string | null;
  sectionId?: string | null;
  description?: string | null;
}): Record<string, unknown> {
  return {
    name: service.name,
    price: service.price,
    maxPrice: service.maxPrice ?? null,
    durationMinutes: service.durationMinutes,
    isActive: service.isActive,
    categoryId: service.categoryId ?? null,
    sectionId: service.sectionId ?? null,
    description: service.description ?? null,
  };
}

export function addressSnapshot(address: {
  street: string;
  city: string;
  district?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
} | null | undefined): Record<string, unknown> | null {
  if (!address) return null;
  return {
    street: address.street,
    city: address.city,
    district: address.district ?? null,
    postalCode: address.postalCode ?? null,
    latitude: address.latitude ?? null,
    longitude: address.longitude ?? null,
  };
}

export const BUSINESS_PROFILE_AUDIT_FIELDS = [
  'name',
  'description',
  'phone',
  'email',
  'website',
  'avatarUrl',
  'coverUrl',
  'whatsappConfirmationEnabled',
  'whatsappReminderEnabled',
  'checkoutReminderEnabled',
  'categoryId',
  'googleReviewUrl',
  'isActive',
  'isApproved',
  'isVerified',
] as const;

/** Profil satirindan yalnizca denetlenen alanlari (ve istenirse alt kumesini) alir. */
export function businessProfileSnapshot(
  business: Record<string, unknown>,
  onlyKeys?: readonly string[],
): Record<string, unknown> {
  const keys = onlyKeys ?? BUSINESS_PROFILE_AUDIT_FIELDS;
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (k in business) out[k] = business[k] ?? null;
  }
  return out;
}
