import { prisma } from '@appointly/database';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

/**
 * BOLUM (Section) — hizmet ve kategorilerin ustunde opsiyonel bir organizasyon
 * kati: "Kadin Bolumu", "Erkek Bolumu". Hiyerarsi uc kat:
 *
 *   Bolum -> Kategori -> Hizmet
 *
 * Hizmet kategorisiz olarak dogrudan bolumun altinda da durabilir.
 *
 * Bolum bir MUHASEBE siniri DEGIL, bir ORGANIZASYON siniri: kasa, abonelik,
 * musteri defteri ve rapor tektir. "Bolume ozel kasa/calisma saati/abonelik"
 * talepleri bu kurali bozar ve modulu iptal edilmis sube modulune dondurur.
 */

/** Isletme basina ust sinir. Gercek kullanim 2-4; sinir kazayla acilan
 *  yuzlerce bolumun public sayfayi kullanilmaz hale getirmesini engeller. */
const MAX_SECTIONS_PER_BUSINESS = 20;

export interface CreateSectionInput {
  name: string;
  icon?: string | null;
  color?: string | null;
  sortOrder?: number;
}

export interface UpdateSectionInput {
  name?: string;
  icon?: string | null;
  color?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

export class SectionsService {
  /** Public: musterinin gordugu bolum listesi de bunu kullanir. */
  async list(businessId: string, includeInactive = false) {
    return prisma.section.findMany({
      where: { businessId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: { sortOrder: 'asc' },
      include: {
        _count: { select: { categories: true, services: true, staff: true } },
      },
    });
  }

  async create(businessId: string, userId: string, role: string, data: CreateSectionInput) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const count = await prisma.section.count({ where: { businessId } });
    if (count >= MAX_SECTIONS_PER_BUSINESS) {
      throw new AppError(
        `En fazla ${MAX_SECTIONS_PER_BUSINESS} bölüm tanımlayabilirsiniz`,
        409,
        ErrorCodes.CONFLICT,
      );
    }

    const last = await prisma.section.findFirst({
      where: { businessId },
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });

    try {
      return await prisma.section.create({
        data: {
          businessId,
          name: data.name,
          icon: data.icon ?? null,
          color: data.color ?? null,
          sortOrder: data.sortOrder ?? (last ? last.sortOrder + 1 : 0),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new AppError('Bu isimde bir bölüm zaten var', 409, ErrorCodes.CONFLICT);
      }
      throw error;
    }
  }

  async update(
    businessId: string,
    sectionId: string,
    userId: string,
    role: string,
    data: UpdateSectionInput,
  ) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const existing = await prisma.section.findFirst({
      where: { id: sectionId, businessId },
      select: { id: true },
    });
    if (!existing) throw new AppError('Bölüm bulunamadı', 404, ErrorCodes.NOT_FOUND);

    try {
      return await prisma.section.update({
        where: { id: sectionId },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.icon !== undefined ? { icon: data.icon } : {}),
          ...(data.color !== undefined ? { color: data.color } : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new AppError('Bu isimde bir bölüm zaten var', 409, ErrorCodes.CONFLICT);
      }
      throw error;
    }
  }

  /** Surukle-birak siralama. Hizmetlerdeki reorder ile ayni desen. */
  async reorder(businessId: string, userId: string, role: string, sectionIds: string[]) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const owned = await prisma.section.findMany({
      where: { id: { in: sectionIds }, businessId },
      select: { id: true },
    });
    if (owned.length !== sectionIds.length) {
      throw new AppError('Bölüm bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    await prisma.$transaction(
      sectionIds.map((id, index) =>
        prisma.section.update({ where: { id }, data: { sortOrder: index } }),
      ),
    );
    return this.list(businessId, true);
  }

  /**
   * Yumusak silme: bolum gizlenir, icindeki kategori/hizmet/personelin bagi
   * DEGISMEZ. Isletme fikrini degistirirse tek tikla geri acar.
   */
  async hide(businessId: string, sectionId: string, userId: string, role: string) {
    return this.update(businessId, sectionId, userId, role, { isActive: false });
  }

  /**
   * Kalici silme.
   *
   * Appointment.sectionId RESTRICT: gecmis randevusu olan bolum silinemez,
   * cunku damganin butun amaci gecmis raporun bolum kirilimini korumak.
   * Veritabani hatasini beklemek yerine sebebi Turkce anlatiyoruz.
   */
  async remove(businessId: string, sectionId: string, userId: string, role: string) {
    await assertBusinessOwnerOrAdmin(businessId, userId, role);

    const existing = await prisma.section.findFirst({
      where: { id: sectionId, businessId },
      select: { id: true },
    });
    if (!existing) throw new AppError('Bölüm bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const appointmentCount = await prisma.appointment.count({ where: { sectionId } });
    if (appointmentCount > 0) {
      throw new AppError(
        'Bu bölüme ait randevu geçmişi var, silinemez. Listede görünmemesi için gizleyebilirsiniz.',
        409,
        ErrorCodes.CONFLICT,
      );
    }

    await prisma.section.delete({ where: { id: sectionId } });
  }
}

export const sectionsService = new SectionsService();
