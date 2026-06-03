import cron from 'node-cron';
import { prisma } from '@appointly/database';
import { SubscriptionStatus } from '@prisma/client';
import { sendEmail } from '../utils/email.service.js';

async function expireSubscriptions() {
  const now = new Date();

  // Hem ACTIVE hem CANCELLED — endDate geçince EXPIRED olur.
  // CANCELLED iptalden sonra ödediği gün bitene kadar görünür kalır,
  // sonra bu job ile EXPIRED'a düşer.
  const expired = await prisma.subscription.findMany({
    where: {
      status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.CANCELLED] },
      endDate: { lt: now },
    },
    include: { business: { select: { id: true, name: true } } },
  });

  if (expired.length === 0) return;

  const ids = expired.map((s) => s.id);
  const businessIds = expired.map((s) => s.businessId);

  await prisma.subscription.updateMany({ where: { id: { in: ids } }, data: { status: SubscriptionStatus.EXPIRED } });
  await prisma.business.updateMany({ where: { id: { in: businessIds } }, data: { isActive: false } });

  console.log(`[subscription-job] ${expired.length} abonelik süresi doldu, işletmeler pasife alındı`);
}

async function sendExpiryWarnings() {
  const now = new Date();
  const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  const expiring = await prisma.subscription.findMany({
    where: {
      status: SubscriptionStatus.ACTIVE,
      endDate: { gte: now, lte: in3Days },
    },
    include: {
      business: {
        select: {
          name: true,
          owner: { select: { email: true, firstName: true } },
        },
      },
    },
  });

  for (const sub of expiring) {
    const endDate = sub.endDate.toLocaleDateString('tr-TR');
    await sendEmail({
      to: sub.business.owner.email,
      subject: `Appointly aboneliğiniz ${endDate} tarihinde sona eriyor`,
      html: `
        <p>Merhaba ${sub.business.owner.firstName},</p>
        <p><strong>${sub.business.name}</strong> işletmenizin Appointly aboneliği <strong>${endDate}</strong> tarihinde sona erecek.</p>
        <p>Aboneliğinizi yenilemek için lütfen saha temsilcinizle iletişime geçin.</p>
        <p>Abonelik yenilenmezse işletmeniz platform üzerinde görünmez hale gelecektir.</p>
        <br><p>Appointly Ekibi</p>
      `,
    });
  }

  if (expiring.length > 0) {
    console.log(`[subscription-job] ${expiring.length} abonelik için uyarı maili gönderildi`);
  }
}

export function startSubscriptionJob(): void {
  // Her gün 01:00'de çalışır
  cron.schedule('0 1 * * *', () => {
    void expireSubscriptions();
    void sendExpiryWarnings();
  });

  console.log('[subscription-job] Zamanlandı: her gün 01:00');
}
