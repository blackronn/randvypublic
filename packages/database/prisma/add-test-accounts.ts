import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const PASSWORD = 'Test123!';

async function main() {
  const hash = await bcrypt.hash(PASSWORD, 10);

  // Find the first business to attach staff to
  const business = await prisma.business.findFirst({
    include: { owner: true, staff: true },
    orderBy: { createdAt: 'asc' },
  });

  if (!business) {
    console.log('❌ Hiç işletme yok, önce seed çalıştır');
    return;
  }

  console.log(`\n📌 İşletme: ${business.name}`);
  console.log(`👤 Mevcut owner: ${business.owner.email}\n`);

  // Verify owner account (already exists in seed, just ensure verified)
  await prisma.user.update({
    where: { id: business.ownerId },
    data: { isVerified: true, passwordHash: hash },
  });
  console.log(`✅ Business Owner güncel: ${business.owner.email} / ${PASSWORD}`);

  // Create staff user if not exists
  const staffEmail = 'staff@test.com';
  let staffUser = await prisma.user.findUnique({ where: { email: staffEmail } });

  if (!staffUser) {
    staffUser = await prisma.user.create({
      data: {
        email: staffEmail,
        firstName: 'Ayşe',
        lastName: 'Şahin',
        phone: '+905550000099',
        passwordHash: hash,
        role: UserRole.STAFF,
        isVerified: true,
        isActive: true,
      },
    });
    console.log(`✅ Staff User oluşturuldu: ${staffEmail} / ${PASSWORD}`);
  } else {
    await prisma.user.update({
      where: { id: staffUser.id },
      data: { isVerified: true, passwordHash: hash },
    });
    console.log(`✅ Staff User güncellendi: ${staffEmail} / ${PASSWORD}`);
  }

  // Link staff user to the first staff profile of this business (or create new)
  const existingStaffProfile = await prisma.staff.findFirst({
    where: { businessId: business.id, userId: staffUser.id },
  });

  if (!existingStaffProfile) {
    // Attach to first unlinked staff profile or create new
    const unlinked = business.staff.find((s) => !s.userId);
    if (unlinked) {
      await prisma.staff.update({
        where: { id: unlinked.id },
        data: { userId: staffUser.id, firstName: 'Ayşe', lastName: 'Şahin' },
      });
      console.log(`🔗 ${unlinked.firstName} profili Ayşe Şahin'e bağlandı`);
    } else {
      // Create new staff profile
      const services = await prisma.service.findMany({
        where: { businessId: business.id, isActive: true },
        take: 2,
      });
      const newStaff = await prisma.staff.create({
        data: {
          businessId: business.id,
          userId: staffUser.id,
          firstName: 'Ayşe',
          lastName: 'Şahin',
          bio: 'Test personel',
          color: '#10b981',
          isActive: true,
        },
      });
      if (services.length > 0) {
        await prisma.staffService.createMany({
          data: services.map((s) => ({ staffId: newStaff.id, serviceId: s.id })),
          skipDuplicates: true,
        });
      }
      console.log(`➕ Yeni staff profili oluşturuldu: Ayşe Şahin`);
    }
  } else {
    console.log(`ℹ️  Staff profili zaten bağlı`);
  }

  console.log('\n─────────────────────────────────────');
  console.log('🔑 GİRİŞ BİLGİLERİ');
  console.log('─────────────────────────────────────');
  console.log(`Business Owner:`);
  console.log(`  Email   : ${business.owner.email}`);
  console.log(`  Şifre   : ${PASSWORD}`);
  console.log(`  İşletme : ${business.name}`);
  console.log('');
  console.log(`Staff:`);
  console.log(`  Email   : ${staffEmail}`);
  console.log(`  Şifre   : ${PASSWORD}`);
  console.log(`  İşletme : ${business.name}`);
  console.log('─────────────────────────────────────\n');
}

main()
  .catch((e) => console.error('❌', e.message))
  .finally(() => prisma.$disconnect());
