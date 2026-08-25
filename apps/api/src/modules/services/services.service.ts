import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import {
  recordBusinessChange,
  resolveAuditActor,
  serviceSnapshot,
} from '../../lib/business-audit.js';

function decimalToNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

function serializeService<T extends {
  price: { toNumber(): number } | number;
  maxPrice: { toNumber(): number } | number | null;
}>(service: T) {
  return {
    ...service,
    price: decimalToNumber(service.price),
    maxPrice: service.maxPrice == null ? null : decimalToNumber(service.maxPrice),
  };
}

function assertValidPriceRange(price: number, maxPrice?: number | null) {
  if (maxPrice != null && maxPrice < price) {
    throw new AppError('Maksimum fiyat, başlangıç fiyatından düşük olamaz', 400, ErrorCodes.BAD_REQUEST);
  }
}

/**
 * "Fiyat belirtmek istemiyorum" kuralını tek yerde uygular.
 *
 * Gizliyken fiyat 0'a, maxPrice null'a sabitlenir (price zorunlu kolon;
 * müşteri yüzeyleri fiyatı zaten göstermez). Gizli değilken fiyat şarttır.
 */
export function resolveServicePricing(input: {
  isPriceHidden: boolean;
  price?: number | null;
  maxPrice?: number | null;
}): { price: number; maxPrice: number | null; isPriceHidden: boolean } {
  if (input.isPriceHidden) {
    return { price: 0, maxPrice: null, isPriceHidden: true };
  }
  if (input.price == null) {
    throw new AppError(
      'Fiyat girin veya "Fiyat belirtmek istemiyorum" seçeneğini işaretleyin',
      422,
      ErrorCodes.VALIDATION_ERROR,
    );
  }
  const maxPrice = input.maxPrice ?? null;
  assertValidPriceRange(input.price, maxPrice);
  return { price: input.price, maxPrice, isPriceHidden: false };
}

type DbClient = Pick<typeof prisma, 'serviceCategory' | 'section'>;

/**
 * Hizmetin bolumunu belirler.
 *
 * KURAL: HIZMETIN KENDI BOLUMU ASILDIR. Kategori yalnizca hic bolum
 * belirtilmemisken devreye giren bir VARSAYILANDIR.
 *
 * Onceki kural bunun tersiydi (kategori her zaman ezerdi) ve arayuzu
 * cikmaza sokuyordu: kullanici bir hizmeti bir bolume surukleyip
 * biraktiginda hizmet birakildigi yere gitmiyor, kategorisinin bolumune
 * geri kaciyordu. Kategoriyi de tasimak yanindaki butun hizmetleri
 * suruklerdi; her birakista "kategoriyi de tasiyayim mi" diye sormak ise
 * akisi bitiriyordu. Geriye tek tutarli secenek kaldi: bolum hizmetin
 * kendi ozelligi, kategori onun icindeki bir gruplama etiketi.
 *
 * Bu degisiklik yapildiginda uretimde hic bolum tanimli degildi, yani
 * eski kurala gore yerlesmis veri yoktu.
 *
 * Hem kategori hem bolum kimliginin bu isletmeye ait oldugu burada
 * dogrulanir. Onceden categoryId hic dogrulanmiyordu: baska bir isletmenin
 * kategori kimligi bir hizmete yazilabiliyordu.
 */
export async function resolveServiceSection(
  client: DbClient,
  businessId: string,
  categoryId: string | null | undefined,
  requestedSectionId: string | null | undefined,
): Promise<string | null | undefined> {
  // Kategori her durumda dogrulanir — gonderildiyse bu isletmenin olmali.
  let categorySectionId: string | null | undefined;
  if (categoryId) {
    const category = await client.serviceCategory.findFirst({
      where: { id: categoryId, businessId },
      select: { sectionId: true },
    });
    if (!category) {
      throw new AppError('Kategori bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    categorySectionId = category.sectionId;
  }

  // Acikca bir bolum gonderildi: son soz onundur.
  if (requestedSectionId) {
    const section = await client.section.findFirst({
      where: { id: requestedSectionId, businessId },
      select: { id: true },
    });
    if (!section) {
      throw new AppError('Bölüm bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    return section.id;
  }

  // Acikca "bolumsuz" istendi.
  if (requestedSectionId === null) return null;

  // Bolum hic belirtilmedi. Yeni bir kategori seciliyorsa onun bolumu
  // makul bir varsayilandir; hizmetin mevcut bolumu varsa cagiran taraf
  // undefined alip alani hic yazmaz, yani bolum korunur.
  if (categoryId) return categorySectionId ?? undefined;
  if (categoryId === null) return null;
  return undefined;
}

export interface ServiceDeleteBlockers {
  appointments: number;
  appointmentServices: number;
  packageTemplates: number;
  customerPackages: number;
}

/**
 * Kalici silmeyi engelleyen kayitlari kullaniciya anlatilabilir tek bir mesaja
 * cevirir. Engel yoksa null doner.
 */
export function describeServiceDeleteBlockers(blockers: ServiceDeleteBlockers): string | null {
  const reasons: string[] = [];
  if (blockers.appointments + blockers.appointmentServices > 0) reasons.push('randevu geçmişi');
  if (blockers.packageTemplates + blockers.customerPackages > 0) reasons.push('paket tanımı');

  if (reasons.length === 0) return null;

  return (
    `Bu hizmet ${reasons.join(' ve ')} kayıtlarında kullanıldığı için silinemez. ` +
    'Listede görünmemesi için pasifleştirebilirsiniz.'
  );
}

export interface CreateServiceInput {
  name: string;
  description?: string;
  durationMinutes: number;
  /// isPriceHidden=true iken gonderilmeyebilir; aksi halde zorunlu.
  price?: number | null;
  maxPrice?: number | null;
  /// "Fiyat belirtmek istemiyorum": musteri yuzeylerinde fiyat gosterilmez.
  isPriceHidden?: boolean;
  currency?: string;
  categoryId?: string | null;
  /// Kategori verilmisse yok sayilir; bolum kategoriden turer.
  sectionId?: string | null;
}

export interface UpdateServiceInput {
  name?: string;
  description?: string | null;
  durationMinutes?: number;
  price?: number | null;
  maxPrice?: number | null;
  isPriceHidden?: boolean;
  isActive?: boolean;
  categoryId?: string | null;
  /// Kategori verilmisse yok sayilir; bolum kategoriden turer.
  sectionId?: string | null;
}

export class ServicesService {
  async listActive(businessId: string) {
    const services = await prisma.service.findMany({
      where: { businessId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { category: { select: { id: true, name: true, icon: true } } },
    });

    return services.map(serializeService);
  }

  /**
   * Yetki kontrolsuz panel listesi.
   *
   * Yazma uclari isi bitince guncel listeyi dondurur; bunun icin listAll'i
   * cagirsalardi ayni istekte ikinci kez kapsam cozulur, ustelik yalnizca
   * SERVICES_MANAGE yetkisi olan (SERVICES_VIEW olmayan) personel kendi
   * yaptigi degisikligin sonucunu goremezdi.
   */
  private async fetchAll(businessId: string) {
    const services = await prisma.service.findMany({
      where: { businessId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { category: { select: { id: true, name: true, icon: true } } },
    });
    return services.map(serializeService);
  }

  async listAll(businessId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SERVICES_VIEW);
    return this.fetchAll(businessId);
  }

  async create(businessId: string, userId: string, role: string, data: CreateServiceInput) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SERVICES_MANAGE);

    const { price, maxPrice, isPriceHidden } = resolveServicePricing({
      isPriceHidden: data.isPriceHidden ?? false,
      price: data.price,
      maxPrice: data.maxPrice,
    });

    const service = await prisma.$transaction(async (tx) => {
      const sectionId = await resolveServiceSection(
        tx, businessId, data.categoryId, data.sectionId,
      );

      // Yeni hizmet listenin sonuna eklenir; mevcut siralama bozulmaz.
      const last = await tx.service.findFirst({
        where: { businessId },
        orderBy: { sortOrder: 'desc' },
        select: { sortOrder: true },
      });

      const created = await tx.service.create({
        data: {
          businessId,
          name: data.name,
          description: data.description,
          durationMinutes: data.durationMinutes,
          price,
          maxPrice,
          isPriceHidden,
          currency: data.currency ?? 'TRY',
          sortOrder: last ? last.sortOrder + 1 : 0,
          ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
          ...(sectionId !== undefined && { sectionId }),
        },
        include: { category: { select: { id: true, name: true, icon: true } } },
      });

      const orphanStaff = await tx.staff.findMany({
        where: {
          businessId,
          isActive: true,
          staffServices: { none: {} },
        },
        select: { id: true },
      });

      if (orphanStaff.length > 0) {
        await tx.staffService.createMany({
          data: orphanStaff.map((member) => ({
            staffId: member.id,
            serviceId: created.id,
          })),
          skipDuplicates: true,
        });
      }

      return created;
    });

    // Transaction disinda: denetim kaydi hatasi hizmet olusturmayi geri almasin.
    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'service.create',
      entityType: 'service',
      entityId: service.id,
      entityLabel: service.name,
      after: serviceSnapshot(service),
    });

    return serializeService(service);
  }

  async update(
    businessId: string,
    serviceId: string,
    userId: string,
    role: string,
    data: UpdateServiceInput,
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SERVICES_MANAGE);

    const existing = await prisma.service.findFirst({
      where: { id: serviceId, businessId },
    });
    if (!existing) {
      throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    // Gizlilik degisebilir: gizliye gecince fiyatlar sifirlanir; gizliden
    // cikarken gonderilen (yoksa mevcut) fiyat gecerli olur.
    const { price: nextPrice, maxPrice: nextMaxPrice, isPriceHidden: nextPriceHidden } =
      resolveServicePricing({
        isPriceHidden: data.isPriceHidden ?? existing.isPriceHidden,
        price: data.price ?? decimalToNumber(existing.price),
        maxPrice: data.maxPrice !== undefined
          ? data.maxPrice
          : existing.maxPrice == null ? null : decimalToNumber(existing.maxPrice),
      });

    // Kategori degisiyorsa bolum onunla birlikte tasinir; degismiyorsa yalnizca
    // acikca gonderilen sectionId dikkate alinir.
    const sectionId = await resolveServiceSection(
      prisma,
      businessId,
      data.categoryId !== undefined ? data.categoryId : undefined,
      data.sectionId,
    );

    const service = await prisma.service.update({
      where: { id: serviceId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.durationMinutes !== undefined && { durationMinutes: data.durationMinutes }),
        // Normalize edilmis degerler her zaman yazilir: gizliye gecis fiyati
        // sifirlar, spread'lerle yazilsaydi eski fiyat kolonda kalirdi.
        price: nextPrice,
        maxPrice: nextMaxPrice,
        isPriceHidden: nextPriceHidden,
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        ...(sectionId !== undefined && { sectionId }),
      },
      include: { category: { select: { id: true, name: true, icon: true } } },
    });

    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'service.update',
      entityType: 'service',
      entityId: service.id,
      entityLabel: service.name,
      before: serviceSnapshot(existing),
      after: serviceSnapshot(service),
    });

    return serializeService(service);
  }

  /**
   * Hizmetleri verilen id sirasina gore yeniden siralar.
   * Gonderilen liste isletmenin hizmetlerinin tamami olmak zorunda degil;
   * yalnizca gonderilen kayitlar 0..n-1 araligina yerlestirilir, listede
   * olmayanlar bu araligin arkasina kaydirilir.
   */
  async reorder(businessId: string, userId: string, role: string, orderedIds: string[]) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SERVICES_MANAGE);

    const unique = [...new Set(orderedIds)];
    if (unique.length !== orderedIds.length) {
      throw new AppError('Sıralama listesinde tekrar eden hizmet var', 400, ErrorCodes.BAD_REQUEST);
    }

    const owned = await prisma.service.findMany({
      where: { id: { in: unique }, businessId },
      select: { id: true, name: true, sortOrder: true },
    });
    if (owned.length !== unique.length) {
      throw new AppError('Sıralanacak hizmetlerden bazıları bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    // Denetim icin eski sira: ad listesi olarak (id'ler admin'e bir sey soylemez).
    const byId = new Map(owned.map((s) => [s.id, s]));
    const previousOrder = [...owned]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => s.name);
    const nextOrder = unique.map((id) => byId.get(id)?.name ?? id);

    await prisma.$transaction([
      ...unique.map((id, index) =>
        prisma.service.update({ where: { id }, data: { sortOrder: index } }),
      ),
      // Listede yer almayan hizmetler siralamanin sonuna itilir.
      prisma.service.updateMany({
        where: { businessId, id: { notIn: unique } },
        data: { sortOrder: unique.length },
      }),
    ]);

    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'service.reorder',
      entityType: 'service_order',
      entityId: businessId,
      before: { order: previousOrder },
      after: { order: nextOrder },
    });

    return this.fetchAll(businessId);
  }

  async softDelete(businessId: string, serviceId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SERVICES_MANAGE);

    const existing = await prisma.service.findFirst({
      where: { id: serviceId, businessId },
    });
    if (!existing) {
      throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const futureAppointments = await prisma.appointment.findMany({
      where: {
        serviceId,
        startTime: { gt: new Date() },
        status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED] },
      },
      select: {
        id: true,
        startTime: true,
        endTime: true,
        status: true,
        staff: { select: { firstName: true, lastName: true } },
      },
      orderBy: { startTime: 'asc' },
    });

    if (futureAppointments.length > 0) {
      throw new AppError(
        'Bu hizmete bağlı gelecek randevular var. Önce randevuları iptal edin veya taşıyın.',
        400,
        ErrorCodes.BAD_REQUEST,
        { appointments: futureAppointments },
      );
    }

    const service = await prisma.service.update({
      where: { id: serviceId },
      data: { isActive: false },
    });

    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'service.deactivate',
      entityType: 'service',
      entityId: service.id,
      entityLabel: service.name,
      before: serviceSnapshot(existing),
      after: serviceSnapshot(service),
    });

    return serializeService(service);
  }

  /**
   * Hizmeti kalici olarak siler.
   *
   * Randevu, randevu kalemi ve paket kayitlari sema tarafinda Restrict ile
   * korunuyor; bunlardan biri varsa silme reddedilir ve isletme pasiflestirmeye
   * yonlendirilir. Aksi halde gecmis randevularin hangi hizmete ait oldugu
   * kaybolurdu.
   *
   * Personel eslesmeleri ve kampanya baglantilari Cascade, portfolyo
   * gorselleri SetNull oldugu icin bunlar silmeyi engellemez.
   */
  async hardDelete(businessId: string, serviceId: string, userId: string, role: string) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SERVICES_MANAGE);

    // Tam satir: silinince geriye yalnizca denetim kaydindaki snapshot kalir.
    const existing = await prisma.service.findFirst({
      where: { id: serviceId, businessId },
    });
    if (!existing) {
      throw new AppError('Hizmet bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const [appointments, appointmentServices, packageTemplates, customerPackages] =
      await Promise.all([
        prisma.appointment.count({ where: { serviceId } }),
        prisma.appointmentService.count({ where: { serviceId } }),
        prisma.packageTemplateItem.count({ where: { serviceId } }),
        prisma.customerPackageItem.count({ where: { serviceId } }),
      ]);

    const blockers: ServiceDeleteBlockers = {
      appointments,
      appointmentServices,
      packageTemplates,
      customerPackages,
    };

    const blockerMessage = describeServiceDeleteBlockers(blockers);
    if (blockerMessage) {
      throw new AppError(blockerMessage, 409, ErrorCodes.CONFLICT, { blockers });
    }

    await prisma.service.delete({ where: { id: existing.id } });

    await recordBusinessChange({
      businessId,
      actor: resolveAuditActor(userId, role, scope),
      action: 'service.delete',
      entityType: 'service',
      entityId: existing.id,
      entityLabel: existing.name,
      before: serviceSnapshot(existing),
    });

    return { id: existing.id, name: existing.name };
  }

  /**
   * Hizmetleri toplu olarak bir bolume tasir.
   *
   * Surukle-birakin ve coklu secimin ortak ucu. Tek hizmet de tek elemanli
   * bir dizidir — arayuzun iki ayri yol tutmasina gerek kalmasin.
   *
   * Hizmetin KATEGORISINE DOKUNULMAZ. Bolum artik hizmetin kendi ozelligi
   * (bkz. resolveServiceSection); kategori bolumun icindeki bir gruplama
   * etiketidir, o yuzden "Sac Kesimi"ni Erkek Bolumu'ne tasimak kategoriyi
   * ve yanindaki hizmetleri yerinden oynatmaz.
   */
  async moveToSection(
    businessId: string,
    userId: string,
    role: string,
    serviceIds: string[],
    sectionId: string | null,
  ) {
    await assertBusinessMember(businessId, userId, role);
    const scope = await resolveViewerScope(businessId, userId, role);
    assertPermission(scope, STAFF_PERMISSIONS.SERVICES_MANAGE);

    const unique = [...new Set(serviceIds)];

    if (sectionId) {
      const section = await prisma.section.findFirst({
        where: { id: sectionId, businessId },
        select: { id: true },
      });
      if (!section) {
        throw new AppError('Bölüm bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
      }
    }

    // Baska bir isletmenin hizmeti listeye karistirilarak tasinamasin.
    const owned = await prisma.service.count({ where: { id: { in: unique }, businessId } });
    if (owned !== unique.length) {
      throw new AppError('Taşınacak hizmetlerden bazıları bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    // Denetim icin eski bolumler: toplu tasima da "kim, neyi, nereden nereye"
    // sorusuna cevap vermeli; tek tek update ile ayni izi birakir.
    const movedBefore = await prisma.service.findMany({
      where: { id: { in: unique }, businessId },
      select: { id: true, name: true, sectionId: true },
    });

    await prisma.service.updateMany({
      where: { id: { in: unique }, businessId },
      data: { sectionId },
    });

    for (const svc of movedBefore) {
      if (svc.sectionId === sectionId) continue;
      await recordBusinessChange({
        businessId,
        actor: resolveAuditActor(userId, role, scope),
        action: 'service.move_section',
        entityType: 'service',
        entityId: svc.id,
        entityLabel: svc.name,
        before: { sectionId: svc.sectionId },
        after: { sectionId },
      });
    }

    return this.fetchAll(businessId);
  }
}

export const servicesService = new ServicesService();
