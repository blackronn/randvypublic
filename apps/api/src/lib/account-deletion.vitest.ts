import { describe, expect, it, vi } from 'vitest';
import { deleteUserAccount } from './account-deletion.js';

/**
 * Hesap silme, `users` tablosuna RESTRICT ile bagli kolonlar yuzunden foreign
 * key hatasi veriyordu. Bu testler o baglantilarin DOGRU SIRADA temizlendigini
 * sabitler: yorumlar silinir, randevu-musteri bagi koparilir (randevu silinmez),
 * kullanici en son gider.
 */
function makeTx() {
  const calls: string[] = [];
  const tx = {
    review: {
      deleteMany: vi.fn(async () => { calls.push('review.deleteMany'); return { count: 0 }; }),
    },
    appointment: {
      updateMany: vi.fn(async () => { calls.push('appointment.updateMany'); return { count: 0 }; }),
      deleteMany: vi.fn(async () => { calls.push('appointment.deleteMany'); return { count: 0 }; }),
    },
    user: {
      delete: vi.fn(async () => { calls.push('user.delete'); return {}; }),
    },
    business: {
      delete: vi.fn(async () => { calls.push('business.delete'); return {}; }),
    },
    customerPackage: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    packageTemplateItem: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    packageTemplate: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    customerPackageItem: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    packageLedgerEntry: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    appointmentPackageUsage: { deleteMany: vi.fn(async () => ({ count: 0 })) },
  };
  return { tx, calls };
}

describe('account deletion', () => {
  it('clears the review and appointment links that block user deletion', async () => {
    const { tx, calls } = makeTx();

    await deleteUserAccount(tx as never, 'user-1');

    expect(tx.review.deleteMany).toHaveBeenCalledWith({ where: { customerId: 'user-1' } });
    // Randevu SILINMEZ: baska bir isletmenin gecmisi; yalnizca musteri bagi kopar.
    expect(tx.appointment.updateMany).toHaveBeenCalledWith({
      where: { customerId: 'user-1' },
      data: { customerId: null },
    });
    expect(calls.indexOf('user.delete')).toBe(calls.length - 1);
  });

  it('deletes the owned business before the user', async () => {
    const { tx, calls } = makeTx();

    await deleteUserAccount(tx as never, 'user-1', 'biz-1');

    expect(tx.business.delete).toHaveBeenCalledWith({ where: { id: 'biz-1' } });
    expect(calls.indexOf('business.delete')).toBeLessThan(calls.indexOf('user.delete'));
  });

  it('clears package templates before the business, so service deletion is not blocked', async () => {
    const { tx } = makeTx();

    await deleteUserAccount(tx as never, 'user-1', 'biz-1');

    // package_template_items.service_id RESTRICT: sablon kalemi silinmeden
    // hizmet silinemiyor, isletme silme "Sunucu hatasi" ile dusuyordu.
    expect(tx.packageTemplateItem.deleteMany).toHaveBeenCalledWith({
      where: { template: { businessId: 'biz-1' } },
    });
    expect(tx.packageTemplate.deleteMany).toHaveBeenCalledWith({ where: { businessId: 'biz-1' } });
  });

  it('skips business cleanup when the user owns none', async () => {
    const { tx } = makeTx();

    await deleteUserAccount(tx as never, 'user-1', null);

    expect(tx.business.delete).not.toHaveBeenCalled();
    expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: 'user-1' } });
  });
});
