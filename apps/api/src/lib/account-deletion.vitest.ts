import { describe, expect, it, vi } from 'vitest';
import { anonymizeBusinessRecords, anonymizeUserAccount } from './account-deletion.js';

/**
 * Hesap kapatma SILME degil ANONIMLESTIRME ile yapiliyor: veritabaninda
 * `package_ledger_entries` uzerinde append-only tetikleyici var, paket
 * hareketleri silinemiyor. Bu testler anonimlestirmenin uc sartini sabitler:
 *  1. Muhasebe kayitlari (randevu, adisyon, paket hareketi) SILINMEZ.
 *  2. E-posta ve telefon serbest kalir; ayni bilgilerle yeniden kayit olunur.
 *  3. Hesap giris yapamaz hale gelir.
 */
/** Mock cagrisindan `data` govdesini tip guvenli cikarir. */
function dataOf(fn: { mock: { calls: unknown[][] } }): Record<string, unknown> {
  const [arg] = fn.mock.calls[0] ?? [];
  return (arg as { data: Record<string, unknown> }).data;
}

function makeDb() {
  return {
    business: { update: vi.fn(async () => ({})) },
    staff: { updateMany: vi.fn(async () => ({ count: 0 })) },
    manualCustomer: { updateMany: vi.fn(async () => ({ count: 0 })) },
    businessImage: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    businessPortfolioImage: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    businessSocialLink: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    businessAddress: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    googleCalendarConnection: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    googleCalendarOAuthState: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    // Sonraki fazlarda eklenen moduller. Bolum ve tedarikci BILEREK yok:
    // adlari @@unique([businessId, name]) altinda, updateMany ile sabit ad
    // verilirse ikinci satirda P2002 alinir. Kod ham SQL kullanmali; buraya
    // geri donerse TypeError ile bu testler duser.
    waitlistOffer: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    waitlistEntry: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    coupon: { updateMany: vi.fn(async () => ({ count: 0 })) },
    $executeRaw: vi.fn(async () => 0),
    user: { update: vi.fn(async () => ({})) },
    // Muhasebe tablolari: cagrilirlarsa test patlasin diye bilerek eklenmedi.
  };
}

describe('account anonymisation', () => {
  it('frees the email and phone so the person can register again', async () => {
    const db = makeDb();

    await anonymizeUserAccount(db as never, 'user-1');

    const data = dataOf(db.user.update);
    expect(data.phone).toBeNull();
    expect(data.email).toMatch(/^silinmis-[0-9a-f]+@randvy\.invalid$/);
  });

  it('makes the account unusable for login', async () => {
    const db = makeDb();

    await anonymizeUserAccount(db as never, 'user-1');

    const data = dataOf(db.user.update);
    expect(data.isActive).toBe(false);
    expect(data.refreshToken).toBeNull();
    // Sifre dogrulanamayacak bir degere cevrilir; eski sifre calismaz.
    expect(data.passwordHash).toMatch(/^deleted:/);
  });

  it('clears personal data but keeps the business row', async () => {
    const db = makeDb();

    await anonymizeBusinessRecords(db as never, 'biz-1');

    const data = dataOf(db.business.update);
    expect(data.isActive).toBe(false);
    expect(data.isApproved).toBe(false);
    expect(data.email).toBeNull();
    // Slug benzersiz; degistirilmezse eski adres serbest kalmaz.
    expect(data.slug).toMatch(/^silinmis-[0-9a-f]+$/);
    expect(db.staff.updateMany).toHaveBeenCalled();
    expect(db.manualCustomer.updateMany).toHaveBeenCalled();
  });

  it('scrubs the modules added in later phases', async () => {
    const db = makeDb();

    await anonymizeBusinessRecords(db as never, 'biz-1');

    // Bekleme listesi misafir telefonu tasiyor ve muhasebe kaydi degil: silinir.
    expect(db.waitlistEntry.deleteMany).toHaveBeenCalled();
    expect(db.coupon.updateMany).toHaveBeenCalled();
    // Kaynak, bolum ve tedarikci adlari @@unique([businessId, name]) altinda;
    // sabit ad verilseydi ikinci satirda P2002 alinirdi (canlida "[bolumler]
    // Unique constraint failed" olarak goruldu). Uc tablo da ham SQL ile her
    // satira kendi kimliginden turetilen benzersiz bir ad vermek zorunda.
    const rawSqlBodies = (db.$executeRaw.mock.calls as unknown as Array<[TemplateStringsArray]>)
      .map(([strings]) => strings.join('¤'));
    for (const table of ['resources', 'sections', 'suppliers']) {
      const sql = rawSqlBodies.find((body) => body.includes(`UPDATE ${table}`));
      expect(sql, `${table} icin ham SQL cagrisi bekleniyordu`).toBeDefined();
      expect(sql).toContain(`left(id::text, 8)`);
    }
  });

  it('never touches accounting records', async () => {
    const db = makeDb() as Record<string, unknown>;
    // Muhasebe tablolari cagrilirsa TypeError firlar; cagrilmadigini boyle dogruluyoruz.
    await anonymizeUserAccount(db as never, 'user-1', 'biz-1');

    expect(db.appointment).toBeUndefined();
    expect(db.checkout).toBeUndefined();
    expect(db.packageLedgerEntry).toBeUndefined();
    // Prim defteri ve stok hareketleri de muhasebe: dokunulmaz.
    expect(db.staffCommissionEntry).toBeUndefined();
    expect(db.stockMovement).toBeUndefined();
  });

  it('hides the customer from every business ledger they were linked to', async () => {
    // Musteri kendi hesabini silince isletmelerin defterinde ona bagli kayit
    // KALIYORDU — adi "Silinmis Kullanici" olmus, aranamaz, ulasilamaz bir
    // satir olarak. Kayit silinmez (randevu/adisyon baglari korunur), pasife
    // alinir; isletmenin kendi silmesiyle ayni yol.
    const db = makeDb();

    await anonymizeUserAccount(db as never, 'user-1');

    // Mock cagrilari tip olarak bos tuple; unknown uzerinden okunur (dataOf ile
    // ayni gerekce).
    const cagrilar = db.manualCustomer.updateMany.mock.calls as unknown as Array<
      [{ where: { linkedUserId?: string }; data: Record<string, unknown> }]
    >;
    const cagri = cagrilar.find(([arg]) => arg.where.linkedUserId === 'user-1');
    expect(cagri).toBeDefined();
    expect(cagri![0].data.isActive).toBe(false);
    expect(cagri![0].data.linkedUserId).toBeNull();
  });

  it('skips business anonymisation when the user owns none', async () => {
    const db = makeDb();

    await anonymizeUserAccount(db as never, 'user-1', null);

    expect(db.business.update).not.toHaveBeenCalled();
    expect(db.user.update).toHaveBeenCalled();
  });
});
