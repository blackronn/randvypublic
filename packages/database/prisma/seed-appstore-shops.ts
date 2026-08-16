/**
 * App Store screenshot seed.
 *
 * Adds a small, polished demo set around Kadikoy/Moda for mobile screenshots.
 * All records are marked with:
 *   - business slug prefix: "appstore-"
 *   - owner e-mail domain: "@randvy.test"
 *
 * Run:
 *   DATABASE_URL="..." pnpm --filter @appointly/database exec tsx prisma/seed-appstore-shops.ts
 *
 * Clean:
 *   DATABASE_URL="..." pnpm --filter @appointly/database exec tsx prisma/seed-appstore-shops.ts --clean
 */
import 'dotenv/config';
import { PrismaClient, SubscriptionPlan, SubscriptionStatus, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const SLUG_PREFIX = 'appstore-';
const EMAIL_DOMAIN = '@randvy.test';
const CENTER = { lat: 40.9903, lng: 29.0290 };

const WEEK_HOURS = [
  { dayOfWeek: 0, openTime: '10:00', closeTime: '17:00', isClosed: false },
  { dayOfWeek: 1, openTime: '09:00', closeTime: '20:00', isClosed: false },
  { dayOfWeek: 2, openTime: '09:00', closeTime: '20:00', isClosed: false },
  { dayOfWeek: 3, openTime: '09:00', closeTime: '20:00', isClosed: false },
  { dayOfWeek: 4, openTime: '09:00', closeTime: '20:00', isClosed: false },
  { dayOfWeek: 5, openTime: '09:00', closeTime: '21:00', isClosed: false },
  { dayOfWeek: 6, openTime: '09:00', closeTime: '19:00', isClosed: false },
];

const SHOPS = [
  {
    slug: 'appstore-moda-hair-studio',
    name: 'Moda Saç Atölyesi',
    category: { name: 'Kuafor', slug: 'kuafor', sortOrder: 1 },
    phone: '+902161110101',
    street: 'Moda Caddesi No:18',
    lat: CENTER.lat + 0.0004,
    lng: CENTER.lng - 0.0003,
    rating: 4.9,
    reviews: 184,
    photoUrl: 'https://images.pexels.com/photos/7755513/pexels-photo-7755513.jpeg?auto=compress&cs=tinysrgb&w=1200',
    description: 'Moda merkezinde modern sac tasarimi, boya ve bakim randevulari.',
    services: [
      ['Sac Kesimi', 35, 420],
      ['Fon', 30, 280],
      ['Sac Boyama', 100, 1450],
      ['Keratin Bakimi', 90, 1250],
    ],
    staff: [['Selin', 'Aydin'], ['Deniz', 'Kaya'], ['Ece', 'Demir']],
  },
  {
    slug: 'appstore-kadikoy-nail-bar',
    name: 'Kadıköy Tırnak Stüdyosu',
    category: { name: 'Tirnak Salonu', slug: 'tirnak-bakimi', sortOrder: 4 },
    phone: '+902161110102',
    street: 'Sakiz Sokak No:7',
    lat: CENTER.lat - 0.0005,
    lng: CENTER.lng + 0.0006,
    rating: 4.8,
    reviews: 126,
    photoUrl: 'https://images.pexels.com/photos/7446914/pexels-photo-7446914.jpeg?auto=compress&cs=tinysrgb&w=1200',
    description: 'Hijyenik, hizli ve renkli tirnak bakimi deneyimi.',
    services: [
      ['Manikur', 40, 390],
      ['Pedikur', 50, 520],
      ['Kalici Oje', 60, 690],
      ['Protez Tirnak', 95, 1200],
    ],
    staff: [['Mina', 'Yilmaz'], ['Yagmur', 'Celik']],
  },
  {
    slug: 'appstore-nova-beauty-kadikoy',
    name: 'Nova Güzellik Kadıköy',
    category: { name: 'Guzellik Merkezi', slug: 'guzellik-merkezi', sortOrder: 2 },
    phone: '+902161110103',
    street: 'Bahariye Caddesi No:42',
    lat: CENTER.lat + 0.0009,
    lng: CENTER.lng + 0.0007,
    rating: 4.7,
    reviews: 211,
    photoUrl: 'https://images.pexels.com/photos/3997989/pexels-photo-3997989.jpeg?auto=compress&cs=tinysrgb&w=1200',
    description: 'Cilt bakimi, kas tasarimi ve profesyonel makyaj hizmetleri.',
    services: [
      ['Cilt Bakimi', 70, 950],
      ['Kas Dizayni', 25, 280],
      ['Ipek Kirpik', 90, 1250],
      ['Profesyonel Makyaj', 60, 1600],
    ],
    staff: [['Zeynep', 'Sahin'], ['Elif', 'Arslan'], ['Buse', 'Kilic']],
  },
  {
    slug: 'appstore-atelier-barber',
    name: 'Atölye Berber',
    category: { name: 'Berber', slug: 'erkek-berberi', sortOrder: 5 },
    phone: '+902161110104',
    street: 'Muvakkithane Caddesi No:11',
    lat: CENTER.lat - 0.0008,
    lng: CENTER.lng - 0.0008,
    rating: 4.9,
    reviews: 98,
    photoUrl: 'https://images.pexels.com/photos/3998414/pexels-photo-3998414.jpeg?auto=compress&cs=tinysrgb&w=1200',
    description: 'Klasik berberlik ile modern stil danismanligini bir araya getirir.',
    services: [
      ['Sac Kesimi', 30, 360],
      ['Sakal Sekillendirme', 25, 260],
      ['Sac + Sakal', 50, 540],
      ['Cilt Bakimi', 35, 420],
    ],
    staff: [['Mert', 'Ozturk'], ['Can', 'Dogan']],
  },
  {
    slug: 'appstore-sera-spa-moda',
    name: 'Sera Spa Moda',
    category: { name: 'Masaj & Spa', slug: 'masaj-spa', sortOrder: 3 },
    phone: '+902161110105',
    street: 'Caferaga Mah. Ferit Tek Sokak No:5',
    lat: CENTER.lat + 0.0011,
    lng: CENTER.lng - 0.0009,
    rating: 4.8,
    reviews: 143,
    photoUrl: 'https://images.pexels.com/photos/3865792/pexels-photo-3865792.jpeg?auto=compress&cs=tinysrgb&w=1200',
    description: 'Sakin bir Moda sokaginda masaj, spa ve dinlenme seanslari.',
    services: [
      ['Aromaterapi Masaji', 60, 1300],
      ['Isvec Masaji', 60, 1200],
      ['Sicak Tas Masaji', 75, 1550],
      ['Refleksoloji', 45, 900],
    ],
    staff: [['Melis', 'Acar'], ['Defne', 'Polat']],
  },
];

const COLORS = ['#0EA5E9', '#10B981', '#F97316', '#A855F7', '#EF4444'];

async function ensureCategory(shop: (typeof SHOPS)[number]) {
  return prisma.businessCategory.upsert({
    where: { slug: shop.category.slug },
    update: { name: shop.category.name, sortOrder: shop.category.sortOrder, isActive: true },
    create: { ...shop.category, isActive: true },
  });
}

async function clean() {
  const appointments = await prisma.appointment.deleteMany({
    where: { business: { slug: { startsWith: SLUG_PREFIX } } },
  });
  const businesses = await prisma.business.deleteMany({
    where: { slug: { startsWith: SLUG_PREFIX } },
  });
  const users = await prisma.user.deleteMany({
    where: { email: { endsWith: EMAIL_DOMAIN } },
  });
  console.log(`Cleaned appstore seed: businesses=${businesses.count}, users=${users.count}, appointments=${appointments.count}`);
}

async function seed() {
  const passwordHash = await bcrypt.hash('Appstore123!', 10);

  for (let index = 0; index < SHOPS.length; index += 1) {
    const shop = SHOPS[index];
    const category = await ensureCategory(shop);
    const owner = await prisma.user.upsert({
      where: { email: `${shop.slug}${EMAIL_DOMAIN}` },
      update: {
        passwordHash,
        role: UserRole.BUSINESS_OWNER,
        isVerified: true,
        isActive: true,
      },
      create: {
        email: `${shop.slug}${EMAIL_DOMAIN}`,
        passwordHash,
        firstName: 'Appstore',
        lastName: `Owner ${index + 1}`,
        phone: `+90555000${String(index + 1).padStart(4, '0')}`,
        role: UserRole.BUSINESS_OWNER,
        isVerified: true,
      },
    });

    const business = await prisma.business.upsert({
      where: { slug: shop.slug },
      update: {
        ownerId: owner.id,
        name: shop.name,
        categoryId: category.id,
        phone: shop.phone,
        avatarUrl: shop.photoUrl,
        coverUrl: shop.photoUrl,
        description: shop.description,
        isActive: true,
        isApproved: true,
        isVerified: true,
        avgRating: shop.rating,
        reviewCount: shop.reviews,
        autoConfirmAppointments: true,
      },
      create: {
        ownerId: owner.id,
        slug: shop.slug,
        name: shop.name,
        categoryId: category.id,
        phone: shop.phone,
        avatarUrl: shop.photoUrl,
        coverUrl: shop.photoUrl,
        description: shop.description,
        isActive: true,
        isApproved: true,
        isVerified: true,
        avgRating: shop.rating,
        reviewCount: shop.reviews,
        autoConfirmAppointments: true,
      },
    });

    await prisma.businessAddress.upsert({
      where: { businessId: business.id },
      update: {
        street: shop.street,
        city: 'Istanbul',
        district: 'Kadikoy',
        country: 'TR',
        latitude: shop.lat,
        longitude: shop.lng,
      },
      create: {
        businessId: business.id,
        street: shop.street,
        city: 'Istanbul',
        district: 'Kadikoy',
        country: 'TR',
        latitude: shop.lat,
        longitude: shop.lng,
      },
    });

    for (const hours of WEEK_HOURS) {
      await prisma.businessHour.upsert({
        where: { businessId_dayOfWeek: { businessId: business.id, dayOfWeek: hours.dayOfWeek } },
        update: hours,
        create: { businessId: business.id, ...hours },
      });
    }

    await prisma.service.deleteMany({ where: { businessId: business.id } });
    await prisma.staff.deleteMany({ where: { businessId: business.id } });
    await prisma.businessImage.deleteMany({ where: { businessId: business.id } });

    await prisma.businessImage.create({
      data: {
        businessId: business.id,
        url: shop.photoUrl,
        sortOrder: 0,
      },
    });

    const services = [];
    for (const [name, durationMinutes, price] of shop.services) {
      services.push(await prisma.service.create({
        data: {
          businessId: business.id,
          name: String(name),
          durationMinutes: Number(durationMinutes),
          price: Number(price),
        },
      }));
    }

    for (let staffIndex = 0; staffIndex < shop.staff.length; staffIndex += 1) {
      const [firstName, lastName] = shop.staff[staffIndex];
      const staff = await prisma.staff.create({
        data: {
          businessId: business.id,
          firstName,
          lastName,
          color: COLORS[(index + staffIndex) % COLORS.length],
          autoConfirmAppointments: true,
        },
      });
      for (const service of services) {
        await prisma.staffService.create({ data: { staffId: staff.id, serviceId: service.id } });
      }
    }

    const now = new Date();
    await prisma.subscription.upsert({
      where: { businessId: business.id },
      update: {
        status: SubscriptionStatus.ACTIVE,
        plan: SubscriptionPlan.ANNUAL,
        startDate: now,
        endDate: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
        price: 3999,
        isRecurring: false,
        cancelledAt: null,
      },
      create: {
        businessId: business.id,
        status: SubscriptionStatus.ACTIVE,
        plan: SubscriptionPlan.ANNUAL,
        startDate: now,
        endDate: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
        price: 3999,
        isRecurring: false,
      },
    });

    console.log(`Seeded ${shop.name} (${shop.slug})`);
  }
}

async function main() {
  if (process.argv.includes('--clean')) {
    await clean();
  } else {
    await seed();
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
