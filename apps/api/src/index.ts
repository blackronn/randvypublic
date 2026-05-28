import 'dotenv/config';
import { createApp } from './app.js';
import { startReminderJob } from './jobs/reminder.job.js';
import { startSubscriptionJob } from './jobs/subscription.job.js';
import { ensureRedisConnected } from './lib/redis.js';

const PORT = Number(process.env.PORT) || 4000;

async function bootstrap() {
  await ensureRedisConnected();

  const app = createApp();
  startReminderJob();
  startSubscriptionJob();

  app.listen(PORT, () => {
    console.log(`[api] Server running on http://localhost:${PORT}`);
    console.log(`[api] Health check: http://localhost:${PORT}/health`);
    console.log(`[api] Auth routes: http://localhost:${PORT}/api/auth`);
  });
}

bootstrap().catch((err) => {
  console.error('[api] Başlatma hatası:', err);
  process.exit(1);
});
