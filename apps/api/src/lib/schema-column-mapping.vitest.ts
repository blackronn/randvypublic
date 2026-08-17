import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * SEMA ILE VERITABANI ARASINDAKI AD UYUMU
 *
 * Uretimde adisyon kapatma kirilmisti: migration kolonu "basis_amount" diye
 * yaratti ama semadaki `basisAmount` alaninda @map yoktu, Prisma da
 * "basisAmount" diye sorgulayip P2022 aldi. Hata adisyon transaction'inin
 * icinde dogdugu icin butun islem geri sariliyordu.
 *
 * Bu sinifi HICBIR mevcut test yakalayamazdi: servis testlerinin hepsi
 * Prisma'yi mock'luyor, yani gercek kolon adina hic dokunmuyor.
 *
 * Projenin sozlesmesi: kolon adlari snake_case, model alanlari camelCase.
 * Dolayisiyla camelCase bir alan @map TASIMAK ZORUNDA. Tek kelimelik
 * alanlar (id, basis, code) iki bicimde de ayni yazildigi icin muaf.
 *
 * Bu kontrol veritabani gerektirmez — semayi metin olarak okur.
 */

/** Monorepo kokunu yukari dogru arar; calisma dizininden bagimsiz olsun. */
function findSchema(): string {
  const relative = join('packages', 'database', 'prisma', 'schema.prisma');
  let dir = process.cwd();
  for (;;) {
    const candidate = join(dir, relative);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`schema.prisma bulunamadi (${process.cwd()} altinda)`);
    dir = parent;
  }
}

const PRIMITIVES = new Set([
  'String', 'Int', 'Float', 'Boolean', 'DateTime', 'Decimal', 'Json', 'Bytes', 'BigInt',
]);

interface Field {
  model: string;
  field: string;
  type: string;
  line: string;
}

function readColumnFields(): Field[] {
  const schema = readFileSync(findSchema(), 'utf8');
  const names = (kind: string) =>
    new Set([...schema.matchAll(new RegExp(`\\n${kind} (\\w+) \\{`, 'g'))].map((m) => m[1]!));
  const models = names('model');
  const enums = names('enum');

  const out: Field[] = [];
  for (const block of schema.matchAll(/\nmodel (\w+) \{([\s\S]*?)\n\}/g)) {
    const model = block[1]!;
    for (const raw of block[2]!.split('\n')) {
      const line = raw.split('///')[0]!.split('//')[0]!.trim();
      if (!line || line.startsWith('@@')) continue;
      const match = /^(\w+)\s+(\w+)/.exec(line);
      if (!match) continue;
      const [, field, type] = match as unknown as [string, string, string];
      // Iliski alanlari kolon degildir.
      if (models.has(type)) continue;
      if (!PRIMITIVES.has(type) && !enums.has(type)) continue;
      out.push({ model, field, type, line });
    }
  }
  return out;
}

const isCamelCase = (name: string) => /[a-z][A-Z]/.test(name);

describe('prisma semasi ile migration kolon adlari', () => {
  it('finds fields to check', () => {
    // Ayristirici sessizce bozulursa test bos gecmesin.
    expect(readColumnFields().length).toBeGreaterThan(200);
  });

  it('gives every camelCase column field an explicit @map', () => {
    const missing = readColumnFields()
      .filter((f) => isCamelCase(f.field) && !f.line.includes('@map('))
      .map((f) => {
        const snake = f.field.replace(/([A-Z])/g, '_$1').toLowerCase();
        return `${f.model}.${f.field} -> @map("${snake}") eksik`;
      });

    expect(missing).toEqual([]);
  });
});
