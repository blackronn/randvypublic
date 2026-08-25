import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyCheckoutStock,
  consumeServiceProducts,
  recordStockMovement,
  consumeAppointmentServiceProducts,
  revertCheckoutStock,
} from './stock.service.js';

/**
 * Stokta en pahali hata cift islemedir: ayni adisyon iki kez iade edilirse
 * envanterde gercekte olmayan urun gorunur ve isletme yok olan mali satmaya
 * calisir. Ikinci risk defter ile sayacin birbirinden kaymasi.
 */
function makeTx() {
  return {
    stockMovement: {
      create: vi.fn(async (_args?: unknown) => ({})),
      count: vi.fn(async (_args?: unknown) => 0),
      findMany: vi.fn(async (_args?: unknown) => [] as unknown[]),
    },
    product: { update: vi.fn(async (_args?: unknown) => ({})) },
    checkoutItem: { findMany: vi.fn(async (_args?: unknown) => [] as unknown[]) },
    serviceProductUsage: { findMany: vi.fn(async (_args?: unknown) => [] as unknown[]) },
  };
}

const dataOf = (fn: { mock: { calls: unknown[][] } }, index = 0) =>
  (fn.mock.calls[index]?.[0] as { data: Record<string, unknown> }).data;

describe('recordStockMovement', () => {
  let tx: ReturnType<typeof makeTx>;
  beforeEach(() => { tx = makeTx(); });

  it('writes the ledger row and the counter together', async () => {
    await recordStockMovement(tx as never, {
      businessId: 'biz', productId: 'p1', type: 'PURCHASE', quantity: 5,
    });

    expect(tx.stockMovement.create).toHaveBeenCalledTimes(1);
    // Sayac ayni cagrida guncellenmezse defter ile stok birbirinden kayar.
    expect(dataOf(tx.product.update)).toEqual({ stockQuantity: { increment: 5 } });
  });

  it('decrements the counter for an outgoing movement', async () => {
    await recordStockMovement(tx as never, {
      businessId: 'biz', productId: 'p1', type: 'WASTE', quantity: -3,
    });
    expect(dataOf(tx.product.update)).toEqual({ stockQuantity: { increment: -3 } });
  });

  it('ignores a zero-quantity movement', async () => {
    await recordStockMovement(tx as never, {
      businessId: 'biz', productId: 'p1', type: 'ADJUSTMENT', quantity: 0,
    });
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
  });
});

describe('applyCheckoutStock', () => {
  it('deducts one movement per product line', async () => {
    const tx = makeTx();
    tx.checkoutItem.findMany.mockResolvedValue([
      { productId: 'p1', quantity: 2, unitCost: 900 },
      { productId: 'p2', quantity: 1, unitCost: 500 },
    ]);

    await applyCheckoutStock(tx as never, { checkoutId: 'c1', businessId: 'biz' });

    expect(tx.stockMovement.create).toHaveBeenCalledTimes(2);
    expect(dataOf(tx.stockMovement.create, 0)).toMatchObject({
      type: 'SALE', quantity: -2, productId: 'p1',
    });
  });

  it('does nothing when the checkout has no product lines', async () => {
    const tx = makeTx();
    await applyCheckoutStock(tx as never, { checkoutId: 'c1', businessId: 'biz' });
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
});

describe('revertCheckoutStock', () => {
  it('puts sold products back with a positive movement', async () => {
    const tx = makeTx();
    tx.stockMovement.findMany.mockResolvedValue([{ productId: 'p1', quantity: -2, unitCost: 900 }]);

    await revertCheckoutStock(tx as never, { checkoutId: 'c1', businessId: 'biz' });

    expect(dataOf(tx.stockMovement.create)).toMatchObject({
      type: 'SALE_RETURN', quantity: 2, productId: 'p1',
    });
  });

  it('refuses to return the same checkout twice', async () => {
    // Cift iade envanteri gercekte olmayan urunle sisirir.
    const tx = makeTx();
    tx.stockMovement.count.mockResolvedValue(1);

    await revertCheckoutStock(tx as never, { checkoutId: 'c1', businessId: 'biz' });

    expect(tx.stockMovement.create).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
  });
});

describe('consumeServiceProducts', () => {
  it('sums the same product used by several services', async () => {
    const tx = makeTx();
    tx.serviceProductUsage.findMany.mockResolvedValue([
      { productId: 'boya', quantity: 1 },
      { productId: 'boya', quantity: 2 },
      { productId: 'folyo', quantity: 5 },
    ]);

    await consumeServiceProducts(tx as never, { businessId: 'biz', serviceIds: ['s1', 's2'] });

    expect(tx.stockMovement.create).toHaveBeenCalledTimes(2);
    const written = tx.stockMovement.create.mock.calls.map(
      (call) => (call[0] as { data: { productId: string; quantity: number } }).data,
    );
    expect(written).toContainEqual(expect.objectContaining({ productId: 'boya', quantity: -3 }));
    expect(written).toContainEqual(expect.objectContaining({ productId: 'folyo', quantity: -5 }));
  });

  it('does nothing without services or recipes', async () => {
    const tx = makeTx();
    await consumeServiceProducts(tx as never, { businessId: 'biz', serviceIds: [] });
    expect(tx.serviceProductUsage.findMany).not.toHaveBeenCalled();
  });
});

describe('consumeAppointmentServiceProducts', () => {
  function makeAppointmentTx(appointment: unknown) {
    const tx = makeTx() as ReturnType<typeof makeTx> & {
      appointment: { findUnique: ReturnType<typeof vi.fn> };
    };
    tx.appointment = { findUnique: vi.fn(async () => appointment) };
    return tx;
  }

  it('birincil hizmeti ve ek hizmetleri birlikte dusurur', async () => {
    const tx = makeAppointmentTx({
      serviceId: 's1',
      services: [{ serviceId: 's1' }, { serviceId: 's2' }],
    });
    tx.serviceProductUsage.findMany = vi.fn(async () => [
      { productId: 'p1', quantity: 2 },
    ]);

    await consumeAppointmentServiceProducts(tx as never, {
      appointmentId: 'a1',
      businessId: 'biz',
    });

    // Birincil hizmet `services` icinde de gectigi icin tekillestirilmeli;
    // aksi halde ayni sarf iki kez sorgulanip iki kat dusurulurdu.
    const where = (tx.serviceProductUsage.findMany.mock.calls[0]?.[0] as {
      where: { serviceId: { in: string[] } };
    }).where;
    expect(where.serviceId.in).toEqual(['s1', 's2']);
    expect(dataOf(tx.product.update)).toEqual({ stockQuantity: { increment: -2 } });
  });

  it('randevu bulunamazsa sessizce gecer', async () => {
    const tx = makeAppointmentTx(null);
    await consumeAppointmentServiceProducts(tx as never, {
      appointmentId: 'yok',
      businessId: 'biz',
    });
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('sarf tanimi olmayan hizmette hareket yazmaz', async () => {
    const tx = makeAppointmentTx({ serviceId: 's1', services: [] });
    await consumeAppointmentServiceProducts(tx as never, {
      appointmentId: 'a1',
      businessId: 'biz',
    });
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
});
