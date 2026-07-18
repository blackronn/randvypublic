import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const SALT_ROUNDS = 12;
const OWNER_PASSWORD = 'Test123!';

async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

const CATEGORIES = [
  { name: 'Kuaför', slug: 'kuafor', sortOrder: 1 },
  { name: 'Güzellik Merkezi', slug: 'guzellik-merkezi', sortOrder: 2 },
  { name: 'Masaj & Spa', slug: 'masaj-spa', sortOrder: 3 },
  { name: 'Tırnak Salonu', slug: 'tirnak-bakimi', sortOrder: 4 },
  { name: 'Berber', slug: 'erkek-berberi', sortOrder: 5 },
] as const;

const WEEKDAY_HOURS = [
  { dayOfWeek: 0, openTime: '10:00', closeTime: '16:00', isClosed: true },
  { dayOfWeek: 1, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 2, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 3, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 4, openTime: '09:00', closeTime: '19:00', isClosed: false },
  { dayOfWeek: 5, openTime: '09:00', closeTime: '20:00', isClosed: false },
  { dayOfWeek: 6, openTime: '09:00', closeTime: '18:00', isClosed: false },
] as const;

type ServiceDef = {
  name: string;
  description: string;
  durationMinutes: number;
  price: number;
};

type StaffDef = {
  firstName: string;
  lastName: string;
  bio: string;
};

type BusinessSeed = {
  slug: string;
  name: string;
  description: string;
  categorySlug: (typeof CATEGORIES)[number]['slug'];
  phone: string;
  email: string;
  avgRating: number;
  reviewCount: number;
  address: {
    street: string;
    district: string;
    latitude: number;
    longitude: number;
    postalCode: string;
  };
  owner: {
    email: string;
    firstName: string;
    lastName: string;
    phone: string;
  };
  services: ServiceDef[];
  staff: StaffDef[];
};

const BUSINESSES: BusinessSeed[] = [
  {
    slug: 'ahmet-kuafor-kadikoy',
    name: 'Ahmet Kuaför Kadıköy',
    description: 'Kadıköy merkezde modern kuaför ve bakım hizmetleri.',
    categorySlug: 'kuafor',
    phone: '+902161234567',
    email: 'info@ahmetkuafor.com',
    avgRating: 4.8,
    reviewCount: 124,
    address: {
      street: 'Caferağa Mah. Moda Cad. No: 12',
      district: 'Kadıköy',
      latitude: 40.9883,
      longitude: 29.0233,
      postalCode: '34710',
    },
    owner: {
      email: 'isletme@test.com',
      firstName: 'Mehmet',
      lastName: 'Kaya',
      phone: '+905559998877',
    },
    services: [
      { name: 'Saç Kesimi', description: 'Klasik veya modern saç kesimi', durationMinutes: 30, price: 350 },
      { name: 'Sakal Tıraşı', description: 'Ustura ve makine ile sakal', durationMinutes: 20, price: 200 },
      { name: 'Saç + Sakal Paket', description: 'Kombine bakım', durationMinutes: 45, price: 500 },
    ],
    staff: [
      { firstName: 'Ahmet', lastName: 'Demir', bio: '10 yıllık deneyimli kuaför' },
      { firstName: 'Can', lastName: 'Öztürk', bio: 'Saç ve sakal stilist' },
    ],
  },
  {
    slug: 'stil-kuafor-besiktas',
    name: 'Stil Kuaför Beşiktaş',
    description: 'Beşiktaş’ta kadın ve erkek saç tasarımı.',
    categorySlug: 'kuafor',
    phone: '+902122555100',
    email: 'info@stilkuafor.com',
    avgRating: 4.6,
    reviewCount: 89,
    address: {
      street: 'Abbasağa Mah. Şair Nedim Cad. No: 8',
      district: 'Beşiktaş',
      latitude: 41.0422,
      longitude: 29.0083,
      postalCode: '34353',
    },
    owner: {
      email: 'stil.kuafor@test.com',
      firstName: 'Selin',
      lastName: 'Arslan',
      phone: '+905551110001',
    },
    services: [
      { name: 'Saç Kesimi', description: 'Yıkama dahil kesim', durationMinutes: 35, price: 400 },
      { name: 'Fön & Şekillendirme', description: 'Profesyonel fön', durationMinutes: 40, price: 450 },
      { name: 'Saç Boyama', description: 'Tek renk boya', durationMinutes: 90, price: 1200 },
    ],
    staff: [
      { firstName: 'Selin', lastName: 'Arslan', bio: 'Renk uzmanı' },
      { firstName: 'Deniz', lastName: 'Koç', bio: 'Kesim ve fön' },
    ],
  },
  {
    slug: 'moda-sac-studio-sisli',
    name: 'Moda Saç Studio',
    description: 'Şişli’de premium saç bakım ve balayaj.',
    categorySlug: 'kuafor',
    phone: '+902123334455',
    email: 'hello@modasacstudio.com',
    avgRating: 4.9,
    reviewCount: 210,
    address: {
      street: 'Halaskargazi Cad. No: 142',
      district: 'Şişli',
      latitude: 41.0602,
      longitude: 28.9877,
      postalCode: '34371',
    },
    owner: {
      email: 'moda.sac@test.com',
      firstName: 'Elif',
      lastName: 'Yıldız',
      phone: '+905551110002',
    },
    services: [
      { name: 'Saç Kesimi', description: 'Danışmanlık dahil', durationMinutes: 40, price: 500 },
      { name: 'Balayaj', description: 'Doğal ışıltı', durationMinutes: 120, price: 2500 },
      { name: 'Keratin Bakım', description: 'Yumuşatıcı bakım', durationMinutes: 90, price: 1800 },
    ],
    staff: [
      { firstName: 'Elif', lastName: 'Yıldız', bio: 'Balayaj uzmanı' },
      { firstName: 'Merve', lastName: 'Ak', bio: 'Keratin terapisti' },
    ],
  },
  {
    slug: 'glow-guzellik-nisantasi',
    name: 'Glow Güzellik Nişantaşı',
    description: 'Cilt bakımı, makyaj ve lazer epilasyon.',
    categorySlug: 'guzellik-merkezi',
    phone: '+902122960011',
    email: 'info@glowguzellik.com',
    avgRating: 4.7,
    reviewCount: 156,
    address: {
      street: 'Teşvikiye Mah. Abdi İpekçi Cad. No: 45',
      district: 'Şişli',
      latitude: 41.0526,
      longitude: 28.9944,
      postalCode: '34365',
    },
    owner: {
      email: 'glow.guzellik@test.com',
      firstName: 'Zeynep',
      lastName: 'Aydın',
      phone: '+905551110003',
    },
    services: [
      { name: 'Cilt Bakımı', description: 'Derin temizlik ve nem', durationMinutes: 60, price: 800 },
      { name: 'Profesyonel Makyaj', description: 'Özel gün makyajı', durationMinutes: 45, price: 950 },
      { name: 'Kaş Tasarım', description: 'Şekillendirme ve boya', durationMinutes: 30, price: 350 },
    ],
    staff: [
      { firstName: 'Zeynep', lastName: 'Aydın', bio: 'Cilt bakım uzmanı' },
      { firstName: 'Burcu', lastName: 'Tan', bio: 'Makyaj artisti' },
    ],
  },
  {
    slug: 'elit-cilt-atakoy',
    name: 'Elit Cilt Bakım Ataköy',
    description: 'Medikal cilt bakım ve anti-aging uygulamalar.',
    categorySlug: 'guzellik-merkezi',
    phone: '+902124660022',
    email: 'randevu@elitcilt.com',
    avgRating: 4.5,
    reviewCount: 72,
    address: {
      street: 'Ataköy 7-8-9-10 Kısım Mah. Çobançeşme Yolu',
      district: 'Bakırköy',
      latitude: 40.976,
      longitude: 28.865,
      postalCode: '34158',
    },
    owner: {
      email: 'elit.cilt@test.com',
      firstName: 'Aylin',
      lastName: 'Şahin',
      phone: '+905551110004',
    },
    services: [
      { name: 'Hydrafacial', description: 'Nem ve parlaklık', durationMinutes: 50, price: 1100 },
      { name: 'Peeling', description: 'Hafif kimyasal peeling', durationMinutes: 40, price: 750 },
      { name: 'Kirpik Lifting', description: 'Kalıcı kıvrım', durationMinutes: 55, price: 900 },
    ],
    staff: [
      { firstName: 'Aylin', lastName: 'Şahin', bio: 'Estetisyen' },
      { firstName: 'Gamze', lastName: 'Er', bio: 'Kirpik uzmanı' },
    ],
  },
  {
    slug: 'panora-guzellik-bakirkoy',
    name: 'Panora Güzellik',
    description: 'Bakırköy’de komple güzellik ve bakım merkezi.',
    categorySlug: 'guzellik-merkezi',
    phone: '+902125550033',
    email: 'info@panoraguzellik.com',
    avgRating: 4.4,
    reviewCount: 98,
    address: {
      street: 'İncirli Cad. No: 78',
      district: 'Bakırköy',
      latitude: 40.978,
      longitude: 28.872,
      postalCode: '34147',
    },
    owner: {
      email: 'panora.guzellik@test.com',
      firstName: 'Derya',
      lastName: 'Kurt',
      phone: '+905551110005',
    },
    services: [
      { name: 'Yüz Bakımı', description: 'Klasik bakım', durationMinutes: 50, price: 650 },
      { name: 'Ağda - Tüm Yüz', description: 'Hassas cilt uyumlu', durationMinutes: 25, price: 280 },
      { name: 'Kalıcı Oje', description: 'El bakımı dahil', durationMinutes: 45, price: 420 },
    ],
    staff: [
      { firstName: 'Derya', lastName: 'Kurt', bio: 'Salon yöneticisi' },
      { firstName: 'Ece', lastName: 'Polat', bio: 'Bakım uzmanı' },
    ],
  },
  {
    slug: 'zen-spa-levent',
    name: 'Zen Spa Levent',
    description: 'Şehir stresine karşı masaj ve spa ritüelleri.',
    categorySlug: 'masaj-spa',
    phone: '+902123550044',
    email: 'info@zenspa.com',
    avgRating: 4.9,
    reviewCount: 187,
    address: {
      street: 'Levent Mah. Büyükdere Cad. No: 201',
      district: 'Beşiktaş',
      latitude: 41.0819,
      longitude: 29.011,
      postalCode: '34394',
    },
    owner: {
      email: 'zen.spa@test.com',
      firstName: 'Oğuz',
      lastName: 'Tekin',
      phone: '+905551110006',
    },
    services: [
      { name: 'İsveç Masajı', description: '60 dk rahatlama', durationMinutes: 60, price: 900 },
      { name: 'Aromaterapi', description: 'Esansiyel yağlarla', durationMinutes: 75, price: 1100 },
      { name: 'Hamam & Kese', description: 'Geleneksel ritüel', durationMinutes: 90, price: 1300 },
    ],
    staff: [
      { firstName: 'Oğuz', lastName: 'Tekin', bio: 'Spa yöneticisi' },
      { firstName: 'Serkan', lastName: 'Bulut', bio: 'Terapist' },
    ],
  },
  {
    slug: 'hammam-relax-tuzla',
    name: 'Hammam & Relax Tuzla',
    description: 'Tuzla’da hamam, sauna ve masaj.',
    categorySlug: 'masaj-spa',
    phone: '+02164560055',
    email: 'info@hammamrelax.com',
    avgRating: 4.3,
    reviewCount: 64,
    address: {
      street: 'Postane Mah. Tersane Cad. No: 5',
      district: 'Tuzla',
      latitude: 40.8167,
      longitude: 29.3,
      postalCode: '34940',
    },
    owner: {
      email: 'hammam.tuzla@test.com',
      firstName: 'Hakan',
      lastName: 'Öz',
      phone: '+905551110007',
    },
    services: [
      { name: 'Klasik Masaj', description: '45 dk', durationMinutes: 45, price: 600 },
      { name: 'Sauna + Masaj', description: 'Paket seans', durationMinutes: 80, price: 950 },
      { name: 'Ayak Masajı', description: 'Refleksoloji', durationMinutes: 30, price: 400 },
    ],
    staff: [
      { firstName: 'Hakan', lastName: 'Öz', bio: 'Hamam işletmecisi' },
      { firstName: 'Murat', lastName: 'Güler', bio: 'Masör' },
    ],
  },
  {
    slug: 'aroma-masaj-umraniye',
    name: 'Aroma Masaj Ümraniye',
    description: 'Ümraniye’de sporcu ve gevşeme masajı.',
    categorySlug: 'masaj-spa',
    phone: '+02166330066',
    email: 'randevu@aromamasaj.com',
    avgRating: 4.6,
    reviewCount: 41,
    address: {
      street: 'Atatürk Mah. Alemdağ Cad. No: 220',
      district: 'Ümraniye',
      latitude: 41.0256,
      longitude: 29.0969,
      postalCode: '34764',
    },
    owner: {
      email: 'aroma.masaj@test.com',
      firstName: 'Kemal',
      lastName: 'Yavuz',
      phone: '+905551110008',
    },
    services: [
      { name: 'Spor Masajı', description: 'Kas gevşetme', durationMinutes: 50, price: 750 },
      { name: 'Sıcak Taş Masajı', description: 'Derin ısı', durationMinutes: 70, price: 1000 },
      { name: 'Çift Masajı', description: 'İki kişilik seans', durationMinutes: 60, price: 1600 },
    ],
    staff: [
      { firstName: 'Kemal', lastName: 'Yavuz', bio: 'Sertifikalı masör' },
      { firstName: 'Ali', lastName: 'Çetin', bio: 'Terapist' },
    ],
  },
  {
    slug: 'nails-istanbul-kadikoy',
    name: 'Nails İstanbul',
    description: 'Kadıköy’de manikür, pedikür ve nail art.',
    categorySlug: 'tirnak-bakimi',
    phone: '+902163440077',
    email: 'hello@nailsistanbul.com',
    avgRating: 4.8,
    reviewCount: 143,
    address: {
      street: 'Bahariye Cad. No: 56',
      district: 'Kadıköy',
      latitude: 40.9905,
      longitude: 29.0272,
      postalCode: '34722',
    },
    owner: {
      email: 'nails.kadikoy@test.com',
      firstName: 'Seda',
      lastName: 'Kılıç',
      phone: '+905551110009',
    },
    services: [
      { name: 'Manikür', description: 'Klasik bakım', durationMinutes: 40, price: 350 },
      { name: 'Pedikür', description: 'Ayak bakımı', durationMinutes: 50, price: 420 },
      { name: 'Nail Art', description: 'Özel tasarım', durationMinutes: 60, price: 550 },
    ],
    staff: [
      { firstName: 'Seda', lastName: 'Kılıç', bio: 'Nail artist' },
      { firstName: 'İrem', lastName: 'Doğan', bio: 'Manikür uzmanı' },
    ],
  },
  {
    slug: 'luxe-tirnak-moda',
    name: 'Luxe Tırnak Moda',
    description: 'Moda’da jel tırnak ve kalıcı oje.',
    categorySlug: 'tirnak-bakimi',
    phone: '+902162550088',
    email: 'info@luxetirnak.com',
    avgRating: 4.7,
    reviewCount: 95,
    address: {
      street: 'Moda Cad. No: 88',
      district: 'Kadıköy',
      latitude: 40.9842,
      longitude: 29.0251,
      postalCode: '34710',
    },
    owner: {
      email: 'luxe.tirnak@test.com',
      firstName: 'Pınar',
      lastName: 'Acar',
      phone: '+905551110010',
    },
    services: [
      { name: 'Jel Tırnak', description: 'Uzatma dahil', durationMinutes: 75, price: 650 },
      { name: 'Kalıcı Oje', description: 'Tek renk', durationMinutes: 45, price: 400 },
      { name: 'Tırnak Bakımı', description: 'Bakım + oje', durationMinutes: 35, price: 320 },
    ],
    staff: [
      { firstName: 'Pınar', lastName: 'Acar', bio: 'Jel uzmanı' },
      { firstName: 'Yasemin', lastName: 'Uçar', bio: 'Manikür' },
    ],
  },
  {
    slug: 'mini-nails-bostanci',
    name: 'Mini Nails Bostancı',
    description: 'Hızlı ve uygun fiyatlı tırnak bakımı.',
    categorySlug: 'tirnak-bakimi',
    phone: '+02164570099',
    email: 'info@mininails.com',
    avgRating: 4.2,
    reviewCount: 38,
    address: {
      street: 'Bostancı Mah. Bağdat Cad. No: 310',
      district: 'Kadıköy',
      latitude: 40.9675,
      longitude: 29.0631,
      postalCode: '34744',
    },
    owner: {
      email: 'mini.nails@test.com',
      firstName: 'Cansu',
      lastName: 'Eren',
      phone: '+905551110011',
    },
    services: [
      { name: 'Express Manikür', description: '30 dk', durationMinutes: 30, price: 250 },
      { name: 'Pedikür', description: 'Standart bakım', durationMinutes: 45, price: 300 },
      { name: 'Oje Çıkarma', description: 'Jel söküm', durationMinutes: 25, price: 200 },
    ],
    staff: [
      { firstName: 'Cansu', lastName: 'Eren', bio: 'Salon sahibi' },
    ],
  },
  {
    slug: 'classic-barber-karakoy',
    name: 'Classic Barber Karaköy',
    description: 'Karaköy’de klasik berber deneyimi.',
    categorySlug: 'erkek-berberi',
    phone: '+02122430012',
    email: 'info@classicbarber.com',
    avgRating: 4.8,
    reviewCount: 201,
    address: {
      street: 'Kemankeş Mah. Mumhane Cad. No: 18',
      district: 'Beyoğlu',
      latitude: 41.0225,
      longitude: 28.9744,
      postalCode: '34425',
    },
    owner: {
      email: 'classic.barber@test.com',
      firstName: 'Emre',
      lastName: 'Barut',
      phone: '+905551110012',
    },
    services: [
      { name: 'Saç Kesimi', description: 'Makine + makas', durationMinutes: 25, price: 280 },
      { name: 'Sakal Tıraşı', description: 'Ustura', durationMinutes: 20, price: 180 },
      { name: 'Saç + Sakal', description: 'Komple bakım', durationMinutes: 40, price: 420 },
    ],
    staff: [
      { firstName: 'Emre', lastName: 'Barut', bio: 'Usta berber' },
      { firstName: 'Barış', lastName: 'Akın', bio: 'Berber' },
    ],
  },
  {
    slug: 'bro-barber-etiler',
    name: 'Bro Barber Etiler',
    description: 'Etiler’de modern erkek kuaförü.',
    categorySlug: 'erkek-berberi',
    phone: '+02122780013',
    email: 'randevu@brobarber.com',
    avgRating: 4.6,
    reviewCount: 112,
    address: {
      street: 'Etiler Mah. Nispetiye Cad. No: 34',
      district: 'Beşiktaş',
      latitude: 41.0803,
      longitude: 29.0341,
      postalCode: '34337',
    },
    owner: {
      email: 'bro.barber@test.com',
      firstName: 'Tolga',
      lastName: 'İnce',
      phone: '+905551110013',
    },
    services: [
      { name: 'Fade Kesim', description: 'Detaylı fade', durationMinutes: 35, price: 400 },
      { name: 'Sakal Şekillendirme', description: 'Hat düzeltme', durationMinutes: 25, price: 250 },
      { name: 'Yüz Maskesi', description: 'Berber bakımı', durationMinutes: 15, price: 150 },
    ],
    staff: [
      { firstName: 'Tolga', lastName: 'İnce', bio: 'Fade uzmanı' },
      { firstName: 'Kerem', lastName: 'Soylu', bio: 'Berber' },
    ],
  },
  {
    slug: 'ustura-berber-uskudar',
    name: 'Ustura Berber Üsküdar',
    description: 'Üsküdar’da aile berberi, samimi ortam.',
    categorySlug: 'erkek-berberi',
    phone: '+02165550014',
    email: 'info@usturaberber.com',
    avgRating: 4.5,
    reviewCount: 67,
    address: {
      street: 'Mimar Sinan Mah. Çavuşdere Cad. No: 9',
      district: 'Üsküdar',
      latitude: 41.0224,
      longitude: 29.0152,
      postalCode: '34664',
    },
    owner: {
      email: 'ustura.berber@test.com',
      firstName: 'Fatih',
      lastName: 'Duman',
      phone: '+905551110014',
    },
    services: [
      { name: 'Saç Kesimi', description: 'Standart', durationMinutes: 25, price: 220 },
      { name: 'Sakal', description: 'Tıraş ve bakım', durationMinutes: 20, price: 160 },
      { name: 'Çocuk Kesimi', description: '12 yaş altı', durationMinutes: 20, price: 180 },
    ],
    staff: [
      { firstName: 'Fatih', lastName: 'Duman', bio: '3. nesil berber' },
      { firstName: 'Yusuf', lastName: 'Duman', bio: 'Berber' },
    ],
  },
];

async function seedBusiness(def: BusinessSeed, ownerPasswordHash: string) {
  const category = await prisma.businessCategory.findUniqueOrThrow({
    where: { slug: def.categorySlug },
  });

  const owner = await prisma.user.upsert({
    where: { email: def.owner.email },
    update: {
      passwordHash: ownerPasswordHash,
      role: UserRole.BUSINESS_OWNER,
      isVerified: true,
      isActive: true,
      firstName: def.owner.firstName,
      lastName: def.owner.lastName,
      phone: def.owner.phone,
    },
    create: {
      email: def.owner.email,
      passwordHash: ownerPasswordHash,
      firstName: def.owner.firstName,
      lastName: def.owner.lastName,
      phone: def.owner.phone,
      role: UserRole.BUSINESS_OWNER,
      isVerified: true,
    },
  });

  const business = await prisma.business.upsert({
    where: { slug: def.slug },
    update: {
      name: def.name,
      description: def.description,
      categoryId: category.id,
      phone: def.phone,
      email: def.email,
      isActive: true,
      isVerified: true,
      avgRating: def.avgRating,
      reviewCount: def.reviewCount,
      ownerId: owner.id,
    },
    create: {
      ownerId: owner.id,
      name: def.name,
      slug: def.slug,
      description: def.description,
      categoryId: category.id,
      phone: def.phone,
      email: def.email,
      isVerified: true,
      avgRating: def.avgRating,
      reviewCount: def.reviewCount,
    },
  });

  await prisma.businessAddress.upsert({
    where: { businessId: business.id },
    update: {
      street: def.address.street,
      city: 'İstanbul',
      district: def.address.district,
      country: 'TR',
      postalCode: def.address.postalCode,
      latitude: def.address.latitude,
      longitude: def.address.longitude,
    },
    create: {
      businessId: business.id,
      street: def.address.street,
      city: 'İstanbul',
      district: def.address.district,
      country: 'TR',
      postalCode: def.address.postalCode,
      latitude: def.address.latitude,
      longitude: def.address.longitude,
    },
  });

  for (const hour of WEEKDAY_HOURS) {
    await prisma.businessHour.upsert({
      where: {
        businessId_dayOfWeek: {
          businessId: business.id,
          dayOfWeek: hour.dayOfWeek,
        },
      },
      update: {
        openTime: hour.openTime,
        closeTime: hour.closeTime,
        isClosed: hour.isClosed,
      },
      create: {
        businessId: business.id,
        ...hour,
      },
    });
  }

  const services = [];
  for (const s of def.services) {
    const existing = await prisma.service.findFirst({
      where: { businessId: business.id, name: s.name },
    });
    const service =
      existing ??
      (await prisma.service.create({
        data: {
          businessId: business.id,
          name: s.name,
          description: s.description,
          durationMinutes: s.durationMinutes,
          price: s.price,
        },
      }));
    services.push(service);
  }

  const staffMembers = [];
  for (const st of def.staff) {
    const existing = await prisma.staff.findFirst({
      where: {
        businessId: business.id,
        firstName: st.firstName,
        lastName: st.lastName,
      },
    });
    const member =
      existing ??
      (await prisma.staff.create({
        data: {
          businessId: business.id,
          firstName: st.firstName,
          lastName: st.lastName,
          bio: st.bio,
        },
      }));
    staffMembers.push(member);
  }

  for (const member of staffMembers) {
    for (const service of services) {
      await prisma.staffService.upsert({
        where: {
          staffId_serviceId: {
            staffId: member.id,
            serviceId: service.id,
          },
        },
        update: {},
        create: {
          staffId: member.id,
          serviceId: service.id,
        },
      });
    }
  }

  return { business, services, staffMembers };
}

async function main() {
  console.log('🌱 Seed başlıyor...');

  for (const category of CATEGORIES) {
    await prisma.businessCategory.upsert({
      where: { slug: category.slug },
      update: {
        name: category.name,
        sortOrder: category.sortOrder,
        isActive: true,
      },
      create: category,
    });
  }
  console.log(`✓ ${CATEGORIES.length} kategori`);

  // Abonelik planları — eksikse oluştur, admin'in panelden verdiği fiyatı ezme.
  const PLAN_CONFIGS = [
    { key: 'MONTHLY',   label: 'Aylık',   months: 1,  amountKurus: 115900,  sortOrder: 1 },
    { key: 'QUARTERLY', label: '3 Aylık', months: 3,  amountKurus: 329900,  sortOrder: 2 },
    { key: 'BIANNUAL',  label: '6 Aylık', months: 6,  amountKurus: 619900,  sortOrder: 3 },
    { key: 'ANNUAL',    label: 'Yıllık',  months: 12, amountKurus: 1149900, sortOrder: 4 },
  ];
  for (const p of PLAN_CONFIGS) {
    await prisma.subscriptionPlanConfig.upsert({
      where: { key: p.key },
      update: {},
      create: { ...p, isActive: true },
    });
  }
  console.log(`✓ ${PLAN_CONFIGS.length} abonelik planı`);

  const [adminHash, customerHash, ownerHash] = await Promise.all([
    hashPassword('Admin123!'),
    hashPassword(OWNER_PASSWORD),
    hashPassword(OWNER_PASSWORD),
  ]);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@appointly.com' },
    update: {
      passwordHash: adminHash,
      role: UserRole.ADMIN,
      isVerified: true,
      isActive: true,
    },
    create: {
      email: 'admin@appointly.com',
      passwordHash: adminHash,
      firstName: 'Sistem',
      lastName: 'Admin',
      role: UserRole.ADMIN,
      isVerified: true,
    },
  });
  console.log(`✓ Admin: ${admin.email}`);

  const customer = await prisma.user.upsert({
    where: { email: 'musteri@test.com' },
    update: {
      passwordHash: customerHash,
      role: UserRole.CUSTOMER,
      isVerified: true,
      isActive: true,
    },
    create: {
      email: 'musteri@test.com',
      phone: '+905551112233',
      passwordHash: customerHash,
      firstName: 'Ayşe',
      lastName: 'Yılmaz',
      role: UserRole.CUSTOMER,
      isVerified: true,
    },
  });
  console.log(`✓ Müşteri: ${customer.email}`);

  let totalServices = 0;
  let totalStaff = 0;

  for (const def of BUSINESSES) {
    const { business, services, staffMembers } = await seedBusiness(def, ownerHash);
    totalServices += services.length;
    totalStaff += staffMembers.length;
    console.log(`✓ ${business.name} [${def.categorySlug}]`);
  }

  console.log('');
  console.log(`🌱 Seed tamamlandı: ${BUSINESSES.length} işletme, ${totalServices} hizmet, ${totalStaff} personel`);
  console.log(`   İşletme sahipleri şifre: ${OWNER_PASSWORD}`);
  console.log(`   Örnek giriş: isletme@test.com / ${OWNER_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error('Seed hatası:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
