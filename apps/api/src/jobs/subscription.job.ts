import cron from 'node-cron';
import { prisma } from '@appointly/database';
import { SubscriptionStatus } from '@prisma/client';
import { sendEmail, subscriptionExpiringEmail } from '../utils/email.service.js';

async function expireSubscriptions() {
  const now = new Date();

  // ACTIVE, CANCELLED ve TRIALING — endDate geçince EXPIRED olur.
  // CANCELLED iptalden sonra ödediği gün bitene kadar görünür kalır.
  // TRIALING listede YOKTU: deneme süresi biten abonelik sonsuza kadar
  // TRIALING kalıyor, işletme pasife alınmıyor ve admin panel onu hâlâ
  // "denemede" sayıyordu. (Erişim kapıları endDate'e ayrıca baktığı için
  // vitrinden düşüyordu; kayıt durumu ise hiç kapanmıyordu.) Apple/RevenueCat
  // denemelerinde asıl geçişi webhook yapar; bu job webhook kaçtığında
  // devreye giren emniyettir — endDate geçmiş ve yenileme kaydı gelmemişse
  // deneme bitmiştir.
  const expired = await prisma.subscription.findMany({
    where: {
      status: {
        in: [
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.CANCELLED,
          SubscriptionStatus.TRIALING,
        ],
      },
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
      // TRIALING de uyarilir: admin eliyle acilan denemelerin (isRecurring
      // false) bitisini baska hicbir sey haber vermiyordu. Otomatik yenilenen
      // magaza denemelerini isRecurring filtresi zaten disarida tutar; onlarin
      // hatirlatmasini Apple/Google kendisi gonderir.
      status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
      isRecurring: false,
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
    const tpl = subscriptionExpiringEmail(
      sub.business.owner.firstName,
      sub.business.name,
      endDate,
    );
    await sendEmail({ to: sub.business.owner.email, subject: tpl.subject, html: tpl.html });
  }

  if (expiring.length > 0) {
    console.log(`[subscription-job] ${expiring.length} abonelik için uyarı maili gönderildi`);
  }
}

export function startSubscriptionJob(): void {
  // Her gün 01:00'de çalışır
  cron.schedule('0 1 * * *', () => {
    void expireSubscriptions().catch((err) => console.error('[subscription-job] Expire hatası:', err));
    void sendExpiryWarnings().catch((err) => console.error('[subscription-job] Warning hatası:', err));
  }, {
    timezone: 'Europe/Istanbul',
  });

  console.log('[subscription-job] Zamanlandı: her gün 01:00');
}
