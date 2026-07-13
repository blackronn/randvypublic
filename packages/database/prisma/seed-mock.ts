/**
 * MOCK SEED — geçici demo verisi (SONRA SİLİNECEK).
 *
 * 10 şehir/ilçe × 10 işletme = 100 işletme, 7 farklı kategoriden.
 * Her işletme: sahip (owner), adres+konum, çalışma saatleri, 3-4 hizmet,
 * 2-3 personel ve AKTİF abonelik (aramada/haritada görünsün diye).
 *
 * Tüm mock kayıtlar İŞARETLİ:
 *   - işletme slug'ı  "mock-" ile başlar
 *   - sahip e-postası "@randvy.test" ile biter
 * → tek komutla temizlenir.
 *
 * Çalıştır (EKLE):     pnpm --filter @appointly/database exec tsx prisma/seed-mock.ts
 * Doğrula (YAZMADAN):  pnpm --filter @appointly/database exec tsx prisma/seed-mock.ts --dry-run
 * TEMİZLE (SİL):       pnpm --filter @appointly/database exec tsx prisma/seed-mock.ts --clean
 *
 * Kalıcı silmek için: bu dosyayı sil + bir kez --clean çalıştır.
 *
 * DİKKAT: DATABASE_URL hangi veritabanına bakıyorsa oraya yazar (canlı olabilir).
 */
import 'dotenv/config';
import { PrismaClient, UserRole, SubscriptionPlan, SubscriptionStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const MOCK_SLUG_PREFIX = 'mock-';
const MOCK_EMAIL_DOMAIN = '@randvy.test';

// ─── Şehir / ilçe / yaklaşık merkez koordinat ────────────────────────────────
const CITIES = [
  { city: 'İstanbul',   district: 'Kadıköy',    lat: 40.9907, lng: 29.0300 },
  { city: 'Ankara',     district: 'Çankaya',    lat: 39.9080, lng: 32.8620 },
  { city: 'İzmir',      district: 'Konak',      lat: 38.4180, lng: 27.1290 },
  { city: 'Bursa',      district: 'Nilüfer',    lat: 40.2130, lng: 28.9840 },
  { city: 'Antalya',    district: 'Muratpaşa',  lat: 36.8850, lng: 30.7050 },
  { city: 'Adana',      district: 'Seyhan',     lat: 37.0000, lng: 35.3210 },
  { city: 'Konya',      district: 'Selçuklu',   lat: 37.9160, lng: 32.4930 },
  { city: 'Gaziantep',  district: 'Şahinbey',   lat: 37.0590, lng: 37.3820 },
  { city: 'Eskişehir',  district: 'Tepebaşı',   lat: 39.7790, lng: 30.5090 },
  { city: 'Trabzon',    district: 'Ortahisar',  lat: 41.0050, lng: 39.7260 },
] as const;

// ─── Kategoriler + kategoriye uygun hizmetler ────────────────────────────────
const CATEGORIES = [
  { name: 'Kuaför',            slug: 'kuafor',            sortOrder: 1,
    services: [['Saç Kesimi', 30, 250], ['Fön', 30, 200], ['Saç Boyama', 90, 800], ['Röfle', 120, 1200]] },
  { name: 'Güzellik Merkezi',  slug: 'guzellik-merkezi',  sortOrder: 2,
    services: [['Cilt Bakımı', 60, 700], ['Ağda', 45, 400], ['Kaş Dizaynı', 20, 150], ['Makyaj', 60, 900]] },
  { name: 'Masaj & Spa',       slug: 'masaj-spa',         sortOrder: 3,
    services: [['İsveç Masajı', 60, 1000], ['Aromaterapi', 60, 1100], ['Sıcak Taş Masajı', 75, 1300], ['Refleksoloji', 45, 800]] },
  { name: 'Tırnak Salonu',     slug: 'tirnak-bakimi',     sortOrder: 4,
    services: [['Manikür', 40, 350], ['Pedikür', 50, 450], ['Kalıcı Oje', 60, 550], ['Protez Tırnak', 90, 900]] },
  { name: 'Berber',            slug: 'erkek-berberi',     sortOrder: 5,
    services: [['Saç Kesimi', 30, 200], ['Sakal Tıraşı', 20, 150], ['Saç + Sakal', 45, 300], ['Cilt Bakımı', 30, 250]] },
  { name: 'Dişçi',             slug: 'disci',             sortOrder: 6,
    services: [['Diş Kontrolü', 30, 400], ['Diş Temizliği', 45, 900], ['Dolgu', 60, 1200], ['Diş Beyazlatma', 60, 3500]] },
  { name: 'Kişisel Antrenör',  slug: 'kisiselantrenor',   sortOrder: 7,
    services: [['Birebir Antrenman', 60, 600], ['Fitness Programı', 45, 500], ['Beslenme Danışmanlığı', 45, 700]] },
] as const;

const NAME_PREFIXES = ['Elit', 'Star', 'Prestij', 'Vip', 'Moda', 'Lux', 'Royal', 'Bella', 'Nova', 'Trend', 'Altın', 'Zarif'];
const STAFF_FIRST = ['Ayşe', 'Mehmet', 'Zeynep', 'Ahmet', 'Elif', 'Mustafa', 'Fatma', 'Emre', 'Deniz', 'Can', 'Selin', 'Burak'];
const STAFF_LAST = ['Yılmaz', 'Demir', 'Kaya', 'Şahin', 'Çelik', 'Aydın', 'Öztürk', 'Arslan', 'Doğan', 'Kılıç'];
const STAFF_COLORS = ['#6C47FF', '#F97316', '#10B981', '#0EA5E9', '#EF4444', '#A855F7'];

const WEEKDAY_HOURS = [
  { dayOfWeek: 0, openTime: '10:00', closeTime: '16:00', isClosed: true },
  { dayOfWeek: 1, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 2, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 3, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 4, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 5, openTime: '09:00', closeTime: '20:00', isClosed: false },
  { dayOfWeek: 6, openTime: '09:00', closeTime: '18:00', isClosed: false },
];

const TOTAL = 100;
const PER_CITY = TOTAL / CITIES.length; // 10

// Deterministik "rastgele" — Math.random KULLANMA (tekrar üretilebilir olsun).
function pick<T>(arr: readonly T[], i: number): T {
  return arr[i % arr.length];
}
function jitter(base: number, i: number, spread = 0.05): number {
  // -spread..+spread aralığında deterministik sapma
  const f = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1; // 0..1
  return Number((base + (f - 0.5) * 2 * spread).toFixed(6));
}

async function ensureCategories() {
  for (const c of CATEGORIES) {
    await prisma.businessCategory.upsert({
      where: { slug: c.slug },
      update: { name: c.name, sortOrder: c.sortOrder, isActive: true },
      create: { name: c.name, slug: c.slug, sortOrder: c.sortOrder, isActive: true },
    });
  }
}

async function seedOne(i: number, passwordHash: string, dryRun: boolean) {
  const cityIdx = Math.floor((i - 1) / PER_CITY);
  const loc = CITIES[cityIdx];
  const cat = pick(CATEGORIES, i - 1);
  const namePrefix = pick(NAME_PREFIXES, i);
  const citySlug = loc.city
    .toLowerCase()
    .replace(/ı/g, 'i').replace(/İ/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c')
    .replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ğ/g, 'g').replace(/[^a-z]/g, '');

  const slug = `${MOCK_SLUG_PREFIX}${cat.slug}-${citySlug}-${i}`;
  const name = `${namePrefix} ${cat.name} ${loc.district}`;
  const ownerEmail = `mock-owner-${i}${MOCK_EMAIL_DOMAIN}`;
  const ownerPhone = `+905${String(400000000 + i).padStart(9, '0')}`;
  const bizPhone = `+902${String(120000000 + i).padStart(9, '0')}`;
  const avgRating = Number((3.6 + ((i * 7) % 14) / 10).toFixed(1)); // 3.6..4.9
  const reviewCount = 5 + ((i * 13) % 195);

  if (dryRun) {
    return { slug, name, city: loc.city, district: loc.district, category: cat.name, ownerEmail };
  }

  const owner = await prisma.user.upsert({
    where: { email: ownerEmail },
    update: { passwordHash, role: UserRole.BUSINESS_OWNER, isVerified: true, isActive: true, phone: ownerPhone },
    create: {
      email: ownerEmail, passwordHash, firstName: 'Mock', lastName: `Sahip ${i}`,
      phone: ownerPhone, role: UserRole.BUSINESS_OWNER, isVerified: true,
    },
  });

  const business = await prisma.business.upsert({
    where: { slug },
    update: {
      name, categoryId: (await prisma.businessCategory.findUniqueOrThrow({ where: { slug: cat.slug } })).id,
      phone: bizPhone, isActive: true, isApproved: true, isVerified: true,
      avgRating, reviewCount, autoConfirmAppointments: true, ownerId: owner.id,
      description: `${loc.district} bölgesinde ${cat.name.toLowerCase()} hizmeti (demo).`,
    },
    create: {
      ownerId: owner.id, name, slug,
      categoryId: (await prisma.businessCategory.findUniqueOrThrow({ where: { slug: cat.slug } })).id,
      phone: bizPhone, isActive: true, isApproved: true, isVerified: true,
      avgRating, reviewCount, autoConfirmAppointments: true,
      description: `${loc.district} bölgesinde ${cat.name.toLowerCase()} hizmeti (demo).`,
    },
  });

  await prisma.businessAddress.upsert({
    where: { businessId: business.id },
    update: {
      street: `${loc.district} Cad. No:${(i % 90) + 1}`, city: loc.city, district: loc.district,
      country: 'TR', latitude: jitter(loc.lat, i), longitude: jitter(loc.lng, i + 500),
    },
    create: {
      businessId: business.id, street: `${loc.district} Cad. No:${(i % 90) + 1}`,
      city: loc.city, district: loc.district, country: 'TR',
      latitude: jitter(loc.lat, i), longitude: jitter(loc.lng, i + 500),
    },
  });

  for (const h of WEEKDAY_HOURS) {
    await prisma.businessHour.upsert({
      where: { businessId_dayOfWeek: { businessId: business.id, dayOfWeek: h.dayOfWeek } },
      update: { openTime: h.openTime, closeTime: h.closeTime, isClosed: h.isClosed },
      create: { businessId: business.id, ...h },
    });
  }

  // Tekrar çalıştırmada mükerrer olmasın → mevcut mock hizmet/personeli sıfırla
  await prisma.service.deleteMany({ where: { businessId: business.id } });
  await prisma.staff.deleteMany({ where: { businessId: business.id } });

  const services = [];
  for (const [sName, dur, price] of cat.services) {
    services.push(await prisma.service.create({
      data: { businessId: business.id, name: sName as string, durationMinutes: dur as number, price: price as number },
    }));
  }

  const staffCount = 2 + (i % 2); // 2 veya 3
  const staffMembers = [];
  for (let s = 0; s < staffCount; s++) {
    staffMembers.push(await prisma.staff.create({
      data: {
        businessId: business.id,
        firstName: pick(STAFF_FIRST, i + s),
        lastName: pick(STAFF_LAST, i * 2 + s),
        color: pick(STAFF_COLORS, i + s),
      },
    }));
  }
  for (const m of staffMembers) {
    for (const svc of services) {
      await prisma.staffService.create({ data: { staffId: m.id, serviceId: svc.id } });
    }
  }

  const now = new Date();
  const endDate = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
  await prisma.subscription.upsert({
    where: { businessId: business.id },
    update: { status: SubscriptionStatus.ACTIVE, plan: SubscriptionPlan.ANNUAL, startDate: now, endDate, price: 3999, isRecurring: false, cancelledAt: null },
    create: { businessId: business.id, status: SubscriptionStatus.ACTIVE, plan: SubscriptionPlan.ANNUAL, startDate: now, endDate, price: 3999, isRecurring: false },
  });

  return { slug, name, city: loc.city, district: loc.district, category: cat.name, ownerEmail };
}

async function clean() {
  console.log('🧹 Mock veriler siliniyor...');
  // Randevular business'a cascade DEĞİL → önce onları temizle (varsa).
  const appts = await prisma.appointment.deleteMany({ where: { business: { slug: { startsWith: MOCK_SLUG_PREFIX } } } });
  const biz = await prisma.business.deleteMany({ where: { slug: { startsWith: MOCK_SLUG_PREFIX } } }); // address/hours/services/staff/subscription/reviews cascade
  const owners = await prisma.user.deleteMany({ where: { email: { endsWith: MOCK_EMAIL_DOMAIN } } });
  console.log(`✓ Silindi — işletme: ${biz.count}, sahip: ${owners.count}, randevu: ${appts.count}`);
}

async function seed(dryRun: boolean) {
  console.log(dryRun ? '🔍 DRY-RUN (DB\'ye yazılmayacak)...' : '🌱 Mock seed başlıyor...');
  if (!dryRun) await ensureCategories();

  const passwordHash = dryRun ? '' : await bcrypt.hash('Mock123!', 10);
  const perCityCount: Record<string, number> = {};
  const perCatCount: Record<string, number> = {};

  for (let i = 1; i <= TOTAL; i++) {
    const r = await seedOne(i, passwordHash, dryRun);
    perCityCount[r.city] = (perCityCount[r.city] ?? 0) + 1;
    perCatCount[r.category] = (perCatCount[r.category] ?? 0) + 1;
    if (!dryRun && i % 10 === 0) console.log(`  ...${i}/${TOTAL}`);
  }

  console.log(`\n✅ ${TOTAL} işletme ${dryRun ? '(dry-run) hazırlandı' : 'eklendi'}.`);
  console.log('Şehir dağılımı:', perCityCount);
  console.log('Kategori dağılımı:', perCatCount);
  if (!dryRun) {
    console.log(`\nTemizlemek için: tsx prisma/seed-mock.ts --clean`);
    console.log(`Sahip girişleri: mock-owner-<1..${TOTAL}>@randvy.test / şifre: Mock123!`);
  }
}

async function main() {
  const arg = process.argv[2];
  if (arg === '--clean') {
    await clean();
  } else {
    await seed(arg === '--dry-run');
  }
}

main()
  .catch((e) => {
    console.error('Mock seed hatası:', e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
