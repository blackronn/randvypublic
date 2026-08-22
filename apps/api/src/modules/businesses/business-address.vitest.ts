import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ISLETME ADRES GUNCELLEME (PUT /businesses/:id/address)
 *
 * Bu uc eklenene kadar isletme tarafinda adres degistiren hicbir yol yoktu;
 * tasinan bir dukkan admin'e yazmak zorundaydi. Burada sabitlenenler:
 *  - yetki: isletmeyle ilgisi olmayan kullanici 403 alir (IDOR kapisi),
 *  - upsert: eski isletmelerde adres satiri hic olmayabilir, yine de kaydeder,
 *  - alanlar: gonderilen alanlar birebir satira yazilir, country istemciden alinmaz,
 *  - geocode: koordinat yoksa sunucu dener; anahtar yoksa HATA VERMEZ, null kaydeder.
 */

const db = vi.hoisted(() => ({
  business: { findUnique: vi.fn() },
  staff: { findFirst: vi.fn() },
  businessAddress: { upsert: vi.fn(), findUnique: vi.fn() },
  // Denetim kaydi yazimi: kanca var ama bu testin konusu degil.
  businessAuditLog: { create: vi.fn() },
}));

vi.mock('@appointly/database', () => ({ prisma: db }));

const geocoding = vi.hoisted(() => ({
  geocodeAddress: vi.fn(),
  isGeocodingConfigured: vi.fn(() => false),
}));
vi.mock('../places/geocoding.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../places/geocoding.js')>();
  return { ...actual, ...geocoding };
});

import { businessesService } from './businesses.service.js';

const BIZ = 'biz-1';
const OWNER = 'user-sahip';
const STRANGER = 'user-yabanci';

const ADDRESS = {
  street: 'Moda Cad. No:12 D:3',
  city: 'İstanbul',
  district: 'Kadıköy',
  postalCode: '34710',
  latitude: 40.987,
  longitude: 29.03,
};

beforeEach(() => {
  vi.clearAllMocks();
  geocoding.isGeocodingConfigured.mockReturnValue(false);
  // assertBusinessMember (isletme + aktif staff) ve resolveViewerScope ayni
  // iki mock'tan besleniyor. Sahibin staff kaydi yok → bos liste → tam yetki.
  db.business.findUnique.mockResolvedValue({ id: BIZ, ownerId: OWNER, isActive: true });
  db.staff.findFirst.mockResolvedValue(null);
  db.businessAddress.upsert.mockImplementation(async (args: { create: Record<string, unknown> }) => ({
    id: 'addr-1',
    country: 'TR',
    ...args.create,
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('businessesService.updateAddress', () => {
  it('rejects a user who is neither owner nor staff of the business (403)', async () => {
    await expect(
      businessesService.updateAddress(BIZ, STRANGER, 'BUSINESS_OWNER', ADDRESS),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(db.businessAddress.upsert).not.toHaveBeenCalled();
  });

  it('rejects an active staff member without settings.manage (403)', async () => {
    db.staff.findFirst.mockResolvedValue({
      id: 'staff-1',
      businessId: BIZ,
      userId: STRANGER,
      isActive: true,
      permissions: ['settings.view'],
    });
    await expect(
      businessesService.updateAddress(BIZ, STRANGER, 'STAFF', ADDRESS),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(db.businessAddress.upsert).not.toHaveBeenCalled();
  });

  it('upserts by businessId so a business without an address row still gets one', async () => {
    await businessesService.updateAddress(BIZ, OWNER, 'BUSINESS_OWNER', ADDRESS);

    expect(db.businessAddress.upsert).toHaveBeenCalledTimes(1);
    const args = db.businessAddress.upsert.mock.calls[0][0];
    expect(args.where).toEqual({ businessId: BIZ });
    expect(args.create).toEqual({ businessId: BIZ, ...ADDRESS });
    expect(args.update).toEqual(ADDRESS);
  });

  it('writes every field verbatim and never touches country/slug', async () => {
    const result = await businessesService.updateAddress(BIZ, OWNER, 'BUSINESS_OWNER', {
      ...ADDRESS,
      district: null,
      postalCode: null,
    });

    const args = db.businessAddress.upsert.mock.calls[0][0];
    expect(args.update).toEqual({
      street: ADDRESS.street,
      city: ADDRESS.city,
      district: null,
      postalCode: null,
      latitude: ADDRESS.latitude,
      longitude: ADDRESS.longitude,
    });
    expect(args.update).not.toHaveProperty('country');
    expect(args.update).not.toHaveProperty('slug');
    expect(result).toMatchObject({ street: ADDRESS.street, country: 'TR' });
  });

  it('skips geocoding entirely when coordinates are supplied', async () => {
    geocoding.isGeocodingConfigured.mockReturnValue(true);
    await businessesService.updateAddress(BIZ, OWNER, 'BUSINESS_OWNER', ADDRESS);
    expect(geocoding.geocodeAddress).not.toHaveBeenCalled();
  });

  it('geocodes on the server when coordinates are missing', async () => {
    geocoding.isGeocodingConfigured.mockReturnValue(true);
    geocoding.geocodeAddress.mockResolvedValue({
      latitude: 41.0, longitude: 29.1, formattedAddress: 'x',
    });
    const { latitude: _lat, longitude: _lng, ...noCoords } = ADDRESS;

    await businessesService.updateAddress(BIZ, OWNER, 'BUSINESS_OWNER', noCoords);

    expect(geocoding.geocodeAddress).toHaveBeenCalledWith(
      'Moda Cad. No:12 D:3, Kadıköy, İstanbul, 34710, Türkiye',
    );
    expect(db.businessAddress.upsert.mock.calls[0][0].update).toMatchObject({
      latitude: 41.0, longitude: 29.1,
    });
  });

  it('saves without coordinates (no error) when GOOGLE_PLACES_API_KEY is absent', async () => {
    geocoding.isGeocodingConfigured.mockReturnValue(false);
    const { latitude: _lat, longitude: _lng, ...noCoords } = ADDRESS;

    await expect(
      businessesService.updateAddress(BIZ, OWNER, 'BUSINESS_OWNER', noCoords),
    ).resolves.toBeDefined();

    expect(geocoding.geocodeAddress).not.toHaveBeenCalled();
    expect(db.businessAddress.upsert.mock.calls[0][0].update).toMatchObject({
      latitude: null, longitude: null,
    });
  });

  it('saves without coordinates when the geocoding service fails', async () => {
    geocoding.isGeocodingConfigured.mockReturnValue(true);
    geocoding.geocodeAddress.mockRejectedValue(new Error('502'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { latitude: _lat, longitude: _lng, ...noCoords } = ADDRESS;

    await expect(
      businessesService.updateAddress(BIZ, OWNER, 'BUSINESS_OWNER', noCoords),
    ).resolves.toBeDefined();
    expect(db.businessAddress.upsert.mock.calls[0][0].update).toMatchObject({
      latitude: null, longitude: null,
    });
    warn.mockRestore();
  });
});
