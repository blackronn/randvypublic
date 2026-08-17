import { describe, expect, it, vi } from 'vitest';
import { resolveServiceSection } from './services.service.js';

/**
 * Bolum bilgisi hem kategoride hem hizmette duruyor (hizmet kategorisiz de bir
 * bolume ait olabildigi icin). Iki yerde durunca celisebilirler; bu testler tek
 * kurali sabitler: KATEGORI VARSA BOLUM KATEGORININKIDIR.
 *
 * Ayrica baska isletmenin kategori/bolum kimliginin yazilamadigini dogrular —
 * categoryId onceden hic dogrulanmiyordu.
 */
function makeClient(options: {
  categorySection?: string | null;
  categoryFound?: boolean;
  sectionFound?: boolean;
}) {
  return {
    serviceCategory: {
      findFirst: vi.fn(async (_args?: unknown) =>
        options.categoryFound === false ? null : { sectionId: options.categorySection ?? null },
      ),
    },
    section: {
      findFirst: vi.fn(async (_args?: unknown) =>
        options.sectionFound === false ? null : { id: 'section-1' },
      ),
    },
  } as never;
}

describe('resolveServiceSection', () => {
  it('takes the section from the category and ignores the requested one', async () => {
    const client = makeClient({ categorySection: 'erkek' });

    const result = await resolveServiceSection(client, 'biz-1', 'cat-1', 'kadin');

    // Govdeden 'kadin' geldi ama kategori 'erkek'te — kategori kazanir.
    expect(result).toBe('erkek');
  });

  it('returns null when the category itself has no section', async () => {
    const client = makeClient({ categorySection: null });

    expect(await resolveServiceSection(client, 'biz-1', 'cat-1', 'erkek')).toBeNull();
  });

  it('uses the requested section when the service has no category', async () => {
    const client = makeClient({});

    expect(await resolveServiceSection(client, 'biz-1', null, 'section-1')).toBe('section-1');
  });

  it('clears the section when the category is explicitly removed', async () => {
    const client = makeClient({});

    // categoryId: null, sectionId gonderilmedi -> hizmet "Genel"e duser.
    expect(await resolveServiceSection(client, 'biz-1', null, undefined)).toBeNull();
  });

  it('leaves the section untouched when neither field is being changed', async () => {
    const client = makeClient({});

    // undefined = "dokunma"; null = "temizle". Ikisi ayni sey degil.
    expect(await resolveServiceSection(client, 'biz-1', undefined, undefined)).toBeUndefined();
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
});
