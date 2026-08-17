import { prisma } from '@appointly/database';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  assertPermission,
  resolveViewerScope,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { SECTION_PRESETS, type SectionPreset } from './section-presets.js';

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

/**
 * Bolum yonetimi tek anahtara bagli: SECTIONS_MANAGE. Kapsam ayrimi yok,
 * bolum kisiye ozel bir kayit degil.
 */
async function assertCanManageSections(businessId: string, userId: string, role: string) {
  await assertBusinessMember(businessId, userId, role);
  const scope = await resolveViewerScope(businessId, userId, role);
  assertPermission(scope, STAFF_PERMISSIONS.SECTIONS_MANAGE);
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
    await assertCanManageSections(businessId, userId, role);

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

  /**
   * Katalogdan toplu bolum olusturur.
   *
   * Kurulumun ilk adimi: kullanici "Erkek Bolumu" ve "Kadin Bolumu"nu isaretler,
   * tek istekle ikisi de olusur. Tek tek POST atmak arayuzu yarim basarili bir
   * duruma dusurebilirdi (biri olustu, digeri limite takildi).
   *
   * ZATEN VAR OLAN AD SESSIZCE ATLANIR — hata degil. Kullanici katalogdan
   * secerken mevcut bolumlerini hatirlamak zorunda kalmasin; sonuc olarak
   * istenen bolumlerin hepsi vardir, istenen de buydu.
   */
  async createFromPresets(businessId: string, userId: string, role: string, names: string[]) {
    await assertCanManageSections(businessId, userId, role);

    const wanted = names
      .map((n) => SECTION_PRESETS.find((p) => p.name === n))
      .filter((p): p is SectionPreset => Boolean(p));

    if (wanted.length === 0) {
      throw new AppError('Geçerli bir hazır bölüm seçilmedi', 400, ErrorCodes.BAD_REQUEST);
    }

    const existing = await prisma.section.findMany({
      where: { businessId },
      select: { name: true, sortOrder: true },
    });
    const taken = new Set(existing.map((s) => s.name.trim().toLocaleLowerCase('tr')));
    const fresh = wanted.filter((p) => !taken.has(p.name.trim().toLocaleLowerCase('tr')));

    if (existing.length + fresh.length > MAX_SECTIONS_PER_BUSINESS) {
      throw new AppError(
        `En fazla ${MAX_SECTIONS_PER_BUSINESS} bölüm tanımlayabilirsiniz`,
        409,
        ErrorCodes.CONFLICT,
      );
    }

    if (fresh.length > 0) {
      const nextOrder = existing.reduce((max, s) => Math.max(max, s.sortOrder + 1), 0);
      await prisma.section.createMany({
        data: fresh.map((p, index) => ({
          businessId,
          name: p.name,
          // icon bilincli olarak yazilmiyor: katalogda emoji yok.
          color: p.color,
          sortOrder: nextOrder + index,
        })),
      });
    }

    return this.list(businessId, true);
  }

  async update(
    businessId: string,
    sectionId: string,
    userId: string,
    role: string,
    data: UpdateSectionInput,
  ) {
    await assertCanManageSections(businessId, userId, role);
    return this.applyUpdate(businessId, sectionId, data);
  }

  /**
   * Yetki kontrolsuz guncelleme govdesi. `hide` de bunu cagirir; aksi halde
   * ayni istekte kapsam iki kez cozulurdu.
   */
  private async applyUpdate(businessId: string, sectionId: string, data: UpdateSectionInput) {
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
    await assertCanManageSections(businessId, userId, role);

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
    await assertCanManageSections(businessId, userId, role);
    return this.applyUpdate(businessId, sectionId, { isActive: false });
  }

  /**
   * Kalici silme.
   *
   * Appointment.sectionId RESTRICT: gecmis randevusu olan bolum silinemez,
   * cunku damganin butun amaci gecmis raporun bolum kirilimini korumak.
   * Veritabani hatasini beklemek yerine sebebi Turkce anlatiyoruz.
   */
  async remove(businessId: string, sectionId: string, userId: string, role: string) {
    await assertCanManageSections(businessId, userId, role);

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
