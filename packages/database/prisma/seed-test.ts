/**
 * TEST SEED — hızlı test için bir müşteri + bir tam işletme oluşturur.
 *
 *   Müşteri:        musteri@test.com / Test123!
 *   İşletme sahibi: isletme@test.com / Test123!  (Test Kuaför Salonu)
 *
 * İşletme onaylı + adres + çalışma saatleri + 3 hizmet + 1 personel ile gelir,
 * yani aramada/anasayfada görünür ve randevu alınabilir.
 *
 * Çalıştır:
 *   pnpm --filter @appointly/database exec tsx prisma/seed-test.ts
 *
 * upsert kullanır → tekrar çalıştırmak güvenli. Canlıya almadan admin panelden silebilirsin.
 */
import 'dotenv/config';
import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const HOURS = [
  { dayOfWeek: 0, openTime: '10:00', closeTime: '16:00', isClosed: true },
  { dayOfWeek: 1, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 2, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 3, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 4, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 5, openTime: '09:00', closeTime: '20:00', isClosed: false },
  { dayOfWeek: 6, openTime: '09:00', closeTime: '18:00', isClosed: false },
] as const;

const SERVICES = [
  { name: 'Saç Kesimi', description: 'Yıkama + kesim + fön', durationMinutes: 30, price: 250 },
  { name: 'Sakal Tıraşı', description: 'Şekillendirme + bakım', durationMinutes: 20, price: 150 },
  { name: 'Saç Boyama', description: 'Tek renk profesyonel boya', durationMinutes: 90, price: 600 },
] as const;

async function main() {
  const pw = await bcrypt.hash('Test123!', 10);

  // 1) Müşteri
  const customer = await prisma.user.upsert({
    where: { email: 'musteri@test.com' },
    update: { passwordHash: pw, role: UserRole.CUSTOMER, isVerified: true, isActive: true },
    create: {
      email: 'musteri@test.com', passwordHash: pw,
      firstName: 'Test', lastName: 'Müşteri', phone: '+905551112233',
      role: UserRole.CUSTOMER, isVerified: true,
    },
  });

  // 2) İşletme sahibi
  const owner = await prisma.user.upsert({
    where: { email: 'isletme@test.com' },
    update: { passwordHash: pw, role: UserRole.BUSINESS_OWNER, isVerified: true, isActive: true },
    create: {
      email: 'isletme@test.com', passwordHash: pw,
      firstName: 'Test', lastName: 'İşletmeci', phone: '+905554445566',
      role: UserRole.BUSINESS_OWNER, isVerified: true,
    },
  });

  // 3) Kategori (Kuaför)
  const category = await prisma.businessCategory.findUnique({ where: { slug: 'kuafor' } });
  if (!category) throw new Error('Kuaför kategorisi yok — önce seed-prod.ts çalıştır.');

  // 4) İşletme (onaylı → aramada görünür)
  const business = await prisma.business.upsert({
    where: { slug: 'test-kuafor-salonu' },
    update: {
      name: 'Test Kuaför Salonu', categoryId: category.id, phone: '+902161112233',
      isActive: true, isVerified: true, isApproved: true, ownerId: owner.id,
    },
    create: {
      ownerId: owner.id, name: 'Test Kuaför Salonu', slug: 'test-kuafor-salonu',
      description: 'Test amaçlı örnek kuaför salonu.', categoryId: category.id,
      phone: '+902161112233', email: 'isletme@test.com',
      isActive: true, isVerified: true, isApproved: true,
    },
  });

  // 5) Adres (İstanbul / Kadıköy)
  await prisma.businessAddress.upsert({
    where: { businessId: business.id },
    update: { street: 'Bağdat Cad. No:1', city: 'İstanbul', district: 'Kadıköy', country: 'TR', postalCode: '34710', latitude: 40.9833, longitude: 29.0333 },
    create: { businessId: business.id, street: 'Bağdat Cad. No:1', city: 'İstanbul', district: 'Kadıköy', country: 'TR', postalCode: '34710', latitude: 40.9833, longitude: 29.0333 },
  });

  // 6) Çalışma saatleri
  for (const h of HOURS) {
    await prisma.businessHour.upsert({
      where: { businessId_dayOfWeek: { businessId: business.id, dayOfWeek: h.dayOfWeek } },
      update: { openTime: h.openTime, closeTime: h.closeTime, isClosed: h.isClosed },
      create: { businessId: business.id, dayOfWeek: h.dayOfWeek, openTime: h.openTime, closeTime: h.closeTime, isClosed: h.isClosed },
    });
  }

  // 7) Hizmetler
  const services = [];
  for (const s of SERVICES) {
    const existing = await prisma.service.findFirst({ where: { businessId: business.id, name: s.name } });
    services.push(existing ?? (await prisma.service.create({
      data: { businessId: business.id, name: s.name, description: s.description, durationMinutes: s.durationMinutes, price: s.price },
    })));
  }

  // 8) Personel: işletme SAHİBİ otomatik personel (kayıt adıyla) — gerçek kayıt akışı da böyle yapar.
  let staff = await prisma.staff.findFirst({ where: { businessId: business.id, userId: owner.id } });
  if (!staff) {
    staff = await prisma.staff.create({
      data: {
        businessId: business.id, userId: owner.id,
        firstName: owner.firstName, lastName: owner.lastName,
        bio: 'İşletme sahibi', isActive: true,
      },
    });
  }
  for (const svc of services) {
    await prisma.staffService.upsert({
      where: { staffId_serviceId: { staffId: staff.id, serviceId: svc.id } },
      update: {},
      create: { staffId: staff.id, serviceId: svc.id },
    });
  }
  // Temiz test: ayrı personelleri pasifleştir + tüm randevuları owner-personele taşı
  // (owner kendi 'Bugün'/'Onay' ekranında randevuları görsün; diğer personel takvimde görünür).
  await prisma.staff.updateMany({
    where: { businessId: business.id, id: { not: staff.id } },
    data: { isActive: false },
  });
  await prisma.appointment.updateMany({
    where: { businessId: business.id, staffId: { not: staff.id } },
    data: { staffId: staff.id },
  });

  // 9) Abonelik — liste yalnızca aktif aboneliği (endDate gelecekte) olan işletmeleri gösterir
  const now = new Date();
  const endDate = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000); // +1 yıl
  await prisma.subscription.upsert({
    where: { businessId: business.id },
    update: { status: 'ACTIVE', endDate, plan: 'ANNUAL' },
    create: {
      businessId: business.id,
      plan: 'ANNUAL',
      status: 'ACTIVE',
      startDate: now,
      endDate,
      price: 0,
      isRecurring: false,
    },
  });

  console.log('✅ Test verisi hazır:');
  console.log(`   İşletme paneli : isletme@test.com / Test123!  (${business.name})`);
  console.log(`   Müşteri        : musteri@test.com / Test123!`);
  console.log(`   Salon sayfası  : /salon/${business.slug}  — İstanbul/Kadıköy, ${services.length} hizmet`);
}

main()
  .catch((e) => { console.error('Seed hatası:', e); process.exit(1); })
  .finally(() => void prisma.$disconnect());
