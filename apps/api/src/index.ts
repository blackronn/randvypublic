import 'dotenv/config';
import { createApp } from './app.js';
import { startReminderJob } from './jobs/reminder.job.js';
import { startSubscriptionJob } from './jobs/subscription.job.js';
import { startAppointmentExpireJob } from './jobs/appointment-expire.job.js';
import { startCheckoutReminderJob } from './jobs/checkout-reminder.job.js';
import { startWaitlistJob } from './jobs/waitlist.job.js';

// Kanonik saat dilimi — Docker dışı (dev/diğer host) çalışmada da İstanbul wall-clock tutarlılığı.
process.env.TZ = process.env.TZ || 'Europe/Istanbul';

const PORT = Number(process.env.PORT) || 4000;

async function bootstrap() {
  const app = createApp();
  startReminderJob();
  startSubscriptionJob();
  startAppointmentExpireJob();
  // Biten randevuya adisyon kesilmediyse isletme sahibine hatirlatir.
  // CHECKOUT_REMINDER_CRON_ENABLED=false ile kapatilabilir.
  startCheckoutReminderJob();
  // Suresi dolan bekleme listesi tekliflerini dusurur; olmazsa cevapsiz
  // teklif slotu sonsuza kadar kilitler.
  startWaitlistJob();

  // 0.0.0.0 → LAN'daki cihazlar (telefon, tablet) da erişebilsin
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[api] Server running on http://localhost:${PORT} (all interfaces)`);
    console.log(`[api] Health check: http://localhost:${PORT}/health`);
    console.log(`[api] LAN access: http://192.168.1.9:${PORT}/api`);
  });
}

bootstrap().catch((err) => {
  console.error('[api] Başlatma hatası:', err);
  process.exit(1);
});
