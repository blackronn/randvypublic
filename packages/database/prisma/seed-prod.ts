/**
 * PROD SEED — sadece global kategoriler + tek admin.
 *
 * Tam seed'in (seed.ts) aksine ÖRNEK İŞLETME / DEMO HESAP OLUŞTURMAZ.
 * Temiz bir canlı başlangıç için: boş DB'ye sadece kategori taksonomisi + admin.
 *
 * Çalıştır:
 *   pnpm --filter @appointly/database exec tsx prisma/seed-prod.ts
 *
 * Admin bilgisi (opsiyonel) env'den okunur; verilmezse varsayılan kullanılır.
 * CANLIDA mutlaka kendi parolanı ver (packages/database/.env içine):
 *   ADMIN_EMAIL=sen@randvy.com
 *   ADMIN_PASSWORD=guclu-bir-parola
 *
 * upsert kullanır → tekrar çalıştırmak güvenlidir (çift kayıt olmaz).
 */
import 'dotenv/config'; // packages/database/.env'i otomatik yükle
import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// Ana sayfada görünen global kategoriler. slug'lar web tarafındaki
// category-images.ts ile eşleşmeli (görsel eşleştirmesi slug'a göre).
const CATEGORIES = [
  { name: 'Kuaför', slug: 'kuafor', sortOrder: 1 },
  { name: 'Güzellik Merkezi', slug: 'guzellik-merkezi', sortOrder: 2 },
  { name: 'Masaj & Spa', slug: 'masaj-spa', sortOrder: 3 },
  { name: 'Tırnak Bakımı', slug: 'tirnak-bakimi', sortOrder: 4 },
  { name: 'Berber', slug: 'erkek-berberi', sortOrder: 5 },
  { name: 'Dişçi', slug: 'disci', sortOrder: 6 },
  { name: 'Kişisel Antrenör', slug: 'kisiselantrenor', sortOrder: 7 },
] as const;

async function main() {
  // 1) Kategoriler
  for (const c of CATEGORIES) {
    await prisma.businessCategory.upsert({
      where: { slug: c.slug },
      update: { name: c.name, sortOrder: c.sortOrder, isActive: true },
      create: { name: c.name, slug: c.slug, sortOrder: c.sortOrder, isActive: true },
    });
  }
  console.log(`✓ ${CATEGORIES.length} kategori`);

  // 2) Admin
  const email = (process.env.ADMIN_EMAIL ?? 'admin@randvy.com').toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? 'Admin123!';
  const usedDefaultPw = !process.env.ADMIN_PASSWORD;
  const passwordHash = await bcrypt.hash(password, 10);

  const admin = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, role: UserRole.ADMIN, isVerified: true, isActive: true },
    create: {
      email,
      passwordHash,
      firstName: 'Sistem',
      lastName: 'Admin',
      role: UserRole.ADMIN,
      isVerified: true,
    },
  });
  console.log(`✓ Admin: ${admin.email}`);

  console.log('✅ Prod seed tamam — örnek işletme/demo hesap OLUŞTURULMADI.');
  if (usedDefaultPw) {
    console.log('⚠️  Admin parolası VARSAYILAN (Admin123!). Canlıya almadan değiştir');
    console.log('    veya ADMIN_PASSWORD verip tekrar çalıştır.');
  }
}

main()
  .catch((e) => {
    console.error('Seed hatası:', e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
