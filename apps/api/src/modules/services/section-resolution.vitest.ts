import { describe, expect, it, vi } from 'vitest';
import { resolveServiceSection } from './services.service.js';

/**
 * BOLUM CELISKISININ COZUMU
 *
 * Bolum bilgisi hem kategoride hem hizmette durabiliyor (hizmet kategorisiz de
 * bir bolume ait olabildigi icin). Iki yerde durunca celisebilirler.
 *
 * ONCEKI KURAL "kategori her zaman ezer"di ve arayuzu cikmaza sokuyordu:
 * kullanici bir hizmeti bir bolume surukleyip biraktiginda hizmet birakildigi
 * yere gitmiyor, kategorisinin bolumune geri kaciyordu. Kategoriyi de tasimak
 * yanindaki butun hizmetleri suruklerdi; her birakista "kategoriyi de
 * tasiyayim mi" diye sormak akisi bitiriyordu.
 *
 * YENI KURAL: HIZMETIN KENDI BOLUMU ASIL, kategori yalnizca hic bolum
 * belirtilmemisken devreye giren varsayilan.
 *
 * Donus degerlerinin uc ayri anlami var, karistirilmamali:
 *   string    -> bu bolume yaz
 *   null      -> bolumu temizle ("Genel")
 *   undefined -> ALANA HIC DOKUNMA (mevcut bolum korunur)
 *
 * Ayrica baska isletmenin kategori/bolum kimliginin yazilamadigini dogrular —
 * categoryId onceden hic dogrulanmiyordu.
 */
function makeClient(options: {
  categorySection?: string | null;
  categoryFound?: boolean;
  sectionFound?: boolean;
} = {}) {
  return {
    serviceCategory: {
      findFirst: vi.fn(async (_args?: unknown) =>
        options.categoryFound === false ? null : { sectionId: options.categorySection ?? null },
      ),
    },
    section: {
      findFirst: vi.fn(async (args?: unknown) =>
        options.sectionFound === false
          ? null
          : { id: (args as { where: { id: string } }).where.id },
      ),
    },
  } as never;
}

describe('resolveServiceSection', () => {
  it('lets an explicit section win over the category section', async () => {
    // Surukle-birakin calismasi tam olarak buna bagli.
    const client = makeClient({ categorySection: 'erkek' });

    expect(await resolveServiceSection(client, 'biz-1', 'cat-1', 'kadin')).toBe('kadin');
  });

  it('falls back to the category section when none is given', async () => {
    const client = makeClient({ categorySection: 'erkek' });

    expect(await resolveServiceSection(client, 'biz-1', 'cat-1', undefined)).toBe('erkek');
  });

  it('leaves the section untouched when the category has none', async () => {
    // undefined = "yazma". null donseydi kategori degistiren kullanicinin
    // hizmeti sessizce Genel'e duserdi.
    const client = makeClient({ categorySection: null });

    expect(await resolveServiceSection(client, 'biz-1', 'cat-1', undefined)).toBeUndefined();
  });

  it('clears the section when null is sent explicitly, even with a category', async () => {
    const client = makeClient({ categorySection: 'erkek' });

    expect(await resolveServiceSection(client, 'biz-1', 'cat-1', null)).toBeNull();
  });

  it('uses the requested section when the service has no category', async () => {
    expect(await resolveServiceSection(makeClient(), 'biz-1', null, 'section-1')).toBe('section-1');
  });

  it('clears the section when the category is explicitly removed', async () => {
    // categoryId: null, sectionId gonderilmedi -> hizmet "Genel"e duser.
    expect(await resolveServiceSection(makeClient(), 'biz-1', null, undefined)).toBeNull();
  });

  it('leaves the section untouched when neither field is being changed', async () => {
    // undefined = "dokunma"; null = "temizle". Ikisi ayni sey degil.
    expect(await resolveServiceSection(makeClient(), 'biz-1', undefined, undefined)).toBeUndefined();
  });

  it('rejects a category from another business', async () => {
    const client = makeClient({ categoryFound: false });

    await expect(resolveServiceSection(client, 'biz-1', 'baskasinin-kategorisi', null))
      .rejects.toThrow('Kategori bu işletmeye ait değil');
  });

  it('rejects a section from another business', async () => {
    const client = makeClient({ sectionFound: false });

    await expect(resolveServiceSection(client, 'biz-1', null, 'baskasinin-bolumu'))
      .rejects.toThrow('Bölüm bu işletmeye ait değil');
  });

  it('validates the category even when an explicit section overrides it', async () => {
    // Bolum kazaniyor diye kategori dogrulamasini atlarsak sahiplik acigi kalir.
    const client = makeClient({ categoryFound: false });

    await expect(resolveServiceSection(client, 'biz-1', 'baskasinin-kategorisi', 'erkek'))
      .rejects.toThrow('Kategori bu işletmeye ait değil');
  });
});
